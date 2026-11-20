/**
 * Gemini Service for WriteFlow / Writora AI Backend
 * Advanced Content Generation Engine:
 * - Stage 1: Strategy & Outline Generation
 * - Stage 2: Full Blog Generation with Accurate Word Count Expansion (~1500, ~2000, ~2500, ~3000 words)
 * - Full settings integration: Search Intent, Tone, Audience, Brand Name, CTA, SEO Settings, Tables
 * - Topic-dependent intelligent table generation
 * - Strict editorial quality validation and retry loop
 * Stateless, zero-database architecture.
 */

import { sanitizeBlogMarkdown } from '../utils/sanitizer.js';
import { extractBriefConstraints, validateBlogOutput } from '../utils/qualityValidator.js';

export { sanitizeBlogMarkdown, extractBriefConstraints, validateBlogOutput };

/**
 * Computes section-by-section word count guidance and targets based on user input.
 */
function getWordCountGuidance(desiredWordCount) {
  const match = String(desiredWordCount).match(/\d+/);
  const targetWords = match ? parseInt(match[0], 10) : 1200;

  let minSections = 4;
  let wordsPerSection = 220;

  if (targetWords <= 1000) {
    minSections = 4;
    wordsPerSection = 200;
  } else if (targetWords <= 1500) {
    minSections = 5;
    wordsPerSection = 240;
  } else if (targetWords <= 2000) {
    minSections = 6;
    wordsPerSection = 280;
  } else if (targetWords <= 2500) {
    minSections = 7;
    wordsPerSection = 320;
  } else {
    minSections = 8;
    wordsPerSection = 350;
  }

  return {
    targetWords,
    minSections,
    wordsPerSection,
    toleranceMin: Math.round(targetWords * 0.9),
    toleranceMax: Math.round(targetWords * 1.1)
  };
}

/**
 * Dynamically queries Google's ModelService.ListModels across v1 & v1beta
 * Supports native system_instruction with automatic fallback.
 */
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

      // Check if model rejected system_instruction (backward compatibility)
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

export class GeminiService {
  /**
   * Stage 1: Generates an Editorial Strategy & Section Outline for approval
   */
  async generateOutline(payload) {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey || !apiKey.trim()) {
      const err = new Error('GEMINI_API_KEY is not configured in the Backend environment variables.');
      err.status = 500;
      throw err;
    }

    const {
      topic,
      primaryKeyword,
      secondaryKeywords = [],
      targetAudience = 'General Readers',
      searchIntent = 'Informational',
      writingTone = 'Conversational',
      desiredWordCount = '1200 words',
      brandName = '',
      callToAction = '',
      language = 'English'
    } = payload || {};

    const briefConstraints = extractBriefConstraints(topic, '');
    const guidance = getWordCountGuidance(desiredWordCount);

    const systemInstruction = `You are the Lead Content Architect and SEO Strategist at Writora AI.
Your role is to design an authoritative, search-optimized blog strategy and heading outline.

OUTPUT FORMAT:
Respond with ONLY a single valid JSON object with this exact schema:
{
  "proposed_h1": "Compelling H1 Title incorporating primary keyword",
  "target_keyword": "${primaryKeyword.trim()}",
  "search_intent": "${searchIntent}",
  "target_audience": "${targetAudience}",
  "main_user_question": "The core question or dilemma this article answers directly",
  "outline": [
    {
      "heading": "Section Heading (H2)",
      "level": 2,
      "purpose": "What this section achieves and key concepts covered",
      "estimated_words": 280,
      "subheadings": ["H3 Specific Subheading 1", "H3 Specific Subheading 2"]
    }
  ],
  "proposed_tables": [
    {
      "title": "Table Title (e.g. Feature Comparison or Pricing Breakdown)",
      "purpose": "What data or comparisons this table illustrates"
    }
  ],
  "estimated_total_words": ${guidance.targetWords}
}`;

    const userPrompt = `Create a high-impact, topic-tailored blog outline for:
- Topic: ${topic.trim()}
- Primary Keyword: ${primaryKeyword.trim()}
- Secondary Keywords: ${(Array.isArray(secondaryKeywords) ? secondaryKeywords : [secondaryKeywords]).filter(Boolean).join(', ')}
- Target Audience: ${targetAudience}
- Search Intent: ${searchIntent}
- Writing Tone: ${writingTone}
- Target Total Word Count: ${desiredWordCount} (Aim for ~${guidance.targetWords} words distributed across sections)
${brandName ? `- Brand to Feature: ${brandName}` : ''}
${callToAction ? `- Call to Action Goal: ${callToAction}` : ''}
${briefConstraints.explicitEntities.length > 0 ? `- Specific Entities to Review: ${briefConstraints.explicitEntities.join(', ')}` : ''}

CRITICAL: Return ONLY valid JSON. Adapt the structure specifically to the topic and intent (e.g., if comparison, plan comparison sections and tables; if educational or tutorial, plan sequential steps and examples).`;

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

    const res = await callGeminiWithAutoDiscovery(apiKey, geminiPayload);
    if (!res.success || !res.data) {
      throw new Error(res.error || 'Failed to generate outline from Gemini.');
    }

    const raw = res.data.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!raw) throw new Error('Empty outline response.');

    let clean = raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
    try {
      return JSON.parse(clean);
    } catch (_) {
      const fb = clean.indexOf('{');
      const lb = clean.lastIndexOf('}');
      if (fb !== -1 && lb > fb) {
        return JSON.parse(clean.substring(fb, lb + 1));
      }
      throw new Error('Failed to parse outline JSON.');
    }
  }

  /**
   * Stage 2: Generates the Full Blog Article with Word Count Expansion & Quality Validation
   */
  async generateBlog(payload) {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey || !apiKey.trim()) {
      const err = new Error('GEMINI_API_KEY is not configured in the Backend environment variables.');
      err.status = 500;
      throw err;
    }

    const {
      primaryKeyword,
      topic,
      secondaryKeywords = [],
      targetAudience = 'General Readers',
      searchIntent = 'Informational',
      writingTone = 'Conversational',
      language = 'English',
      desiredWordCount = '1200 words',
      brandName = '',
      callToAction = '',
      seoSettings = {},
      additionalInstructions = '',
      approvedOutline = null
    } = payload || {};

    if (!primaryKeyword || !primaryKeyword.trim()) {
      const err = new Error('Primary keyword is required.');
      err.status = 400;
      throw err;
    }

    if (!topic || !topic.trim()) {
      const err = new Error('Blog topic is required.');
      err.status = 400;
      throw err;
    }

    const briefConstraints = extractBriefConstraints(topic, additionalInstructions);
    const guidance = getWordCountGuidance(desiredWordCount);

    const systemInstruction = `You are the Lead Technology Editor at Writora AI.
Your mission is to write a complete, polished, publication-ready article directly into the required JSON format.

CORE EDITORIAL REQUIREMENTS:
1. CONTENT BRIEF IS SOURCE OF TRUTH:
   - Follow the user's content brief strictly (topic, primary keyword, target audience, tone, word count, and specific entities).
   - If specific providers, brands, or tools are requested, review EXACTLY those specified items in dedicated H2 sections.
   - Never introduce alternative provider lists or unrequested candidates. Never replace a requested brand or provider.
   - If template instructions repeat or conflict, prioritize the specific final content requirements and provider list.

2. ACCURATE WORD COUNT TARGET (~${guidance.targetWords} WORDS):
   - You must write a substantive, comprehensive article reaching approximately ${guidance.targetWords} words (between ${guidance.toleranceMin} and ${guidance.toleranceMax} words in the article body).
   - To achieve this naturally without filler: write an in-depth introduction (~250 words), at least ${guidance.minSections} major H2 sections with ~${guidance.wordsPerSection} words per section divided into 3 to 5 multi-sentence paragraphs, granular H3 subsections, concrete examples, realistic trade-offs, and technical specifics. Do not abbreviate or summarize.

3. SMART, TOPIC-DEPENDENT TABLES:
   - Assess whether the topic genuinely benefits from a tabular comparison or dataset summary.
   - If comparing products/services/tools: generate clean, comprehensive comparison table(s) with meaningful columns (Provider/Tool, Best For, Key Capabilities, Strengths, Limitations, Pricing Model).
   - If explaining a single concept, tutorial, or narrative where tables add no genuine value: do NOT force a decorative or artificial table.

4. TECHNICAL ACCURACY & ZERO FABRICATION:
   - Explain server and software technologies clearly (e.g. LiteSpeed vs standard Apache/Nginx, SSD vs NVMe storage, SSL, CDN integration, and Indian data center infrastructure in Mumbai/Bangalore).
   - Accurately explain performance and SEO: Local Indian servers reduce latency and Time to First Byte (TTFB) for domestic visitors, improving Core Web Vitals (LCP/INP) and user experience. Never claim server location in India magically guarantees higher Google rankings on its own.
   - Pricing Transparency: Discuss introductory discounts vs higher renewal costs accurately. If renewal terms or prices vary by billing cycle, state this clearly rather than inventing arbitrary numbers.
   - Include practical migration steps and scalability advice.

5. STRICT OUTPUT RULES:
   - Output ONLY the single valid JSON object.
   - In 'content_markdown', include ONLY the finished article ready for publication.
   - NEVER output internal drafting notes, mental outlines, planning thoughts, self-corrections, word count checks, or conversational filler like "Let's go" or "I need to make sure".
   - Start 'content_markdown' directly with '# [Article Title]'.`;

    let finalBlog = null;
    let lastError = null;
    let retryFeedback = null;
    const maxAttempts = 3;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      const secondaryList = Array.isArray(secondaryKeywords)
        ? secondaryKeywords.filter(Boolean).join(', ')
        : String(secondaryKeywords || '');

      let entityInstructions = '';
      if (briefConstraints.explicitEntities && briefConstraints.explicitEntities.length > 0) {
        entityInstructions = `SPECIFIC ITEMS/PROVIDERS TO REVIEW (Exactly ${briefConstraints.explicitEntities.length}):
${briefConstraints.explicitEntities.map((e, idx) => `${idx + 1}. ${e}`).join('\n')}
- You must dedicate an in-depth H2 review section to EACH of these ${briefConstraints.explicitEntities.length} providers.
- Do NOT add other providers. Do NOT introduce an alternate 10-provider list. Do NOT replace any of these providers.`;
      } else if (briefConstraints.targetCount) {
        entityInstructions = `ITEM COUNT TO REVIEW:
- The topic specifies ${briefConstraints.targetCount} items. You must review EXACTLY ${briefConstraints.targetCount} distinct, leading items in dedicated H2 sections.`;
      }

      let userPrompt = `Please generate the complete, publication-ready article based on this exact content brief:

TOPIC & BRIEF:
- Topic: ${topic.trim()}
- Primary Keyword: ${primaryKeyword.trim()}
- Secondary Keywords: ${secondaryList || 'None specified'}
- Target Audience: ${targetAudience}
- Search Intent: ${searchIntent}
- Writing Tone: ${writingTone}
- Language: ${language}
- Target Word Count: EXACTLY ~${guidance.targetWords} words (Aim for ${guidance.toleranceMin}–${guidance.toleranceMax} words in article body)
${brandName ? `- Brand to Feature Naturally: ${brandName}` : ''}
${callToAction ? `- Call to Action Goal: ${callToAction}` : ''}
${seoSettings.tableStrategy ? `- Table Strategy: ${seoSettings.tableStrategy}` : ''}

${entityInstructions ? `${entityInstructions}\n` : ''}${approvedOutline ? `APPROVED OUTLINE TO FOLLOW STRICTLY:\n${JSON.stringify(approvedOutline, null, 2)}\n` : ''}${additionalInstructions ? `ADDITIONAL USER INSTRUCTIONS:\n${additionalInstructions.trim()}\n(Note: If any template notes repeat or conflict, prioritize the specific provider list and final brief above.)\n` : ''}
REQUIRED JSON RESPONSE SCHEMA:
{
  "title": "Clear, High-Impact Blog Title",
  "slug": "url-friendly-slug",
  "meta_title": "SEO Meta Title (under 60 characters)",
  "meta_description": "SEO Meta Description (140-160 characters)",
  "quick_answer": "Concise direct answer / featured snippet summary answering user's primary query in 40-60 words",
  "content_markdown": "# Title Here\\n\\n[Complete polished blog in Markdown starting directly with # H1, intro, provider reviews, comparison table, buying/migration guide, conclusion, and FAQs. ZERO internal thinking or drafting notes.]",
  "faqs": [
    { "question": "Clear question?", "answer": "Direct, authoritative answer." }
  ],
  "internal_link_suggestions": [
    { "anchor_text": "e.g. web hosting checklist", "suggested_topic": "related topic" }
  ],
  "external_source_suggestions": [
    { "source_name": "Official Documentation / Standard", "reference_purpose": "reference topic" }
  ]
}

REMINDER: Return ONLY valid JSON. In 'content_markdown', output ONLY the final publish-ready article text. Start directly with '# [Title]'. No mental outlines, no self-corrections, no drafting notes.`;

      if (retryFeedback) {
        userPrompt += `\n\nCRITICAL RETRY CORRECTION (Attempt ${attempt}):
Your previous response was rejected because: "${retryFeedback}".
You must regenerate the response now to resolve this:
1. Ensure 'content_markdown' contains ONLY the finished publishable article.
2. Completely eliminate any mental outlines, self-corrections, or planning text.
3. Review EXACTLY the requested providers (${briefConstraints.explicitEntities.join(', ') || 'as specified in the brief'}).
4. Fulfill the target word count of ~${guidance.targetWords} words with rich, substantive analysis.`;
      }

      const geminiPayload = {
        system_instruction: { parts: [{ text: systemInstruction }] },
        contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
        generationConfig: {
          temperature: 0.42,
          topP: 0.92,
          maxOutputTokens: 16384, // Full headroom for 2,000-3,000 words
          responseMimeType: 'application/json'
        }
      };

      const geminiResult = await callGeminiWithAutoDiscovery(apiKey, geminiPayload);

      if (!geminiResult.success || !geminiResult.data) {
        lastError = geminiResult.error || 'Failed to generate content from Google Gemini API.';
        continue;
      }

      const candidate = geminiResult.data.candidates?.[0];
      const rawContent = candidate?.content?.parts?.[0]?.text;

      if (!rawContent) {
        lastError = 'Gemini API returned an empty response candidate.';
        continue;
      }

      let cleanJsonStr = rawContent.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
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
        lastError = 'Failed to parse JSON response from Gemini.';
        retryFeedback = 'Response was not valid JSON.';
        continue;
      }

      // Run strict editorial output validation
      const validation = validateBlogOutput(parsed, briefConstraints);

      if (!validation.isValid) {
        console.warn(`[Writora AI Validation Attempt ${attempt}/${maxAttempts}] Rejected: ${validation.reason}`);
        retryFeedback = validation.reason;
        lastError = validation.reason;
        continue;
      }

      // Check Word Count Target: If significantly below target (< 80% of desired words), execute Deepening Continuation Pass
      let initialWords = (parsed.content_markdown || '').split(/\s+/).filter(Boolean).length;
      if (initialWords < guidance.targetWords * 0.8 && guidance.targetWords >= 1500) {
        console.log(`[Writora AI Word Count] Initial draft was ${initialWords} words. Deepening to target ${guidance.targetWords} words...`);
        try {
          const expansionPrompt = `The article below is currently ${initialWords} words, but the requested target is ~${guidance.targetWords} words.
Please expand and deepen the article body to achieve ~${guidance.targetWords} words (between ${guidance.toleranceMin} and ${guidance.toleranceMax} words).

EXPANSION INSTRUCTIONS:
- Deepen each section with technical nuances, practical implementation walkthroughs, real-world case scenarios, pros/cons, and operational trade-offs.
- Do NOT repeat existing sentences or paragraphs.
- Keep the existing H1, headings, and structure intact while providing richer multi-paragraph explanations under each section.
- Return ONLY the updated JSON with the expanded 'content_markdown'.

CURRENT ARTICLE:
${parsed.content_markdown}`;

          const expansionPayload = {
            system_instruction: { parts: [{ text: systemInstruction }] },
            contents: [{ role: 'user', parts: [{ text: expansionPrompt }] }],
            generationConfig: {
              temperature: 0.45,
              topP: 0.95,
              maxOutputTokens: 16384,
              responseMimeType: 'application/json'
            }
          };

          const expRes = await callGeminiWithAutoDiscovery(apiKey, expansionPayload);
          if (expRes.success && expRes.data) {
            const expRaw = expRes.data.candidates?.[0]?.content?.parts?.[0]?.text;
            if (expRaw) {
              const expClean = expRaw.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
              const expParsed = JSON.parse(expClean);
              if (expParsed && expParsed.content_markdown) {
                const expWords = expParsed.content_markdown.split(/\s+/).filter(Boolean).length;
                if (expWords > initialWords) {
                  parsed.content_markdown = expParsed.content_markdown;
                  if (expParsed.title) parsed.title = expParsed.title;
                  if (expParsed.faqs && expParsed.faqs.length > 0) parsed.faqs = expParsed.faqs;
                }
              }
            }
          }
        } catch (expErr) {
          console.warn('[Writora AI Word Count] Deepening pass skipped due to error:', expErr.message);
        }
      }

      finalBlog = {
        parsed,
        usedModel: geminiResult.usedModel,
        apiVersion: geminiResult.apiVersion
      };
      break;
    }

    if (!finalBlog) {
      const err = new Error(lastError || 'Failed to generate publication-ready article meeting strict guidelines.');
      err.status = 502;
      throw err;
    }

    const { parsed, usedModel, apiVersion } = finalBlog;
    const finalTitle = parsed.title || topic.trim();
    const sanitizedMarkdown = sanitizeBlogMarkdown(parsed.content_markdown || '', finalTitle);
    const calculatedWordCount = sanitizedMarkdown.split(/\s+/).filter(Boolean).length;
    const finalSlug = parsed.slug || finalTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');

    return {
      id: `blog_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      title: finalTitle,
      slug: finalSlug,
      primary_keyword: primaryKeyword.trim(),
      secondary_keywords: Array.isArray(secondaryKeywords) ? secondaryKeywords : [secondaryKeywords].filter(Boolean),
      topic: topic.trim(),
      target_audience: targetAudience,
      search_intent: searchIntent,
      writing_tone: writingTone,
      language: language,
      brand_name: brandName,
      call_to_action: callToAction,
      desired_word_count: desiredWordCount,
      word_count: calculatedWordCount,
      current_status: 'Generated',
      created_at: new Date().toISOString(),
      meta_title: parsed.meta_title || `${finalTitle} | Complete Guide`,
      meta_description:
        parsed.meta_description ||
        `Read our comprehensive guide about ${primaryKeyword.trim()} with detailed insights and practical recommendations.`,
      quick_answer: parsed.quick_answer || null,
      content_markdown: sanitizedMarkdown,
      faqs: Array.isArray(parsed.faqs) ? parsed.faqs : [],
      internal_link_suggestions: Array.isArray(parsed.internal_link_suggestions) ? parsed.internal_link_suggestions : [],
      external_source_suggestions: Array.isArray(parsed.external_source_suggestions) ? parsed.external_source_suggestions : [],
      generator_meta: {
        model: usedModel,
        apiVersion: apiVersion,
        engine: 'Writora Advanced Quality Engine v5.0'
      }
    };
  }

  /**
   * Stage 3: Comprehensive Blog Quality, SEO, E-E-A-T, AEO & Content Quality Audit
   */
  async analyzeBlog(payload) {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey || !apiKey.trim()) {
      const err = new Error('GEMINI_API_KEY is not configured in the Backend environment variables.');
      err.status = 500;
      throw err;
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
    } = payload || {};

    if (!content || !content.trim()) {
      const err = new Error('Blog content is required for quality and SEO analysis.');
      err.status = 400;
      throw err;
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
Respond with ONLY a single valid JSON object adhering strictly to this schema:
{
  "overallScore": 84,
  "status": "Good",
  "editorialDisclaimer": "This score is WriteFlow AI's editorial assessment, NOT an official Google score, Google ranking factor measurement or guarantee of ranking.",
  "summary": "Summary of strengths, key quality gaps, and immediate actionable steps.",
  "counts": {
    "passedChecks": 18,
    "partiallyPassedChecks": 4,
    "missingChecks": 3,
    "totalChecks": 25
  },
  "comparison": {
    "isReanalysis": false,
    "previousScore": null,
    "scoreDiff": 0,
    "resolvedIssues": [],
    "remainingIssues": []
  },
  "categories": [
    {
      "id": "eeat",
      "name": "E-E-A-T Analysis",
      "score": 78,
      "status": "Good",
      "description": "Evaluation of Experience, Expertise, Authoritativeness, and Trustworthiness.",
      "subdimensions": {
        "experience": "Evaluation of first-hand practical knowledge and real-world examples",
        "expertise": "Evaluation of technical accuracy, depth, and terminology precision",
        "authoritativeness": "Evaluation of credible citations, industry sources, and domain authority",
        "trustworthiness": "Evaluation of transparency, factual claim validity, and zero fabrication"
      },
      "checks": [
        {
          "name": "First-Hand Experience & Real-World Observations",
          "dimension": "Experience",
          "status": "Missing",
          "reason": "The article explains concepts theoretically without personal walkthrough observations or real-world implementation case studies.",
          "evidence": "Descriptions are purely conceptual without first-person testing logs or project scenarios.",
          "recommendation": "Incorporate a real-world scenario or author observation detailing direct operational experience.",
          "example": "For instance: 'In our testing across 50,000 requests, server response latency dropped by 42% after configuring object caching.'",
          "sectionHeading": "Performance Analysis"
        },
        {
          "name": "Technical Depth & Terminology Precision",
          "dimension": "Expertise",
          "status": "Present",
          "reason": "Uses accurate, domain-appropriate technical terminology and explains mechanisms clearly.",
          "evidence": "Accurately distinguishes LiteSpeed web server architecture from traditional Apache.",
          "recommendation": "Maintain this technical rigor across all future technical subtopics.",
          "example": "Keep explaining technical trade-offs in depth.",
          "sectionHeading": "Architecture Overview"
        },
        {
          "name": "Authoritative Citations & References",
          "dimension": "Authoritativeness",
          "status": "Partially Present",
          "reason": "Mentions industry standards but lacks direct citations to official benchmarks or documentation.",
          "evidence": "Cites general performance benefits without referencing official project documentation.",
          "recommendation": "Cite primary vendor documentation or recognized third-party benchmarking bodies.",
          "example": "Reference official documentation or vendor whitepapers.",
          "sectionHeading": "Key Capabilities"
        },
        {
          "name": "Factual Transparency & Trustworthiness",
          "dimension": "Trustworthiness",
          "status": "Present",
          "reason": "Claims are measured, renewal cost nuances are discussed transparently, and no fabricated statistics are present.",
          "evidence": "Distinguishes introductory promotional rates from standard renewal rates.",
          "recommendation": "Continue transparent disclosure of operational trade-offs and renewal terms.",
          "example": "Clearly delineate base vs premium tier capabilities.",
          "sectionHeading": "Pricing & Renewal Nuances"
        }
      ]
    },
    {
      "id": "aeo",
      "name": "Answer Engine Optimization (AEO)",
      "score": 88,
      "status": "Good",
      "description": "Readiness for AI answer engines, featured snippets, and conversational search.",
      "checks": [
        {
          "name": "Direct Query Resolution in Introduction",
          "status": "Present",
          "reason": "The introductory section immediately clarifies the core user dilemma without unnecessary preamble.",
          "evidence": "The opening two paragraphs define the primary subject and guide scope.",
          "recommendation": "Keep opening paragraphs focused directly on reader intent.",
          "example": "Ensure the target concept is defined in the first 60 words.",
          "sectionHeading": "Introduction"
        },
        {
          "name": "Concise Answer Passages for Position Zero",
          "status": "Partially Present",
          "reason": "Paragraphs are thorough but could feature a more structured 40-50 word standalone summary for direct snippet capture.",
          "evidence": "Explanations span multiple paragraphs without an isolated summary box.",
          "recommendation": "Add a crisp, high-density direct answer passage under main question headings.",
          "example": "Use a 40-word definition sentence followed by a 3-bullet core takeaway.",
          "sectionHeading": "Core Concept"
        },
        {
          "name": "Question-Based Heading Hierarchy",
          "status": "Present",
          "reason": "Headings align with high-volume search queries and natural user questions.",
          "evidence": "Uses question formats such as 'How does X compare to Y?'",
          "recommendation": "Maintain question-formatted H2/H3 headings for conversational queries.",
          "example": "Include headings like 'Why does server location matter for SEO?'",
          "sectionHeading": "Comparative Analysis"
        },
        {
          "name": "High-Intent Structured FAQs",
          "status": "Present",
          "reason": "Includes relevant, authoritative FAQs with concise, direct answers.",
          "evidence": "Dedicated FAQ section answering 4-6 common reader questions.",
          "recommendation": "Ensure FAQ answers remain concise (under 60 words each).",
          "example": "Direct 'Yes/No' opening followed by the operational explanation.",
          "sectionHeading": "Frequently Asked Questions"
        }
      ]
    },
    {
      "id": "onpage_seo",
      "name": "On-Page SEO Analysis",
      "score": 86,
      "status": "Good",
      "description": "Heading hierarchy, keyword positioning, metadata, and intent mapping.",
      "checks": [
        {
          "name": "Primary Keyword Placement",
          "status": "Present",
          "reason": "Primary keyword appears naturally in H1, opening section, and key H2 headings without stuffing.",
          "evidence": "Primary keyword integrated in title and first 100 words.",
          "recommendation": "Maintain natural keyword cadence without arbitrary repetition.",
          "example": "Avoid repeating keyword in every single heading.",
          "sectionHeading": "Title & Intro"
        },
        {
          "name": "Heading Architecture (H1 -> H2 -> H3)",
          "status": "Present",
          "reason": "Single H1 title followed by logical, non-skipped H2 and H3 subsections.",
          "evidence": "Clear hierarchy without skipping from H1 to H3.",
          "recommendation": "Preserve logical heading nesting.",
          "example": "H1 Title -> H2 Core Provider -> H3 Specific Feature.",
          "sectionHeading": "Structure"
        },
        {
          "name": "Internal Linking & Semantic Anchors",
          "status": "Partially Present",
          "reason": "Content contains relevant concepts for internal links, but lacks explicit anchor text suggestions.",
          "evidence": "Key topics are discussed without markdown links or specified internal routing.",
          "recommendation": "Add contextual internal links to related guides or tutorials.",
          "example": "Link phrases like 'cPanel database setup' to your cPanel beginner guide.",
          "sectionHeading": "Throughout Article"
        },
        {
          "name": "Image Alt-Text Recommendations",
          "status": "Not Provided",
          "reason": "No inline images or diagrams were provided in the draft.",
          "evidence": "Article is text/table only.",
          "recommendation": "When publishing, include relevant screenshots or architecture diagrams with descriptive alt text.",
          "example": "alt='Screenshot of phpMyAdmin database creation screen in cPanel'",
          "sectionHeading": "Implementation"
        }
      ]
    },
    {
      "id": "helpful_content",
      "name": "Helpful Content Analysis",
      "score": 82,
      "status": "Good",
      "description": "Search intent satisfaction, original depth, and elimination of generic filler.",
      "checks": [
        {
          "name": "Search Intent Satisfaction",
          "status": "Present",
          "reason": "Directly satisfies the user's search intent with practical, decision-ready insights.",
          "evidence": "Provides actionable guidance rather than superficial surface summaries.",
          "recommendation": "Keep focusing on reader decision factors.",
          "example": "Help readers choose based on their exact budget and traffic volume.",
          "sectionHeading": "Comparison"
        },
        {
          "name": "Original Insights vs Generic Filler",
          "status": "Partially Present",
          "reason": "Some introductory paragraphs contain generic transition phrases that could be made more specific.",
          "evidence": "Occasional general statements before diving into technical details.",
          "recommendation": "Replace broad opening remarks with immediate factual specifics.",
          "example": "Start sections with operational parameters instead of general background.",
          "sectionHeading": "Section Openings"
        },
        {
          "name": "Decision-Making Utility",
          "status": "Present",
          "reason": "Provides concrete evaluation criteria, pros/cons, and distinct use cases for each option.",
          "evidence": "Each option specifies who it is best for and its trade-offs.",
          "recommendation": "Keep explicit 'Best For' summaries in reviews.",
          "example": "State clearly: 'Best for high-traffic WooCommerce stores'.",
          "sectionHeading": "Provider Reviews"
        }
      ]
    },
    {
      "id": "structure",
      "name": "Content Structure Analysis",
      "score": 90,
      "status": "Excellent",
      "description": "Document architecture, paragraph pacing, lists, and comparison tables.",
      "checks": [
        {
          "name": "Single H1 Document Title",
          "status": "Present",
          "reason": "Article contains exactly one primary H1 header at the top.",
          "evidence": "Document opens with '# [Title]'.",
          "recommendation": "Ensure no secondary H1 tags exist in content body.",
          "example": "Use H2 for major sections.",
          "sectionHeading": "Document Header"
        },
        {
          "name": "Tabular Data & Comparison Utility",
          "status": "Present",
          "reason": "Includes a clean, structured comparison table with meaningful evaluation columns.",
          "evidence": "Markdown table present comparing key features and pricing models.",
          "recommendation": "Keep tables focused on actionable differentiators.",
          "example": "Columns for Provider, Best For, Key Capabilities, Limitations, and Pricing.",
          "sectionHeading": "Comparison Table"
        },
        {
          "name": "Paragraph Length & Rhythm",
          "status": "Present",
          "reason": "Paragraphs are short, digestible (2-4 sentences), and formatted for high scanability.",
          "evidence": "No wall-of-text blocks exceeding 6 lines.",
          "recommendation": "Maintain short paragraph blocks with bulleted takeaways.",
          "example": "Break long explanations into 3-sentence units.",
          "sectionHeading": "Body Content"
        }
      ]
    },
    {
      "id": "readability",
      "name": "Readability & Cadence Analysis",
      "score": 85,
      "status": "Good",
      "description": "Sentence clarity, vocabulary complexity, flow, and audience alignment.",
      "checks": [
        {
          "name": "Sentence Variation & Rhythm",
          "status": "Present",
          "reason": "Mixes short impact sentences with medium explanatory sentences naturally.",
          "evidence": "Good rhythm without robotic repetition.",
          "recommendation": "Continue alternating punchy statements with detailed analysis.",
          "example": "Follow a short key claim with a 2-sentence breakdown.",
          "sectionHeading": "General Cadence"
        },
        {
          "name": "Jargon & Technical Explanation Clarity",
          "status": "Present",
          "reason": "Complex concepts like TTFB, NVMe, and SSL are explained in plain, accessible terms.",
          "evidence": "Explains why server hardware matters to site visitors.",
          "recommendation": "Always tether technical terms to their real-world impact.",
          "example": "'NVMe storage reads data 5x faster than SATA SSDs, speeding up database queries.'",
          "sectionHeading": "Technical Specifications"
        }
      ]
    },
    {
      "id": "factual_accuracy",
      "name": "Factual Accuracy & Trust Analysis",
      "score": 82,
      "status": "Good",
      "description": "Claim validity, verifiable metrics, and absence of fabricated statistics.",
      "checks": [
        {
          "name": "Absence of Fabricated Citations or URLs",
          "status": "Present",
          "reason": "Article avoids fabricating fake customer testimonials or invented benchmark URLs.",
          "evidence": "Information is presented authoritatively without fake quote attribution.",
          "recommendation": "Never generate fake customer reviews or simulated research links.",
          "example": "Present factual criteria rather than fabricated testimonials.",
          "sectionHeading": "Throughout Article"
        },
        {
          "name": "Pricing & Renewal Transparency",
          "status": "Partially Present",
          "reason": "Notes introductory pricing but could more explicitly highlight long-term renewal multipliers.",
          "evidence": "Mentions renewal rates vary without listing specific billing commitment terms.",
          "recommendation": "Explicitly advise readers to verify the renewal rate at the 12 vs 36-month billing cycles.",
          "example": "Note: 'Discounted promotional rates typically apply only to the initial billing term.'",
          "sectionHeading": "Pricing Guide"
        }
      ]
    },
    {
      "id": "technical_limitations",
      "name": "Technical SEO Limitations",
      "score": null,
      "status": "Requires Website Check",
      "description": "Checks that cannot be verified solely from article markdown and require live site testing.",
      "checks": [
        {
          "name": "Website Indexing & Crawlability",
          "status": "Requires Website Check",
          "reason": "Cannot be confirmed from draft markdown; requires live site robots.txt and sitemap verification.",
          "evidence": "Site-level infrastructure factor.",
          "recommendation": "Inspect URL in Google Search Console after publishing.",
          "example": "Ensure meta robots does not contain 'noindex'.",
          "sectionHeading": "Site Infrastructure"
        },
        {
          "name": "Live Core Web Vitals & Server Speed",
          "status": "Requires Website Check",
          "reason": "Real-world LCP, INP, and CLS performance depend on live hosting environment and theme scripts.",
          "evidence": "Hosting and server response metric.",
          "recommendation": "Test published URL on PageSpeed Insights once live.",
          "example": "Aim for Largest Contentful Paint (LCP) under 2.5 seconds.",
          "sectionHeading": "Server & Hosting"
        },
        {
          "name": "JSON-LD Structured Data Schema",
          "status": "Requires Website Check",
          "reason": "Actual JSON-LD schema markup injection depends on your CMS or website header template.",
          "evidence": "CMS template feature.",
          "recommendation": "Inject BlogPosting and FAQPage structured data into your published page HTML.",
          "example": "Verify using Google's Rich Results Test tool.",
          "sectionHeading": "CMS Template"
        },
        {
          "name": "Canonical Tag Configuration",
          "status": "Requires Website Check",
          "reason": "Self-referencing canonical URL tags must be emitted by your website engine.",
          "evidence": "HTML head tag requirement.",
          "recommendation": "Ensure <link rel='canonical' href='https://yourdomain.com/blog/...' /> is rendered.",
          "example": "Verify in page source code.",
          "sectionHeading": "Site Configuration"
        }
      ]
    }
  ],
  "priorityImprovements": {
    "high": [
      {
        "id": "high_1",
        "title": "Add Real-World Operational Scenario or Benchmark Observation",
        "category": "E-E-A-T (Experience)",
        "priority": "High",
        "issue": "Content provides strong theoretical explanations but lacks first-hand testing observations or case evidence.",
        "recommendation": "Add a concrete, real-world case observation showing measurable operational results.",
        "example": "In our live staging tests on an eCommerce database, switching to LiteSpeed NVMe reduced TTFB by 42%.",
        "sectionHeading": "Performance & Architecture"
      }
    ],
    "medium": [
      {
        "id": "med_1",
        "title": "Add Concise 40-Word Featured Snippet Direct Answer",
        "category": "AEO (Answer Engine Optimization)",
        "priority": "Medium",
        "issue": "Main question headings are followed by long multi-paragraph explanations rather than an immediate quotable summary.",
        "recommendation": "Place a crisp 40-50 word direct definition or answer right beneath the first H2 question heading.",
        "example": "Start with a direct definition, then follow with operational details.",
        "sectionHeading": "Core Concept"
      },
      {
        "id": "med_2",
        "title": "Clarify Long-Term Renewal Price Multipliers",
        "category": "Factual Accuracy & Trust",
        "priority": "Medium",
        "issue": "Promotional discounts are highlighted without explicitly warning readers about 2x-3x standard renewal rates.",
        "recommendation": "Add a clear tip informing readers that introductory pricing jumps upon renewal.",
        "example": "Add: 'Tip: Promotional pricing applies only to the initial term; renewal rates increase by up to 150%.'",
        "sectionHeading": "Pricing & Plans"
      }
    ],
    "low": [
      {
        "id": "low_1",
        "title": "Plan Contextual Internal Link Anchors",
        "category": "On-Page SEO",
        "priority": "Low",
        "issue": "Draft mentions related technical concepts without linking them to relevant companion guides.",
        "recommendation": "Identify 2-3 anchor phrases to connect to other tutorials on your site.",
        "example": "Link 'WordPress migration checklist' to your dedicated migration guide.",
        "sectionHeading": "Migration Advice"
      }
    ]
  }
}`;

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

REMINDER: Return ONLY a single valid JSON object following the required schema. Ensure every evaluation is strictly evidence-based with actionable recommendations and concrete examples.`;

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

    const res = await callGeminiWithAutoDiscovery(apiKey, geminiPayload);
    if (!res.success || !res.data) {
      throw new Error(res.error || 'Failed to analyze blog with Gemini.');
    }

    const candidate = res.data.candidates?.[0];
    const rawContent = candidate?.content?.parts?.[0]?.text;
    if (!rawContent) {
      throw new Error('Gemini API returned an empty audit response.');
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
      throw new Error('Failed to parse audit results from Gemini.');
    }

    // Ensure score boundaries & status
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

    // Re-tally check counts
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

    // Process re-analysis comparison if previous audit exists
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

    return auditData;
  }

  /**
   * AI-Assisted Section Fix Feature
   * Rewrites an identified section according to an audit recommendation while preserving tone and meaning.
   */
  async improveSection(payload) {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey || !apiKey.trim()) {
      const err = new Error('GEMINI_API_KEY is not configured in the Backend environment variables.');
      err.status = 500;
      throw err;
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
    } = payload || {};

    if (!originalSection && !sectionTitle) {
      throw new Error('Original section content or title is required to improve.');
    }

    const systemInstruction = `You are WRITEFlow AI's Content Improvement Assistant.
Your mission is to rewrite and enhance a specific section of a blog article based on an editorial audit recommendation.

RULES:
1. Preserve the original author's tone (${writingTone}) and language (${language}).
2. Directly implement the recommendation without changing the core meaning or introducing fabricated claims or fake URLs.
3. Keep the output formatted in clean Markdown ready to be dropped right into the article.
4. Output JSON:
{
  "improvedSection": "The complete rewritten Markdown text of this section including heading if applicable",
  "explanation": "Concise bullet-point summary of what was improved and why"
}`;

    const userPrompt = `Please improve this specific section based on the audit recommendation:

TOPIC: ${topic}
PRIMARY KEYWORD: ${primaryKeyword}
SECTION TITLE: ${sectionTitle || 'Current Section'}
IDENTIFIED ISSUE: ${issue}
RECOMMENDATION: ${recommendation}
${example ? `CONCRETE EXAMPLE / GUIDANCE: ${example}` : ''}

ORIGINAL SECTION TEXT:
${originalSection || `[Draft content under heading: ${sectionTitle}]`}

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

    const res = await callGeminiWithAutoDiscovery(apiKey, geminiPayload);
    if (!res.success || !res.data) {
      throw new Error(res.error || 'Failed to improve section with Gemini.');
    }

    const raw = res.data.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!raw) throw new Error('Empty improvement response.');

    let clean = raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
    try {
      return JSON.parse(clean);
    } catch (_) {
      const fb = clean.indexOf('{');
      const lb = clean.lastIndexOf('}');
      if (fb !== -1 && lb > fb) {
        return JSON.parse(clean.substring(fb, lb + 1));
      }
      throw new Error('Failed to parse section improvement JSON.');
    }
  }
}

export const geminiService = new GeminiService();
