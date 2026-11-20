/**
 * Vercel Serverless Function: /api/improve-section
 * Rewrites and enhances a specific section based on an audit recommendation.
 * Stateless, zero-database architecture.
 */

const ALLOWED_ORIGINS = [
  'https://frontend-ten-sigma-23.vercel.app',
  'https://backend-roan-phi-70.vercel.app',
  'http://localhost:5173',
  'http://localhost:3000',
  'http://localhost:5000'
];

function setCorsHeaders(req, res) {
  const origin = req.headers?.origin;
  if (origin && ALLOWED_ORIGINS.includes(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
  } else {
    res.setHeader('Access-Control-Allow-Origin', '*');
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Requested-With');
  res.setHeader('Access-Control-Allow-Credentials', 'true');
}

async function callGeminiWithAutoDiscovery(apiKey, requestPayload) {
  const userSpecifiedModel = process.env.GEMINI_MODEL
    ? process.env.GEMINI_MODEL.trim().replace(/^models\//, '')
    : null;

  const discoveryVersions = ['v1', 'v1beta'];
  const discoveredPairs = [];

  for (const apiVer of discoveryVersions) {
    try {
      const listUrl = `https://generativelanguage.googleapis.com/${apiVer}/models?key=${apiKey.trim()}`;
      const res = await fetch(listUrl, { method: 'GET' });

      if (res.ok) {
        const listData = await res.json();
        const models = Array.isArray(listData.models) ? listData.models : [];
        const contentModels = models
          .filter(
            (m) =>
              Array.isArray(m.supportedGenerationMethods) &&
              m.supportedGenerationMethods.includes('generateContent')
          )
          .map((m) => m.name.replace(/^models\//, ''));

        if (contentModels.length > 0) {
          if (userSpecifiedModel && contentModels.includes(userSpecifiedModel)) {
            discoveredPairs.push({ model: userSpecifiedModel, apiVersion: apiVer });
          }

          const preferences = [
            'gemini-1.5-flash',
            'gemini-1.5-flash-latest',
            'gemini-1.5-pro',
            'gemini-1.5-pro-latest',
            'gemini-2.0-flash',
            'gemini-2.0-flash-exp',
            'gemini-pro'
          ];

          for (const pref of preferences) {
            if (contentModels.includes(pref)) {
              discoveredPairs.push({ model: pref, apiVersion: apiVer });
            }
          }

          for (const m of contentModels) {
            if (!discoveredPairs.some((p) => p.model === m && p.apiVersion === apiVer)) {
              discoveredPairs.push({ model: m, apiVersion: apiVer });
            }
          }
        }
      }
    } catch (_) {}
  }

  const staticFallbacks = [
    ...(userSpecifiedModel
      ? [
          { model: userSpecifiedModel, apiVersion: 'v1' },
          { model: userSpecifiedModel, apiVersion: 'v1beta' }
        ]
      : []),
    { model: 'gemini-1.5-flash', apiVersion: 'v1' },
    { model: 'gemini-1.5-flash', apiVersion: 'v1beta' },
    { model: 'gemini-1.5-flash-latest', apiVersion: 'v1beta' },
    { model: 'gemini-1.5-pro', apiVersion: 'v1' },
    { model: 'gemini-1.5-pro', apiVersion: 'v1beta' },
    { model: 'gemini-2.0-flash', apiVersion: 'v1beta' },
    { model: 'gemini-2.0-flash-exp', apiVersion: 'v1beta' },
    { model: 'gemini-1.5-flash-8b', apiVersion: 'v1' },
    { model: 'gemini-1.5-flash-8b', apiVersion: 'v1beta' },
    { model: 'gemini-pro', apiVersion: 'v1' },
    { model: 'gemini-pro', apiVersion: 'v1beta' }
  ];

  const candidateList = [];
  const visited = new Set();
  for (const item of [...discoveredPairs, ...staticFallbacks]) {
    const key = `${item.apiVersion}:${item.model}`;
    if (!visited.has(key)) {
      visited.add(key);
      candidateList.push(item);
    }
  }

  let lastError = null;

  for (const { model, apiVersion } of candidateList) {
    try {
      const endpoint = `https://generativelanguage.googleapis.com/${apiVersion}/models/${model}:generateContent?key=${apiKey.trim()}`;

      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(requestPayload)
      });

      if (response.ok) {
        const data = await response.json();
        return { success: true, data, usedModel: model, apiVersion };
      }

      const errText = await response.text();

      if (response.status === 400 && requestPayload.system_instruction) {
        const errLower = (errText || '').toLowerCase();
        if (errLower.includes('system_instruction') || errLower.includes('system instruction')) {
          const fallbackPayload = {
            ...requestPayload,
            contents: [
              {
                role: 'user',
                parts: [
                  {
                    text: `${requestPayload.system_instruction.parts[0].text}\n\n---\n\n${requestPayload.contents[0].parts[0].text}`
                  }
                ]
              }
            ]
          };
          delete fallbackPayload.system_instruction;
          const retryRes = await fetch(endpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(fallbackPayload)
          });
          if (retryRes.ok) {
            const data = await retryRes.json();
            return { success: true, data, usedModel: model, apiVersion };
          }
        }
      }

      let parsedErr = null;
      try {
        parsedErr = JSON.parse(errText);
      } catch (_) {}

      lastError =
        parsedErr?.error?.message ||
        `Model ${model} on ${apiVersion} returned HTTP ${response.status}: ${response.statusText}`;

      if (response.status === 400 && lastError.toLowerCase().includes('api key')) break;
      if (response.status === 403) break;
    } catch (err) {
      lastError = err.message;
    }
  }

  return { success: false, error: lastError };
}

function parseImproveSectionResponse(rawText, fallbackSectionTitle = '') {
  if (!rawText || typeof rawText !== 'string') {
    throw new Error('Empty improvement response received from Gemini.');
  }

  let text = rawText.trim();

  // 1. Strip markdown fences: ```json ... ``` or ```markdown ... ``` or ``` ... ```
  text = text.replace(/^```(?:json|markdown)?\s*/i, '').replace(/\s*```$/i, '').trim();

  // 2. Try direct JSON parse
  try {
    const parsed = JSON.parse(text);
    if (parsed && typeof parsed === 'object') {
      const improved = parsed.improvedSection || parsed.improved_section || parsed.section || parsed.content || parsed.text;
      const explanation = parsed.explanation || parsed.summary || parsed.notes || 'Section improved based on editorial recommendation.';
      if (improved && typeof improved === 'string') {
        return {
          improvedSection: improved.trim(),
          explanation: typeof explanation === 'string' ? explanation.trim() : JSON.stringify(explanation)
        };
      }
    }
  } catch (_) {}

  // 3. Extract JSON object substring between first '{' and last '}'
  const firstBrace = text.indexOf('{');
  const lastBrace = text.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    const jsonCandidate = text.substring(firstBrace, lastBrace + 1);
    try {
      const parsed = JSON.parse(jsonCandidate);
      if (parsed && typeof parsed === 'object') {
        const improved = parsed.improvedSection || parsed.improved_section || parsed.section || parsed.content || parsed.text;
        const explanation = parsed.explanation || parsed.summary || parsed.notes || 'Section improved based on editorial recommendation.';
        if (improved && typeof improved === 'string') {
          return {
            improvedSection: improved.trim(),
            explanation: typeof explanation === 'string' ? explanation.trim() : JSON.stringify(explanation)
          };
        }
      }
    } catch (_) {
      // 4. Try regex extraction from the jsonCandidate (handles unescaped newlines/quotes!)
      const improvedMatch = jsonCandidate.match(/"(?:improvedSection|improved_section|section|content)"\s*:\s*"([\s\S]*?)"\s*,\s*"(?:explanation|summary|notes)"\s*:\s*"([\s\S]*?)"\s*\}/i)
        || jsonCandidate.match(/"(?:improvedSection|improved_section|section|content)"\s*:\s*"([\s\S]*?)"\s*\}/i);

      if (improvedMatch) {
        const rawImproved = improvedMatch[1];
        const rawExplanation = improvedMatch[2] || 'Section improved based on editorial recommendation.';
        const unescapedImproved = rawImproved
          .replace(/\\n/g, '\n')
          .replace(/\\r/g, '\r')
          .replace(/\\t/g, '\t')
          .replace(/\\"/g, '"')
          .replace(/\\\\/g, '\\');
        const unescapedExp = rawExplanation
          .replace(/\\n/g, '\n')
          .replace(/\\"/g, '"');

        return {
          improvedSection: unescapedImproved.trim(),
          explanation: unescapedExp.trim()
        };
      }
    }
  }

  // 5. If model returned Markdown directly without JSON container
  let markdownCandidate = text;
  const preambleMatch = markdownCandidate.match(/^(?:Here is the improved section[^\n]*|Here is the updated section[^\n]*|Improved section:?)\s*\n+/i);
  if (preambleMatch) {
    markdownCandidate = markdownCandidate.substring(preambleMatch[0].length).trim();
  }

  if (markdownCandidate.length > 20) {
    return {
      improvedSection: markdownCandidate.trim(),
      explanation: 'Rewritten with direct technical evidence and authoritative context following editorial recommendations.'
    };
  }

  throw new Error('Failed to parse section improvement JSON.');
}

export default async function handler(req, res) {
  setCorsHeaders(req, res);

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'POST') {
    return res.status(405).json({
      error: 'Method Not Allowed',
      message: 'Only POST requests are accepted.'
    });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || !apiKey.trim()) {
    return res.status(500).json({
      error: 'Configuration Error',
      message: 'GEMINI_API_KEY environment variable is not set.'
    });
  }

  try {
    let body = req.body || {};
    if (typeof body === 'string') {
      try {
        body = JSON.parse(body);
      } catch (_) {}
    }

    const {
      sectionTitle = '',
      originalSection = '',
      issue = '',
      recommendation = '',
      example = '',
      topic = '',
      primaryKeyword = '',
      writingTone = 'Conversational',
      language = 'English'
    } = body;

    if (!originalSection && !sectionTitle) {
      return res.status(400).json({
        error: 'Validation Error',
        message: 'Original section content or title is required.'
      });
    }

    // Extract targeted section if full document was sent
    let focusedSectionText = originalSection;
    if (sectionTitle && originalSection && originalSection.length > 1500 && originalSection.includes('## ')) {
      const cleanTitle = sectionTitle.replace(/^\d+[\.\)]\s*/, '').trim();
      const escapedTitle = cleanTitle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const escapedFull = sectionTitle.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const match = originalSection.match(new RegExp(`(#{2,4}\\s+(?:\\d+[\\.\\)]\\s+)?(?:${escapedTitle}|${escapedFull})[^\\n]*\\n)([\\s\\S]*?)(?=\\n#{2,3}\\s+|$)`, 'i'));
      if (match) {
        focusedSectionText = match[0].trim();
      }
    }

    const systemInstruction = `You are WRITEFlow AI's Content Improvement Assistant.
Your mission is to rewrite and enhance a specific section of a blog article based on an editorial audit recommendation.

RULES:
1. Preserve the original author's tone (${writingTone}) and language (${language}).
2. Directly implement the recommendation without changing the core meaning or introducing fabricated claims or fake URLs.
3. Keep the output formatted in clean Markdown ready to be dropped right into the article.
4. Output ONLY a valid JSON object adhering strictly to this schema:
{
  "improvedSection": "The complete rewritten Markdown text of this section including heading if applicable",
  "explanation": "Concise bullet-point summary of what was improved and why"
}
CRITICAL: Ensure the JSON string values have properly escaped quotes and newlines.`;

    const userPrompt = `Please improve this specific section based on the audit recommendation:

TOPIC: ${topic}
PRIMARY KEYWORD: ${primaryKeyword}
SECTION TITLE: ${sectionTitle || 'Current Section'}
IDENTIFIED ISSUE: ${issue}
RECOMMENDATION: ${recommendation}
${example ? `CONCRETE EXAMPLE / GUIDANCE: ${example}` : ''}

ORIGINAL SECTION TEXT:
${focusedSectionText || `[Draft content under heading: ${sectionTitle}]`}

Return ONLY valid JSON.`;

    const geminiPayload = {
      system_instruction: { parts: [{ text: systemInstruction }] },
      contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
      generationConfig: {
        temperature: 0.35,
        topP: 0.9,
        maxOutputTokens: 4096,
        responseMimeType: 'application/json'
      }
    };

    const resGemini = await callGeminiWithAutoDiscovery(apiKey, geminiPayload);
    if (!resGemini.success || !resGemini.data) {
      return res.status(502).json({
        error: 'Improvement Error',
        message: resGemini.error || 'Failed to improve section with Gemini.'
      });
    }

    const raw = resGemini.data.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!raw) return res.status(502).json({ error: 'Improvement Error', message: 'Empty improvement response.' });

    const fixData = parseImproveSectionResponse(raw, sectionTitle);

    return res.status(200).json({
      success: true,
      data: fixData
    });
  } catch (error) {
    console.error('API Error in /api/improve-section:', error);
    return res.status(500).json({
      error: 'Internal Server Error',
      message: error.message || 'An unexpected error occurred while improving the section.'
    });
  }
}
