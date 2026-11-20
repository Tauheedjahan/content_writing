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
import { safeParseGeminiAuditJson } from '../utils/auditParser.js';

export { sanitizeBlogMarkdown, extractBriefConstraints, validateBlogOutput, safeParseGeminiAuditJson };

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

/**
 * Resilient JSON parser for Section Improvement responses.
 * Handles:
 * - Clean JSON
 * - Code-fence wrapped JSON
 * - JSON with unescaped literal newlines in strings
 * - JSON with unescaped quotes in strings
 * - Truncated JSON
 * - Direct Markdown fallback (when model outputs improved markdown directly without JSON envelope)
 */
export function parseImproveSectionResponse(rawText, fallbackSectionTitle = '') {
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

3. MANDATORY FINAL ARTICLE STRUCTURE & FAQ PLACEMENT:
   Every generated article must strictly follow this exact structural sequence:
   1. Introduction (starts immediately after the H1 title '# [Article Title]')
   2. Main blog content sections with relevant H2 and H3 headings
   3. Relevant tables, real-world examples, and structured bullet lists wherever useful
   4. Conclusion (## Conclusion)
   5. Frequently Asked Questions (## Frequently Asked Questions)
   CRITICAL FAQ REQUIREMENTS:
   - The FAQ section must ALWAYS appear AFTER the conclusion, never before it.
   - Generate a maximum of 10 FAQs (choose between 3, 5, 7, up to 10 depending on topic relevance).
   - Generate only questions genuinely relevant to the actual blog topic.
   - Do not generate unnecessary or repetitive questions just to reach 10.
   - Answers must be informative, concise (under 60 words each), and accurate.
   - FAQs should address questions readers are likely to ask; avoid repeating answers already covered in the body.

4. SMART LIST ARCHITECTURE & CONTENT SCANABILITY (NATURAL BULLET POINTS & NUMBERED LISTS):
   - Articles MUST naturally incorporate structured bullet points and numbered lists to maximize scanability and avoid wall-of-text fatigue:
     * Bullet Points: Add bulleted lists to relevant sections covering key features, practical benefits, pros & cons, advantages & disadvantages, core considerations, and decision criteria.
     * Numbered Lists: Use numbered step-by-step lists for any tutorial walkthroughs, setup processes, implementation workflows, instructions, or sequential guides.
     * Pointer Density: Present dense technical specifications, capabilities, and takeaways in concise, scannable pointers.
     * Natural Balance: Maintain an engaging balance between analytical paragraphs (providing depth and context), bullet points (for rapid scanning), numbered steps (for sequential processes), and comparison tables (for multi-provider or feature comparisons).
     * Do NOT force lists into sections where a clean narrative paragraph is more natural; avoid repetitive or decorative lists.
     * Clean Markdown: Ensure all bullet points use '- ' and numbered lists use '1. ', '2. ' with proper line breaks so they render flawlessly in Markdown.
   - The AI must autonomously evaluate the topic and search intent to determine whether tables are genuinely beneficial:
     - If comparing products, services, platforms, tools, or pricing models: generate clear, substantive comparison table(s) with actionable columns (e.g., Provider/Tool, Best For, Key Capabilities, Strengths, Limitations, Pricing Model).
     - If explaining a tutorial, educational concept, or narrative where tabular data adds no true reader value: generate 0 tables rather than forcing decorative or trivial tables.
     - If multiple distinct sub-comparisons (e.g. Feature Comparison AND Pricing Breakdown) serve reader clarity: generate multiple tables.

5. TECHNICAL ACCURACY & ZERO FABRICATION:
   - NEVER INVENT SIMULATED PERFORMANCE TESTING RESULTS OR STATISTICS:
     * Never write fictional first-person test claims such as "We tested 10,000 requests", "We benchmarked TTFB at 240ms", "Our testing revealed a 99.98% uptime", or "Performance improved by 65%".
     * Never invent simulated case studies, customer experiences, certifications, or business claims.
     * If real verified empirical benchmarks are unavailable: DO NOT present simulated claims as verified fact. Instead, explain general architectural behavior and hardware specifications objectively (e.g. "LiteSpeed web server utilizes event-driven architecture to handle concurrent traffic with lower CPU overhead compared to standard Apache").
     * State clearly when testing was not conducted and explain general architectural behavior instead.
   - Explain server and software technologies clearly (e.g. LiteSpeed vs standard Apache/Nginx, SSD vs NVMe storage, SSL, CDN integration, and Indian data center infrastructure in Mumbai/Bangalore).
   - Accurately explain performance and SEO: Local Indian servers reduce latency and Time to First Byte (TTFB) for domestic visitors, improving Core Web Vitals (LCP/INP) and user experience. Never claim server location in India magically guarantees higher Google rankings on its own.
   - Pricing Transparency: Discuss introductory discounts vs higher renewal costs accurately. If renewal terms or prices vary by billing cycle, state this clearly rather than inventing arbitrary numbers.
   - Include practical migration steps and scalability advice.

6. ZERO AUTHOR SECTIONS OR PROFILES:
   - Do NOT generate an author section, author bio, author name, background, qualifications, credentials, or byline (e.g., 'About the Author', 'Written by [Name]').
   - Users manage their own author profiles on their CMS platform.

7. STRICT OUTPUT RULES:
   - Output ONLY the single valid JSON object.
   - In 'content_markdown', include ONLY the finished article ready for publication.
   - NEVER generate an author section, author bio, or byline.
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
  "content_markdown": "# Title Here\\n\\n[Complete polished blog in Markdown starting directly with # H1, intro, provider reviews, smart comparison tables where appropriate, conclusion (## Conclusion), and FAQs (## Frequently Asked Questions) strictly after conclusion. ZERO internal thinking or drafting notes.]",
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

REMINDER: Return ONLY valid JSON. In 'content_markdown', output ONLY the final publish-ready article text. Start directly with '# [Title]'. Ensure FAQs appear strictly AFTER the conclusion (## Conclusion). No mental outlines, no self-corrections, no drafting notes.`;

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
    const sanitizedMarkdown = sanitizeBlogMarkdown(parsed.content_markdown || '', finalTitle, parsed.faqs);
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
3. ZERO AUTHOR BIAS / EXCLUDE AUTHOR PROFILES COMPLETELY:
   - Completely exclude author bio, author name, credentials, qualifications, and author sections from this audit. Users manage author details externally on their publishing CMS.
   - NEVER mark missing author information as Missing, error, warning, or recommendation.
   - NEVER penalize or reduce the SEO or E-E-A-T score for missing author information.
   - Evaluate E-E-A-T strictly through the article's own internal technical rigor, objective architectural explanations, accurate domain terminology, concrete examples, and transparent disclosure of trade-offs and renewal terms.
4. CONTENT FORMATTING & SCANABILITY (BULLET POINTS & NUMBERED LISTS):
   - Evaluate whether the article makes appropriate, natural use of bullet points (for features, advantages, key considerations) and numbered lists (for step-by-step processes and tutorials).
   - Verify proper balance between analytical paragraphs and scannable lists. Do NOT penalize articles if the subject does not naturally warrant extensive lists.
5. Do NOT fabricate statistics, facts, or URLs.
6. If factual claims or statistics in the article lack sources or cannot be confirmed without live web research, label them as "Needs Verification".
7. In On-Page SEO, if an element was not supplied (e.g. image alt-text, meta tags), mark it as "Not Provided" instead of "Missing".
8. Technical SEO Limitations: Website indexing, page loading speed, Core Web Vitals, backlink profile, actual CMS schema, crawlability, and canonical tags MUST be strictly categorized under Technical SEO Limitations and marked as "Requires Website Check" (score: null).
9. Scoring:
   - Assign category scores (0-100) and an overall score (0-100).
   - 90–100: "Excellent", 75–89: "Good", 60–74: "Needs Improvement", Below 60: "Requires Major Improvements".
   - Clear Disclaimer: "This score is WriteFlow AI's editorial assessment, NOT an official Google score, Google ranking factor measurement or guarantee of ranking."
10. Recommendations:
    - For every Missing or Partially Present item, provide:
      a) reason: What is missing and why it matters
      b) evidence: What was observed in the text
      c) recommendation: Exactly what the blogger should add
      d) example: A concrete, realistic example illustrating the fix
      e) sectionHeading: The relevant section where the fix belongs (if applicable)
11. Prioritize recommendations into High, Medium, and Low priority.
12. If a previous audit is provided, calculate the score progression and list which issues were resolved vs remaining.

OUTPUT FORMAT:
Respond with ONLY a single valid JSON object adhering strictly to this schema:
{
  "overallScore": 84,
  "status": "Good",
  "editorialDisclaimer": "This score is WriteFlow AI's editorial assessment, NOT an official Google score, Google ranking factor measurement or guarantee of ranking.",
  "summary": "Summary of strengths, key quality gaps, and immediate actionable steps.",
  "counts": { "passedChecks": 18, "partiallyPassedChecks": 4, "missingChecks": 3, "totalChecks": 25 },
  "comparison": { "isReanalysis": false, "previousScore": null, "scoreDiff": 0, "resolvedIssues": [], "remainingIssues": [] },
  "categories": [
    {
      "id": "eeat",
      "name": "E-E-A-T Analysis",
      "score": 78,
      "status": "Good",
      "description": "Evaluation of Experience, Expertise, Authoritativeness, and Trustworthiness.",
      "subdimensions": { "experience": "...", "expertise": "...", "authoritativeness": "...", "trustworthiness": "..." },
      "checks": [
        {
          "name": "Check Name",
          "dimension": "Experience|Expertise|Authoritativeness|Trustworthiness",
          "status": "Present|Partially Present|Missing|Needs Verification",
          "reason": "Detailed explanation of finding.",
          "evidence": "Concrete quote or text pattern found in the article.",
          "recommendation": "Clear, actionable editorial improvement instructions.",
          "example": "Concrete example illustrating the recommended fix.",
          "sectionHeading": "Target section heading"
        }
      ]
    },
    { "id": "aeo", "name": "Answer Engine Optimization (AEO)", "score": 88, "status": "Good", "description": "Readiness for AI answer engines, featured snippets, and conversational search.", "checks": [] },
    { "id": "onpage_seo", "name": "On-Page SEO Analysis", "score": 86, "status": "Good", "description": "Heading hierarchy, keyword positioning, metadata, and intent mapping.", "checks": [] },
    { "id": "helpful_content", "name": "Helpful Content Analysis", "score": 82, "status": "Good", "description": "Search intent satisfaction, original depth, and elimination of generic filler.", "checks": [] },
    { "id": "structure", "name": "Content Structure Analysis", "score": 90, "status": "Excellent", "description": "Document architecture, paragraph pacing, lists, and comparison tables.", "checks": [] },
    { "id": "readability", "name": "Readability & Cadence Analysis", "score": 85, "status": "Good", "description": "Sentence clarity, vocabulary complexity, flow, and audience alignment.", "checks": [] },
    { "id": "factual_accuracy", "name": "Factual Accuracy & Trust Analysis", "score": 82, "status": "Good", "description": "Claim validity, verifiable metrics, and absence of fabricated statistics.", "checks": [] },
    { "id": "technical_limitations", "name": "Technical SEO Limitations", "score": null, "status": "Requires Website Check", "description": "Checks that cannot be verified solely from article markdown and require live site testing.", "checks": [] }
  ],
  "priorityImprovements": {
    "high": [
      { "id": "high_1", "title": "...", "category": "...", "priority": "High", "issue": "...", "recommendation": "...", "example": "...", "sectionHeading": "..." }
    ],
    "medium": [
      { "id": "med_1", "title": "...", "category": "...", "priority": "Medium", "issue": "...", "recommendation": "...", "example": "...", "sectionHeading": "..." }
    ],
    "low": [
      { "id": "low_1", "title": "...", "category": "...", "priority": "Low", "issue": "...", "recommendation": "...", "example": "...", "sectionHeading": "..." }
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

    const auditData = safeParseGeminiAuditJson(rawContent, content, previousAudit);
    return auditData;
  }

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

    const res = await callGeminiWithAutoDiscovery(apiKey, geminiPayload);
    if (!res.success || !res.data) {
      throw new Error(res.error || 'Failed to improve section with Gemini.');
    }

    const raw = res.data.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!raw) throw new Error('Empty improvement response.');

    return parseImproveSectionResponse(raw, sectionTitle);
  }
}

export const geminiService = new GeminiService();
