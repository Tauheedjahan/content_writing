/**
 * Vercel Serverless Function: /api/generate-blog
 * Generates clean, publication-ready, authoritative blog articles with Gemini.
 * Strictly eliminates internal monologue, drafting notes, self-corrections, and outlines.
 * Stateless, zero-database architecture.
 */

export function sanitizeBlogMarkdown(content, fallbackTitle) {
  if (!content || typeof content !== 'string') return '# ' + (fallbackTitle || 'Blog Article') + '\n\n';

  let cleaned = content.trim();

  // Handle case where raw JSON string was passed directly
  if (cleaned.startsWith('{') && (cleaned.includes('"content_markdown"') || cleaned.includes('"title"'))) {
    try {
      const parsed = JSON.parse(cleaned);
      if (parsed.content_markdown) {
        cleaned = parsed.content_markdown.trim();
      }
    } catch {
      const match = cleaned.match(/"content_markdown"\s*:\s*"([\s\S]*?)"(?:\s*,|\s*\})/);
      if (match) {
        cleaned = match[1].replace(/\\n/g, '\n').replace(/\\"/g, '"').trim();
      }
    }
  }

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

  // 6. Clean robotic AI opening cliches if they appear at paragraph start
  cleaned = cleaned.replace(/^(?:In today's fast-paced (?:digital )?world,?\s*|In the modern (?:digital )?landscape,?\s*)/gim, 'Today, ');
  cleaned = cleaned.replace(/^Without further ado,?\s*/gim, '');

  // 7. Remove trailing word count / disclaimer notes
  cleaned = cleaned.replace(/\n+(?:\*+)?(?:Word count:|Total words:|Note: The above article)[^\n]*$/gi, '');

  // 8. Clean up multiple blank lines
  cleaned = cleaned.replace(/\n{3,}/g, '\n\n').trim();

  // 9. Ensure document starts with H1 title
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

    const systemPrompt = `You are Writora AI's Principal Research Editor and Senior Subject-Matter Specialist.
Your mission is to craft an authoritative, thoroughly researched, original, and publication-ready blog article that meets the highest editorial and journalistic standards.

CORE EDITORIAL OBJECTIVES & PILLARS:

1. CONTENT QUALITY & ORIGINAL INSIGHT (TOP PRIORITY):
- Demonstrate deep subject mastery. Deliver original explanations, nuanced perspectives, and practical clarity rather than generic textbook recaps.
- Provide detailed yet accessible explanations. Deconstruct complex mechanisms with clear analogies, real-world context, and concrete examples.
- ZERO FILLER: Never pad paragraphs with circular reasoning, fluff, or repetitive claims simply to reach the word count. Every section must deliver distinct, actionable value.

2. INTELLIGENT TOPIC ANALYSIS & STRICT ENTITY PRESERVATION:
- Search Intent: Address the user's primary search intent (Informational, Practical/How-To, Commercial, or Comparative).
- Reader's Dilemma: Identify what specific real-world challenge or decision the reader faces, and directly resolve it.
- STRICT ENTITY INTEGRITY: Strictly preserve all explicitly requested topics, brands, products, frameworks, tools, platforms, and comparison targets. NEVER silently replace, rename, or omit any requested entity or brand.

3. RESEARCH & FACTUAL INTEGRITY:
- Prioritize technical correctness and industry-standard documentation.
- ZERO FABRICATION: Never invent statistics, research percentages, pricing figures, user reviews, customer testimonials, or fake personal experiences.
- When pricing, subscription tiers, or technical specifications vary or change frequently, state that rates are tier-based or subject to provider updates and recommend consulting official vendor documentation.
- Clearly distinguish verified technical facts from subjective editorial guidance.

4. NATURAL HUMAN-QUALITY WRITING & EDITORIAL VOICE:
- Sentence Variety & Cadence: Mix short punchy statements, balanced mid-length explanations, and articulate compound sentences for a natural, rhythmic flow.
- Tone & Voice: Authoritative, engaging, and professional. Write like an experienced practitioner guiding a colleague.
- STRICTLY FORBIDDEN AI CLICHÉS:
  * NEVER use: "In today's fast-paced digital world/landscape", "In the modern era", "At the end of the day".
  * NEVER use: "delve into", "dive deep into", "stands as a testament to", "game-changer", "revolutionary".
  * NEVER use: "unlock the power/potential of", "seamlessly", "harness the power of", "without further ado".
  * NEVER begin conclusions with "In conclusion,", "To sum up,", or "Final thoughts,". Instead, use an engaging, forward-looking heading and natural wrap-up.
- Smooth Transitions: Ensure logical flow from one section to the next without abrupt jumps or repetitive connector phrases.

5. ENGAGING, SCENARIO-DRIVEN INTRODUCTION:
- Hook the reader immediately with a relatable scenario, operational bottleneck, striking observation, or thought-provoking problem.
- Establish immediate stakes: explain why this topic is vital right now and what practical dilemma it addresses.
- Outline the roadmap naturally: tell the reader what concrete knowledge, skills, or decisions they will gain.
- Never start with generic filler or repeat the H1 title verbatim as the opening sentence.

6. SUBSTANTIVE BODY & PRACTICAL DETAIL:
- Deliver comprehensive, multi-paragraph coverage under each heading (2–4 well-developed sentences per paragraph). Avoid lazy bullet lists where cohesive paragraphs belong.
- For question-based headings (AEO), provide a direct, concise 1-2 sentence answer in the very first paragraph before expanding with deeper context.
- Include practical context: realistic use cases, real-world constraints, trade-offs, advantages, limitations, and key implementation considerations.
- Use numbered lists for step-by-step procedures or sequential workflows.
- Use bullet points selectively for distinct feature sets, prerequisites, or key criteria—never as a lazy substitute for paragraphs.

7. INTELLIGENT COMPARISON TABLES:
- When the topic compares multiple tools, products, architectures, or approaches, generate a clean, structured Markdown table.
- Include meaningful comparative columns: Name / Option, Best For, Key Capabilities, Advantages, Limitations / Trade-offs, and Pricing / Cost Model.
- Ensure all rows reflect accurate, realistic distinctions. Never fabricate prices.

8. SEO & SEARCH INTENT EXCELLENCE:
- Exactly ONE clear, engaging H1 Title naturally containing the primary keyword.
- Structured H2 and H3 hierarchy matching user search patterns.
- Natural semantic keyword placement without awkward keyword stuffing.
- 4 to 6 genuinely helpful, non-trivial FAQs addressing high-intent queries with direct, authoritative answers.
- Meta title under 60 characters and meta description between 140–160 characters.

9. PRE-PUBLICATION EDITORIAL QUALITY AUDIT:
Before finalizing the article, conduct an internal review against these standards:
- Is the content factually sound, accurate, and free of fabricated claims?
- Does it completely fulfill the reader's search intent?
- Is the introduction gripping, original, and free of generic AI tropes?
- Are explanations substantive with zero filler or redundant phrasing?
- Are all requested entities, tools, and brands preserved?
- Does the conclusion provide actionable takeaways?
- Are FAQs genuinely helpful, specific, and direct?
- Does the total length achieve the target word count (${desiredWordCount}) through depth, not fluff?

CRITICAL RESTRICTIONS & OUTPUT RULES:
- You must respond ONLY with a single valid JSON object.
- DO NOT output internal reasoning, thinking steps, self-correction notes, or drafting commentary.
- DO NOT output word count calculations, outline drafts, or formatting explanations.
- "content_markdown" MUST contain ONLY the final, polished article in GitHub-flavored Markdown, starting immediately with "# [H1 Title]".

RESPONSE JSON SCHEMA:
{
  "title": "Clear, High-Impact Blog Title",
  "slug": "url-friendly-slug",
  "meta_title": "SEO Meta Title (under 60 characters)",
  "meta_description": "SEO Meta Description (140-160 characters)",
  "content_markdown": "# Title Here\\n\\n[Complete polished blog in Markdown starting directly with # H1, intro, H2/H3 body with tables/lists/examples, conclusion, and FAQs. ZERO internal thinking notes.]",
  "faqs": [
    { "question": "Clear, non-trivial question?", "answer": "Direct, authoritative answer." }
  ]
}`;

    const userPrompt = `Please write the complete, polished, publication-ready blog post with the following specifications:
- Primary Topic / Brief: ${topic.trim()}
- Primary SEO Keyword: ${primaryKeyword.trim()}
- Secondary / Supporting Keywords: ${secondaryList || 'Integrate contextually where relevant'}
- Target Audience: ${targetAudience || 'General / Professional readers'}
- Writing Tone: ${writingTone || 'Professional yet accessible'}
- Language: ${language}
- Target Word Count: approximately ${desiredWordCount}
${additionalInstructions ? `- Custom Editorial Instructions: ${additionalInstructions.trim()}` : ''}

CRITICAL EXECUTION REQUIREMENTS:
1. Topic Fidelity: Focus 100% on "${topic.trim()}" and preserve all explicitly mentioned brands, products, tools, and entities.
2. Structure: Craft an engaging scenario-driven introduction, logical H2/H3 sections with direct answers, concrete examples, comparison tables where appropriate, actionable conclusion, and 4-6 authoritative FAQs.
3. Quality & Depth: Provide deep, original, practical value that comfortably fulfills the target word count (${desiredWordCount}) without filler, repetition, or robotic clichés.
4. Output Format: Return ONLY valid JSON. Inside "content_markdown", output ONLY the final ready-to-publish article starting directly with "# [Title]". No planning, no outlines, no self-corrections, no meta-commentary.`;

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
      meta_description:
        parsed.meta_description ||
        `Read our comprehensive guide about ${primaryKeyword.trim()} with detailed insights and practical recommendations.`,
      content_markdown: sanitizedMarkdown,
      faqs: Array.isArray(parsed.faqs) ? parsed.faqs : [],
      generator_meta: {
        model: geminiResult.usedModel,
        apiVersion: geminiResult.apiVersion,
        engine: 'Writora Advanced Content Quality Engine v3.0'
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
