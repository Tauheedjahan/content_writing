/**
 * Vercel Serverless Function: /api/analyze-blog
 * Evaluates generated blogs against SEO, Google's E-E-A-T, AEO, and Content Quality standards.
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
      content,
      topic = '',
      primaryKeyword = '',
      secondaryKeywords = [],
      searchIntent = 'Informational',
      targetAudience = 'General Readers',
      writingTone = 'Conversational',
      language = 'English',
      metaTitle = '',
      metaDescription = '',
      slug = '',
      previousAudit = null
    } = body;

    if (!content || !content.trim()) {
      return res.status(400).json({
        error: 'Validation Error',
        message: 'Blog content is required for quality and SEO analysis.'
      });
    }

    const systemInstruction = `You are WRITEFlow AI's Principal Content Quality Auditor, Senior SEO Strategist, AEO Specialist, and E-E-A-T Evaluator.
Your mission is to conduct a transparent, rigorous, evidence-based content audit of the provided blog article.

AUDIT ACCURACY & INTEGRITY RULES:
1. Evaluate the ACTUAL content provided, not assumptions or intentions.
2. Never mark a criterion as "Present" without specific supporting evidence from the article.
3. Do NOT assume that an AI-generated article automatically demonstrates first-hand personal experience or author credentials. If first-hand experiments, original case studies, or author credentials are not present, mark them as "Missing" or "Partially Present".
4. Do NOT fabricate statistics, facts, author credentials, or URLs.
5. If factual claims or statistics in the article lack sources or cannot be confirmed without live web research, label them as "Needs Verification".
6. In On-Page SEO, if an element was not supplied (e.g. image alt-text, meta tags), mark it as "Not Provided" instead of "Missing".
7. Technical SEO Limitations: Website indexing, page loading speed, Core Web Vitals, backlink profile, actual CMS schema, crawlability, and canonical tags MUST be strictly categorized under Technical SEO Limitations and marked as "Requires Website Check".
8. Scoring:
   - Assign category scores (0-100) and an overall score (0-100).
   - 90–100: "Excellent"
   - 75–89: "Good"
   - 60–74: "Needs Improvement"
   - Below 60: "Requires Major Improvements"
   - Clear Disclaimer: "This score is WriteFlow AI's editorial assessment, NOT an official Google score, Google ranking factor measurement or guarantee of ranking."
9. Recommendations:
   - For every Missing or Partially Present item, provide:
     a) Reason: What is missing and why it matters
     b) Evidence: What was observed in the text
     c) Recommendation: Exactly what the blogger should add
     d) Example: A concrete, realistic example illustrating the fix
     e) Section Heading: The relevant section where the fix belongs (if applicable)
10. Prioritize recommendations into High, Medium, and Low priority.
11. If a previous audit is provided, calculate the score progression and list which issues were resolved vs remaining.

OUTPUT FORMAT:
Respond with ONLY a single valid JSON object adhering strictly to the structured schema with overallScore, status, editorialDisclaimer, summary, counts, comparison, categories (eeat, aeo, onpage_seo, helpful_content, structure, readability, factual_accuracy, technical_limitations), and priorityImprovements (high, medium, low).`;

    const userPrompt = `Please conduct a comprehensive quality, SEO, E-E-A-T, and AEO audit of this blog article:

ARTICLE CONTEXT:
- Topic: ${topic.trim() || 'Detected from article'}
- Primary Keyword: ${primaryKeyword.trim() || 'Detected from article'}
- Secondary Keywords: ${(Array.isArray(secondaryKeywords) ? secondaryKeywords : [secondaryKeywords]).filter(Boolean).join(', ') || 'None specified'}
- Search Intent: ${searchIntent}
- Target Audience: ${targetAudience}
- Writing Tone: ${writingTone}
- Language: ${language}
${metaTitle ? `- Meta Title: ${metaTitle}` : ''}
${metaDescription ? `- Meta Description: ${metaDescription}` : ''}
${slug ? `- URL Slug: ${slug}` : ''}

${previousAudit ? `PREVIOUS AUDIT FOR COMPARISON:
Previous Overall Score: ${previousAudit.overallScore || 'N/A'}
Previous Status: ${previousAudit.status || 'N/A'}
Previous Issues: ${JSON.stringify(previousAudit.priorityImprovements || {}, null, 2)}
Please evaluate whether the updated article resolves any of the previous issues and compute the score diff.
` : ''}
ARTICLE CONTENT TO AUDIT:
${content}

REMINDER: Return ONLY a single valid JSON object. Ensure every evaluation is strictly evidence-based with actionable recommendations and concrete examples.`;

    const geminiPayload = {
      system_instruction: { parts: [{ text: systemInstruction }] },
      contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
      generationConfig: {
        temperature: 0.25,
        topP: 0.85,
        maxOutputTokens: 8192,
        responseMimeType: 'application/json'
      }
    };

    const resGemini = await callGeminiWithAutoDiscovery(apiKey, geminiPayload);
    if (!resGemini.success || !resGemini.data) {
      return res.status(502).json({
        error: 'Audit Error',
        message: resGemini.error || 'Failed to analyze blog with Gemini.'
      });
    }

    const candidate = resGemini.data.candidates?.[0];
    const rawContent = candidate?.content?.parts?.[0]?.text;
    if (!rawContent) {
      return res.status(502).json({ error: 'Audit Error', message: 'Gemini returned an empty audit response.' });
    }

    let cleanJsonStr = rawContent.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
    let auditData = null;
    try {
      auditData = JSON.parse(cleanJsonStr);
    } catch (_) {
      const fb = cleanJsonStr.indexOf('{');
      const lb = cleanJsonStr.lastIndexOf('}');
      if (fb !== -1 && lb > fb) {
        try {
          auditData = JSON.parse(cleanJsonStr.substring(fb, lb + 1));
        } catch (__) {}
      }
    }

    if (!auditData || typeof auditData !== 'object') {
      return res.status(502).json({ error: 'Audit Error', message: 'Failed to parse audit results from Gemini.' });
    }

    const overallScore = Math.max(0, Math.min(100, Math.round(auditData.overallScore || 80)));
    let status = 'Good';
    if (overallScore >= 90) status = 'Excellent';
    else if (overallScore >= 75) status = 'Good';
    else if (overallScore >= 60) status = 'Needs Improvement';
    else status = 'Requires Major Improvements';

    auditData.overallScore = overallScore;
    auditData.status = status;
    auditData.editorialDisclaimer =
      "This score is WriteFlow AI's editorial assessment, NOT an official Google score, Google ranking factor measurement or guarantee of ranking.";

    let passed = 0;
    let partial = 0;
    let missing = 0;
    let total = 0;

    if (Array.isArray(auditData.categories)) {
      for (const cat of auditData.categories) {
        if (Array.isArray(cat.checks)) {
          for (const chk of cat.checks) {
            total++;
            if (chk.status === 'Present') passed++;
            else if (chk.status === 'Partially Present') partial++;
            else if (chk.status === 'Missing') missing++;
          }
        }
      }
    }

    auditData.counts = {
      passedChecks: passed,
      partiallyPassedChecks: partial,
      missingChecks: missing,
      totalChecks: total
    };

    if (previousAudit && typeof previousAudit.overallScore === 'number') {
      const prevScore = previousAudit.overallScore;
      const diff = overallScore - prevScore;
      auditData.comparison = {
        isReanalysis: true,
        previousScore: prevScore,
        scoreDiff: diff,
        resolvedIssues: auditData.comparison?.resolvedIssues || [],
        remainingIssues: auditData.comparison?.remainingIssues || []
      };
    } else {
      auditData.comparison = {
        isReanalysis: false,
        previousScore: null,
        scoreDiff: 0,
        resolvedIssues: [],
        remainingIssues: []
      };
    }

    return res.status(200).json({
      success: true,
      data: auditData
    });
  } catch (error) {
    console.error('API Error in /api/analyze-blog:', error);
    return res.status(500).json({
      error: 'Internal Server Error',
      message: error.message || 'An unexpected error occurred while analyzing the blog.'
    });
  }
}
