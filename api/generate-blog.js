/**
 * Vercel Serverless Function: /api/generate-blog
 * Securely connects to Google Gemini API using process.env.GEMINI_API_KEY.
 * Dynamically resolves models via ModelService.ListModels across v1 & v1beta.
 * Stateless, zero-database architecture.
 */

/**
 * Dynamically queries Google's ModelService.ListModels to discover valid models,
 * then invokes generateContent across v1 and v1beta API routes.
 */
async function callGeminiWithAutoDiscovery(apiKey, requestPayload) {
  const userSpecifiedModel = process.env.GEMINI_MODEL
    ? process.env.GEMINI_MODEL.trim().replace(/^models\//, '')
    : null;

  // 1. Query ModelService.ListModels across v1 and v1beta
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
          .filter(m => Array.isArray(m.supportedGenerationMethods) && m.supportedGenerationMethods.includes('generateContent'))
          .map(m => m.name.replace(/^models\//, ''));

        if (contentModels.length > 0) {
          // If user specified a model and it's supported, prioritize it
          if (userSpecifiedModel && contentModels.includes(userSpecifiedModel)) {
            discoveredPairs.push({ model: userSpecifiedModel, apiVersion: apiVer });
          }

          // Prioritize known high-quality models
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

          // Append any other model that supports generateContent
          for (const m of contentModels) {
            if (!discoveredPairs.some(p => p.model === m && p.apiVersion === apiVer)) {
              discoveredPairs.push({ model: m, apiVersion: apiVer });
            }
          }
        }
      }
    } catch (_) {
      // Ignore network/DNS errors during discovery and proceed to fallbacks
    }
  }

  // 2. Comprehensive static fallbacks (both v1 and v1beta)
  const staticFallbacks = [
    ...(userSpecifiedModel ? [
      { model: userSpecifiedModel, apiVersion: 'v1' },
      { model: userSpecifiedModel, apiVersion: 'v1beta' }
    ] : []),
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

  // Merge discovered candidates first, followed by static fallbacks (deduped)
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
      try { parsedErr = JSON.parse(errText); } catch (_) {}

      lastError = parsedErr?.error?.message || `Model ${model} on ${apiVersion} returned HTTP ${response.status}: ${response.statusText}`;

      // Stop cycling if API key is explicitly rejected as invalid (400 or 403)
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
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,OPTIONS,PATCH,DELETE,POST,PUT');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'X-CSRF-Token, X-Requested-With, Accept, Accept-Version, Content-Length, Content-MD5, Content-Type, Date, X-Api-Version'
  );

  // Handle preflight requests
  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  // Only allow POST
  if (req.method !== 'POST') {
    return res.status(405).json({
      error: 'Method Not Allowed',
      message: 'Only POST requests are supported for /api/generate-blog'
    });
  }

  try {
    // 1. Read API Key from Environment
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey || !apiKey.trim()) {
      return res.status(500).json({
        error: 'Missing Configuration',
        message: 'GEMINI_API_KEY is not configured in Vercel environment variables.'
      });
    }

    // 2. Parse and Validate Request Body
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

    // 3. Build Detailed System and Content Prompt
    const systemPrompt = `You are an elite, publication-grade blog writer, SEO/AEO strategist, and domain specialist.
Your mission is to write a comprehensive, authoritative, deeply engaging, and natural blog article strictly on the user's topic.

CORE PRINCIPLES:
1. STRICT TOPICAL RELEVANCE:
   - Stay 100% focused on the primary keyword and topic.
   - Do NOT wander into unrelated generic SEO filler, unrelated hosting, or off-topic marketing jargon.
   - Weave secondary keywords in naturally only where grammatically and contextually appropriate. Never force keywords into clunky sentences.

2. EDITORIAL STRUCTURE:
   - One compelling H1 title at the very top.
   - Engaging introduction (100–250 words) that hooks the reader and establishes clear relevance.
   - 4 to 8 detailed H2 and H3 sections covering every practical aspect of the topic.
   - AEO (Answer Engine Optimization): For question-based headings (e.g. "What Is...", "Why Does..."), provide a direct, concise 1-2 sentence answer immediately in the first paragraph before elaborating.
   - Short, punchy paragraphs (2–4 sentences).
   - Use bullet points for feature lists, benefits, or considerations.
   - Use numbered lists for step-by-step processes or workflows.
   - Include at least one practical Markdown comparison table (| Feature / Dimension | Option A | Option B |) where a comparison adds value.
   - Include practical examples, technical explanations, or configuration/code snippets when appropriate.
   - A strong Conclusion summarizing practical takeaways.
   - An H2 "Frequently Asked Questions" section with 4 to 6 relevant FAQs with clear, helpful answers.

3. EEAT & INTEGRITY:
   - Provide accurate, reproducible explanations.
   - Never fabricate statistics, fake case studies, or unverified claims.
   - Write in an authentic, natural human cadence with varied sentence structures.

4. TARGET LENGTH:
   - Target word count: approximately ${desiredWordCount}. Provide thorough, substantive depth to comfortably fulfill this length.

RESPONSE FORMAT REQUIREMENTS:
You MUST respond ONLY with a single valid JSON object (no markdown code blocks, backticks, or text outside the JSON).
The JSON object must have this exact structure:
{
  "title": "Clear, High-Impact Blog Title",
  "slug": "url-friendly-slug",
  "meta_title": "SEO Meta Title (under 60 characters)",
  "meta_description": "SEO Meta Description (140-160 characters)",
  "content_markdown": "# Title Here\\n\\n[Complete article in Markdown formatting with H1, H2, H3, intro, comparison table, lists, conclusion, and FAQs]",
  "faqs": [
    { "question": "Question 1?", "answer": "Clear, informative answer 1." },
    { "question": "Question 2?", "answer": "Clear, informative answer 2." }
  ]
}`;

    const userPrompt = `Please write the blog post with the following specifications:
- Primary SEO Keyword: ${primaryKeyword.trim()}
- Topic / Brief: ${topic.trim()}
- Secondary Keywords: ${secondaryList || 'None specified'}
- Target Audience: ${targetAudience}
- Writing Tone: ${writingTone}
- Language: ${language}
- Target Word Count: approximately ${desiredWordCount}
${additionalInstructions ? `- Custom Instructions: ${additionalInstructions.trim()}` : ''}

Generate the complete, publication-ready article now. Return only valid JSON.`;

    // 4. Connect to Google Gemini API using Auto-Discovery
    const geminiPayload = {
      contents: [
        {
          parts: [
            { text: `${systemPrompt}\n\n---\n\n${userPrompt}` }
          ]
        }
      ],
      generationConfig: {
        temperature: 0.7,
        topP: 0.95,
        maxOutputTokens: 8192
      }
    };

    const geminiResult = await callGeminiWithAutoDiscovery(apiKey, geminiPayload);

    if (!geminiResult.success || !geminiResult.data) {
      return res.status(502).json({
        error: 'Gemini API Error',
        message: geminiResult.error || 'Failed to generate content from Google Gemini API.'
      });
    }

    const geminiData = geminiResult.data;

    // 5. Extract and parse generated text
    const candidate = geminiData.candidates?.[0];
    const rawContent = candidate?.content?.parts?.[0]?.text;

    if (!rawContent) {
      return res.status(502).json({
        error: 'Empty Content',
        message: 'Gemini API returned an empty response candidate.'
      });
    }

    // Strip potential markdown formatting if wrapped in ```json ... ```
    let cleanJsonStr = rawContent.trim();
    if (cleanJsonStr.startsWith('```')) {
      cleanJsonStr = cleanJsonStr.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
    }

    let parsed = null;
    try {
      parsed = JSON.parse(cleanJsonStr);
    } catch (parseError) {
      // Attempt substring extraction between outer braces
      const firstBrace = cleanJsonStr.indexOf('{');
      const lastBrace = cleanJsonStr.lastIndexOf('}');
      if (firstBrace !== -1 && lastBrace !== -1 && lastBrace > firstBrace) {
        try {
          parsed = JSON.parse(cleanJsonStr.substring(firstBrace, lastBrace + 1));
        } catch (_) {}
      }
    }

    // Fallback if model returned raw markdown instead of JSON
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
    let contentMarkdown = parsed.content_markdown || '';
    if (!contentMarkdown.startsWith('# ')) {
      contentMarkdown = `# ${finalTitle}\n\n${contentMarkdown}`;
    }

    const calculatedWordCount = contentMarkdown.split(/\s+/).filter(Boolean).length;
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
      content_markdown: contentMarkdown,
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
