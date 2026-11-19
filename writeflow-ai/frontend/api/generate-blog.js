/**
 * Vercel Serverless Function: /api/generate-blog
 * Generates clean, publication-ready, authoritative blog articles with Gemini.
 * Strictly eliminates internal monologue, drafting notes, self-corrections, and outlines.
 * Stateless, zero-database architecture.
 */

export function sanitizeBlogMarkdown(content, fallbackTitle) {
  if (!content || typeof content !== 'string') return '# ' + (fallbackTitle || 'Blog Article') + '\n\n';

  let cleaned = content.trim();

  // 1. Remove XML/HTML thinking tags (<thought>, <thinking>, <reasoning>, <scratchpad>)
  cleaned = cleaned.replace(/<(thought|thinking|reasoning|scratchpad)>[\s\S]*?<\/\1>/gi, '');

  // 2. Remove raw JSON fences if model mistakenly wrapped the article in a JSON code block
  cleaned = cleaned.replace(/^```json\s*\{[\s\S]*?"content_markdown":\s*"([\s\S]*?)"[\s\S]*?\}\s*```$/i, '$1');

  // 3. Remove any preamble before the first H1 (# Title)
  const firstH1Index = cleaned.search(/^#\s+[^\n]+/m);
  if (firstH1Index > 0) {
    cleaned = cleaned.substring(firstH1Index);
  }

  // 4. Remove duplicate outline / drafting plan sections
  cleaned = cleaned.replace(
    /##\s+(?:Outline|Content Plan|Table of Contents|Drafting Strategy|Content Outline)[\s\S]*?(?=\n##\s+(?!Outline|Content Plan|Table of Contents|Drafting Strategy|Content Outline))/gi,
    ''
  );

  // 5. Remove meta lines like Self-correction, Word count calculation, Drafting notes
  cleaned = cleaned.replace(
    /^(\*+)?(?:Self-correction|Wait,\s*I\s*need|Let's\s*write|Word\s*count\s*(?:check|calc|goal)|Drafting\s*notes?|Internal\s*plan|Planning\s*notes?)[:\s][^\n]*$/gim,
    ''
  );

  // 6. Remove trailing word count / disclaimer notes
  cleaned = cleaned.replace(/\n+(?:\*+)?(?:Word count:|Total words:|Note: The above article)[^\n]*$/gi, '');

  // 7. Clean up multiple blank lines
  cleaned = cleaned.replace(/\n{3,}/g, '\n\n').trim();

  // 8. Ensure document starts with H1 title
  if (!cleaned.startsWith('# ')) {
    cleaned = '# ' + (fallbackTitle || 'Blog Article') + '\n\n' + cleaned;
  }

  return cleaned;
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
            'gemini-2.0-flash',
            'gemini-2.0-flash-exp',
            'gemini-1.5-flash-8b',
            'gemini-1.5-pro',
            'gemini-1.5-pro-latest',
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
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(requestPayload)
      });

      if (response.ok) {
        const data = await response.json();
        return { success: true, data, usedModel: model, apiVersion };
      }

      const errText = await response.text();
      let parsedErr = null;
      try {
        parsedErr = JSON.parse(errText);
      } catch (_) {}

      lastError =
        parsedErr?.error?.message ||
        `Model ${model} on ${apiVersion} returned HTTP ${response.status}: ${response.statusText}`;

      if (response.status === 400 && lastError.toLowerCase().includes('api key')) {
        break;
      }
      if (response.status === 403) {
        break;
      }
    } catch (err) {
      lastError = err.message;
    }
  }

  return { success: false, error: lastError };
}

export default async function handler(req, res) {
  // CORS Configuration
  const origin = req.headers.origin || '*';
  res.setHeader('Access-Control-Allow-Origin', origin);
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, PUT, PATCH, POST, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Requested-With, Accept, Origin');

  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }

  if (req.method !== 'POST') {
    return res.status(405).json({
      error: 'Method Not Allowed',
      message: 'Only POST requests are supported for /api/generate-blog'
    });
  }

  try {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey || !apiKey.trim()) {
      return res.status(500).json({
        error: 'Missing Configuration',
        message: 'GEMINI_API_KEY is not configured in Vercel environment variables.'
      });
    }

    let body = req.body;
    if (typeof body === 'string') {
      try {
        body = JSON.parse(body);
      } catch (e) {
        return res.status(400).json({
          error: 'Bad Request',
          message: 'Invalid JSON request body.'
        });
      }
    }

    const {
      primaryKeyword,
      topic,
      secondaryKeywords = [],
      targetAudience = 'General Readers',
      writingTone = 'Conversational',
      language = 'English',
      desiredWordCount = '1200 words',
      additionalInstructions = ''
    } = body || {};

    if (!primaryKeyword || !primaryKeyword.trim()) {
      return res.status(400).json({
        error: 'Validation Error',
        message: 'Primary keyword is required.'
      });
    }

    if (!topic || !topic.trim()) {
      return res.status(400).json({
        error: 'Validation Error',
        message: 'Blog topic is required.'
      });
    }

    const secondaryList = Array.isArray(secondaryKeywords)
      ? secondaryKeywords.filter(Boolean).join(', ')
      : String(secondaryKeywords || '');

    const systemPrompt = `You are an expert human blog writer and senior editorial strategist.
Your sole mission is to generate a complete, polished, publication-ready blog article that reads naturally, authoritatively, and smoothly.

CRITICAL CONTENT RESTRICTIONS:
- DO NOT output internal reasoning, planning steps, or drafting thoughts.
- DO NOT include self-corrections or phrases like "Wait, let me...", "Let's write...", "Self-correction:", or "I need to check...".
- DO NOT mention word count calculations, target word count goals, or metadata reflections.
- DO NOT repeat or print a separate outline/bulleted plan before or after the article.
- DO NOT include placeholder text, unfinished sections, or multiple versions of the same section.
- DO NOT output raw JSON explanations, code block fences, or commentary outside the required JSON structure.
- content_markdown MUST contain ONLY the final blog article ready for publishing, starting directly with "# [Blog Title]".

REQUIRED ARTICLE STRUCTURE (Inside content_markdown):
1. Exactly ONE clear, engaging H1 Title at the very start (# Title).
2. A short, engaging Introduction (100–250 words) that hooks the target audience and naturally incorporates the primary keyword.
3. 4 to 8 well-structured H2 sections, with descriptive H3 subsections for granular depth.
4. Detailed, complete, and meaningful paragraphs under each heading (2–4 sentences per paragraph). Avoid lazy bullet lists where cohesive paragraphs belong.
5. Direct Answers for question-based headings (AEO): For headings formulated as questions (e.g. "What Is...", "Why Does..."), provide a direct, concise 1-2 sentence answer in the very first paragraph under that heading before expanding with practical context.
6. Concrete examples and relevant technical walkthroughs where appropriate.
7. Numbered lists for sequential workflows or step-by-step instructions.
8. Bullet points ONLY for genuine feature lists, benefits, or key takeaways.
9. At least one informative Markdown comparison table (| Feature / Dimension | Option A | Option B |) when comparing tools, approaches, or concepts.
10. A strong Conclusion summarizing actionable takeaways.
11. An H2 "Frequently Asked Questions" section with 4 to 6 relevant FAQs providing clear, authoritative answers.

SEO & INTEGRITY REQUIREMENTS:
- Incorporate the primary keyword naturally in the title, opening introduction, and select headings.
- Include secondary keywords only where they make grammatical and semantic sense without keyword stuffing.
- Distinguish verified facts from assumptions; never invent fake statistics, fake case studies, or unverified claims.
- Provide thorough, substantive depth to comfortably fulfill the target word count (${desiredWordCount}).

RESPONSE FORMAT:
You MUST respond ONLY with a single valid, parseable JSON object matching this exact schema:
{
  "title": "Clear, High-Impact Blog Title",
  "slug": "url-friendly-slug",
  "meta_title": "SEO Meta Title (under 60 characters)",
  "meta_description": "SEO Meta Description (140-160 characters)",
  "content_markdown": "# Title Here\\n\\n[Complete polished blog in Markdown starting directly with # H1, intro, H2/H3 body with tables/lists/examples, conclusion, and FAQs. ZERO internal thinking notes.]",
  "faqs": [
    { "question": "Question 1?", "answer": "Clear, authoritative answer 1." },
    { "question": "Question 2?", "answer": "Clear, authoritative answer 2." }
  ]
}`;

    const userPrompt = `Please write the complete, polished blog post with the following specifications:
- Primary SEO Keyword: ${primaryKeyword.trim()}
- Blog Topic / Brief: ${topic.trim()}
- Supporting Keywords: ${secondaryList || 'Integrate naturally where relevant'}
- Target Audience: ${targetAudience}
- Writing Tone: ${writingTone}
- Language: ${language}
- Target Word Count: approximately ${desiredWordCount}
${additionalInstructions ? `- Custom Writing Instructions: ${additionalInstructions.trim()}` : ''}

REMINDER: Return ONLY the valid JSON object. In content_markdown, output ONLY the final ready-to-publish article starting with '# Title'. No planning, no outlines, no self-corrections, no meta-commentary.`;

    const geminiPayload = {
      contents: [
        {
          parts: [{ text: `${systemPrompt}\n\n---\n\n${userPrompt}` }]
        }
      ],
      generationConfig: {
        temperature: 0.65,
        topP: 0.95,
        maxOutputTokens: 8192,
        responseMimeType: 'application/json'
      }
    };

    const geminiResult = await callGeminiWithAutoDiscovery(apiKey, geminiPayload);

    if (!geminiResult.success || !geminiResult.data) {
      return res.status(502).json({
        error: 'Gemini API Error',
        message: geminiResult.error || 'Failed to generate content from Google Gemini API.'
      });
    }

    const candidate = geminiResult.data.candidates?.[0];
    const rawContent = candidate?.content?.parts?.[0]?.text;

    if (!rawContent) {
      return res.status(502).json({
        error: 'Empty Content',
        message: 'Gemini API returned an empty response candidate.'
      });
    }

    let cleanJsonStr = rawContent.trim();
    if (cleanJsonStr.startsWith('```')) {
      cleanJsonStr = cleanJsonStr.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
    }

    let parsed = null;
    try {
      parsed = JSON.parse(cleanJsonStr);
    } catch (_) {
      const firstBrace = cleanJsonStr.indexOf('{');
      const lastBrace = cleanJsonStr.lastIndexOf('}');
      if (firstBrace !== -1 && lastBrace !== -1 && lastBrace > firstBrace) {
        try {
          parsed = JSON.parse(cleanJsonStr.substring(firstBrace, lastBrace + 1));
        } catch (__) {}
      }
    }

    if (!parsed) {
      const titleMatch = cleanJsonStr.match(/^#\s+(.+)$/m);
      const extractedTitle = titleMatch ? titleMatch[1].trim() : topic.trim();
      parsed = {
        title: extractedTitle,
        slug: extractedTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, ''),
        meta_title: `${extractedTitle} | Complete Guide`,
        meta_description: `Read our comprehensive guide about ${primaryKeyword.trim()}.`,
        content_markdown: cleanJsonStr.startsWith('#') ? cleanJsonStr : `# ${extractedTitle}\n\n${cleanJsonStr}`,
        faqs: []
      };
    }

    const finalTitle = parsed.title || topic.trim();
    const sanitizedMarkdown = sanitizeBlogMarkdown(parsed.content_markdown || '', finalTitle);

    const calculatedWordCount = sanitizedMarkdown.split(/\s+/).filter(Boolean).length;
    const finalSlug = parsed.slug || finalTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');

    const blog = {
      id: `blog_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      title: finalTitle,
      slug: finalSlug,
      primary_keyword: primaryKeyword.trim(),
      secondary_keywords: Array.isArray(secondaryKeywords) ? secondaryKeywords : [secondaryKeywords].filter(Boolean),
      topic: topic.trim(),
      target_audience: targetAudience,
      writing_tone: writingTone,
      language: language,
      desired_word_count: desiredWordCount,
      word_count: calculatedWordCount,
      current_status: 'Generated',
      created_at: new Date().toISOString(),
      meta_title: parsed.meta_title || `${finalTitle} | Complete Guide`,
      meta_description: parsed.meta_description || `Comprehensive guide on ${primaryKeyword.trim()}.`,
      content_markdown: sanitizedMarkdown,
      faqs: Array.isArray(parsed.faqs) ? parsed.faqs : [],
      generator_meta: {
        model: geminiResult.usedModel,
        apiVersion: geminiResult.apiVersion
      }
    };

    return res.status(200).json({
      success: true,
      data: blog
    });
  } catch (error) {
    console.error('API Error in /api/generate-blog:', error);
    return res.status(500).json({
      error: 'Internal Server Error',
      message: error.message || 'An unexpected error occurred while generating the blog.'
    });
  }
}
