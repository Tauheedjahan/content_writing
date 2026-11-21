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

import { sanitizeBlogMarkdown, ContentDeduplicator } from '../utils/sanitizer.js';
import { extractBriefConstraints, validateBlogOutput } from '../utils/qualityValidator.js';
import { safeParseGeminiAuditJson } from '../utils/auditParser.js';

/**
 * Redacts sensitive API keys, bearer tokens, and internal filesystem paths from error messages and logs.
 */
export function redactSensitiveInfo(text) {
  if (!text || typeof text !== 'string') return '';
  return text
    .replace(/AIza[0-9A-Za-z-_]{35}/g, '[REDACTED_API_KEY]')
    .replace(/key=([a-zA-Z0-9_\-]+)/g, 'key=[REDACTED_API_KEY]')
    .replace(/(?:sk-|Bearer\s+)[a-zA-Z0-9_\-]{20,}/g, '[REDACTED_KEY]')
    .replace(/\b(?:[C-Z]:\\[^\n\r]+|\/(?:Users|home|var|tmp|etc)\/[^\n\r]+)\b/g, '[INTERNAL_PATH]')
    .replace(/\s+at\s+.*:\d+:\d+/g, '');
}

/**
 * Maps raw backend or AI provider errors into structured, user-friendly responses.
 * Guarantees zero leakage of API keys, stack traces, or internal server paths.
 */
export function formatUserFriendlyError(errOrDiagnosis, statusCode = 502) {
  const raw = redactSensitiveInfo(typeof errOrDiagnosis === 'string' ? errOrDiagnosis : errOrDiagnosis?.message || '');
  const rawLower = raw.toLowerCase();

  // 1. Safety Filter Blocked
  if (rawLower.includes('safety') || statusCode === 422) {
    return {
      error: 'Content Safety Blocked',
      code: 'SAFETY_BLOCKED',
      statusCode: 422,
      message: 'The blog generation request was blocked by AI safety guidelines. Please review and adjust any sensitive or restricted terminology in your topic, keywords, or instructions and try again.'
    };
  }

  // 2. Rate Limit or Quota Exceeded
  if (
    statusCode === 429 ||
    rawLower.includes('quota') ||
    rawLower.includes('resource_exhausted') ||
    rawLower.includes('rate limit') ||
    rawLower.includes('too many requests')
  ) {
    return {
      error: 'AI Rate Limit Exceeded',
      code: 'RATE_LIMIT_EXCEEDED',
      statusCode: 429,
      message: 'The Gemini AI service is experiencing high demand or quota limits. Please wait a moment and try again.'
    };
  }

  // 3. API Key Missing or Unauthorized
  if (
    statusCode === 401 ||
    statusCode === 403 ||
    rawLower.includes('api key') ||
    rawLower.includes('unauthorized') ||
    rawLower.includes('forbidden') ||
    rawLower.includes('auth')
  ) {
    return {
      error: 'Authentication Error',
      code: 'AUTHENTICATION_REQUIRED',
      statusCode: statusCode === 403 ? 403 : 401,
      message: 'AI service authorization failed. Please verify that your Gemini API key is valid and configured in the backend environment.'
    };
  }

  // 4. Network Timeout
  if (
    statusCode === 504 ||
    rawLower.includes('timeout') ||
    rawLower.includes('timed out') ||
    rawLower.includes('aborted') ||
    rawLower.includes('aborterror')
  ) {
    return {
      error: 'Generation Timeout',
      code: 'TIMEOUT',
      statusCode: 504,
      message: 'The generation request timed out while generating your comprehensive article. Please try again.'
    };
  }

  // 5. Empty Response / Candidate Failure
  if (
    rawLower.includes('empty response') ||
    rawLower.includes('empty candidate') ||
    rawLower.includes('no usable text') ||
    rawLower.includes('empty parts')
  ) {
    return {
      error: 'Empty Generation Response',
      code: 'EMPTY_RESPONSE',
      statusCode: 502,
      message: 'The AI model returned an empty response candidate. Please refine your blog topic or search intent and try again.'
    };
  }

  // 6. Temporary Provider / Server Error
  if (statusCode >= 500) {
    return {
      error: 'AI Service Unavailable',
      code: 'SERVICE_UNAVAILABLE',
      statusCode,
      message: 'The Google Gemini service is temporarily unavailable. Please retry in a few moments.'
    };
  }

  // 7. General Client Validation Error
  if (statusCode === 400) {
    return {
      error: 'Validation Error',
      code: 'INVALID_REQUEST',
      statusCode: 400,
      message: raw.length > 5 && raw.length < 150 ? raw : 'The blog generation request was invalid. Please check your topic and keywords.'
    };
  }

  return {
    error: 'Generation Error',
    code: 'GENERATION_FAILED',
    statusCode: statusCode || 502,
    message: 'An error occurred while generating the blog article. Please try again.'
  };
}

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
 * Resolves the Google Gemini API key from standard and fallback environment variables.
 */
export function getGeminiApiKey() {
  return (
    process.env.GEMINI_API_KEY ||
    process.env.GOOGLE_API_KEY ||
    process.env.GEMINI_KEY ||
    process.env.GOOGLE_GEMINI_API_KEY ||
    process.env.VITE_GEMINI_API_KEY ||
    ''
  ).trim();
}

/**
 * Safely extracts concatenated text from a Google Gemini response payload.
 * Handles single-part, multi-part, and returns empty string if blocked or empty.
 */
export function extractTextFromGeminiResponse(data) {
  if (!data) return '';
  if (Array.isArray(data.candidates) && data.candidates.length > 0) {
    for (const candidate of data.candidates) {
      if (!candidate) continue;
      if (candidate.content && Array.isArray(candidate.content.parts)) {
        const partsText = candidate.content.parts
          .map((p) => (typeof p === 'string' ? p : p.text || ''))
          .filter(Boolean)
          .join('');
        if (partsText && partsText.trim().length > 0) {
          return partsText;
        }
      }
      if (typeof candidate.text === 'string' && candidate.text.trim().length > 0) {
        return candidate.text;
      }
    }
  }
  if (typeof data.text === 'string' && data.text.trim().length > 0) {
    return data.text;
  }
  return '';
}

/**
 * Analyzes a Gemini response when text extraction yields no usable text.
 * Examines finishReason, promptFeedback, safety ratings, and returns a human-readable diagnosis.
 */
export function inspectGeminiResponseDiagnosis(data) {
  if (!data || typeof data !== 'object') {
    return 'No response object received from Gemini API.';
  }

  // Check prompt-level blocks
  if (data.promptFeedback) {
    const blockReason = data.promptFeedback.blockReason;
    if (blockReason) {
      if (blockReason === 'SAFETY') {
        const rating = data.promptFeedback.safetyRatings?.find((r) => r.blocked || r.probability === 'HIGH' || r.probability === 'MEDIUM');
        const category = rating?.category ? ` (${rating.category})` : '';
        return `Gemini blocked the prompt due to safety policy${category}.`;
      }
      return `Gemini prompt was blocked (Reason: ${blockReason}).`;
    }
  }

  // Check candidate-level status
  if (!data.candidates || !Array.isArray(data.candidates) || data.candidates.length === 0) {
    return 'Gemini API returned an empty response with no candidate objects.';
  }

  const candidate = data.candidates[0];
  const finishReason = candidate?.finishReason;

  if (finishReason) {
    if (finishReason === 'SAFETY') {
      const rating = candidate.safetyRatings?.find((r) => r.blocked || r.probability === 'HIGH' || r.probability === 'MEDIUM');
      const category = rating?.category ? ` (${rating.category})` : '';
      return `Generation stopped by Gemini safety filter${category}. Try rephrasing any sensitive technical keywords.`;
    }
    if (finishReason === 'RECITATION') {
      return 'Generation stopped by Gemini recitation filter (copyright/verbatim match).';
    }
    if (finishReason === 'MAX_TOKENS') {
      return 'Generation exceeded the maximum output token limit before completing.';
    }
    if (finishReason === 'BLOCKLIST' || finishReason === 'PROHIBITED_CONTENT') {
      return `Generation stopped due to Gemini content policy (${finishReason}).`;
    }
    if (finishReason !== 'STOP') {
      return `Generation stopped prematurely by Gemini (finishReason: ${finishReason}).`;
    }
  }

  if (!candidate.content) {
    return 'Candidate object is missing content structure.';
  }

  if (!candidate.content.parts || candidate.content.parts.length === 0) {
    return 'Candidate content contains an empty parts array.';
  }

  return 'Candidate parts did not contain any text.';
}

/**
 * Resilient JSON parser for generated blog content.
 * Handles clean JSON, markdown code-fences, substring braces, and direct markdown fallback.
 */
export function safeParseBlogJson(rawText) {
  if (!rawText || typeof rawText !== 'string') return null;
  let clean = rawText.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();

  // 1. Direct JSON parse
  try {
    const parsed = JSON.parse(clean);
    if (parsed && typeof parsed === 'object') return parsed;
  } catch (_) {}

  // 2. Extract JSON between first '{' and last '}'
  const firstBrace = clean.indexOf('{');
  const lastBrace = clean.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    const candidate = clean.substring(firstBrace, lastBrace + 1);
    try {
      const parsed = JSON.parse(candidate);
      if (parsed && typeof parsed === 'object') return parsed;
    } catch (_) {}
  }

  // 3. Truncated JSON recovery (for MAX_TOKENS responses cut off mid-stream)
  if (clean.includes('"content_markdown"') || clean.includes('"title"')) {
    try {
      let repaired = clean;
      const quoteCount = (repaired.match(/(?<!\\)"/g) || []).length;
      if (quoteCount % 2 !== 0) {
        repaired += '"';
      }
      const openBraces = (repaired.match(/\{/g) || []).length;
      const closeBraces = (repaired.match(/\}/g) || []).length;
      for (let i = 0; i < openBraces - closeBraces; i++) {
        repaired += '}';
      }
      const parsed = JSON.parse(repaired);
      if (parsed && typeof parsed === 'object' && parsed.content_markdown) return parsed;
    } catch (_) {}

    // Regex extraction fallback for truncated content_markdown
    const contentMatch = clean.match(/"content_markdown"\s*:\s*"([\s\S]*?)(?:",\s*"|"$|\n\s*"|$)/);
    const titleMatch = clean.match(/"title"\s*:\s*"([^"\n]+)"/);
    if (contentMatch && contentMatch[1]) {
      const unescaped = contentMatch[1]
        .replace(/\\n/g, '\n')
        .replace(/\\r/g, '\r')
        .replace(/\\t/g, '\t')
        .replace(/\\"/g, '"')
        .replace(/\\\\/g, '\\');
      return {
        title: titleMatch ? titleMatch[1].trim() : 'Generated Article',
        content_markdown: unescaped,
        faqs: []
      };
    }
  }

  // 4. Fallback: if markdown returned directly
  if (clean.startsWith('#') || clean.includes('## ')) {
    const titleMatch = clean.match(/^#\s+(.+)$/m);
    return {
      title: titleMatch ? titleMatch[1].trim() : 'Generated Article',
      content_markdown: clean,
      faqs: []
    };
  }

  return null;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function fetchWithTimeout(url, options = {}, timeoutMs = 45000) {
  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(new Error(`Request timed out after ${timeoutMs}ms`)), timeoutMs);
  const signal = options.signal || controller.signal;

  return fetch(url, { ...options, signal })
    .finally(() => clearTimeout(id));
}

function isRetryableStatusCode(status) {
  return status === 429 || status === 500 || status === 502 || status === 503 || status === 504;
}

function isRetryableError(err) {
  if (!err) return false;
  const name = err.name || '';
  const msg = (err.message || '').toLowerCase();
  return (
    name === 'AbortError' ||
    msg.includes('timeout') ||
    msg.includes('timed out') ||
    msg.includes('econnreset') ||
    msg.includes('etimedout') ||
    msg.includes('fetch failed')
  );
}

/**
 * Dynamically queries Google's ModelService.ListModels across v1 & v1beta
 * Supports native system_instruction with automatic fallback.
 * Validates candidates for non-empty text, handles permissive safety defaults,
 * executes limited exponential backoff only for retryable errors,
 * and automatically cascades across models if an empty candidate is returned.
 */
// In-memory cache for verified supported Gemini model
let cachedGeminiModel = null;

async function queryGeminiModelsApi(apiKey) {
  if (cachedGeminiModel) return [cachedGeminiModel];
  try {
    const res = await fetchWithTimeout(
      `https://generativelanguage.googleapis.com/v1beta/models?key=${apiKey.trim()}`,
      { method: 'GET' },
      8000
    );
    if (!res.ok) return [];
    const data = await res.json();
    const available = (data.models || [])
      .filter(m => Array.isArray(m.supportedGenerationMethods) && m.supportedGenerationMethods.includes('generateContent'))
      .map(m => ({ model: m.name.replace(/^models\//, ''), apiVersion: 'v1beta' }));

    const priority = [
      'gemini-3.8-flash',
      'gemini-2.5-flash',
      'gemini-2.0-flash',
      'gemini-2.0-flash-001',
      'gemini-1.5-flash',
      'gemini-1.5-flash-latest',
      'gemini-1.5-pro'
    ];

    available.sort((a, b) => {
      const idxA = priority.indexOf(a.model);
      const idxB = priority.indexOf(b.model);
      if (idxA !== -1 && idxB !== -1) return idxA - idxB;
      if (idxA !== -1) return -1;
      if (idxB !== -1) return 1;
      const isFlashA = a.model.includes('flash') ? 0 : 1;
      const isFlashB = b.model.includes('flash') ? 0 : 1;
      return isFlashA - isFlashB;
    });

    if (available.length > 0) {
      cachedGeminiModel = available[0];
      console.log(`[Gemini Models API] Discovered available model with generateContent: ${cachedGeminiModel.model}`);
    }
    return available;
  } catch (err) {
    console.warn('[Gemini Models API Query Warning]:', redactSensitiveInfo(err.message));
    return [];
  }
}

async function callGeminiWithAutoDiscovery(apiKey, requestPayload) {
  const userSpecifiedModel = process.env.GEMINI_MODEL
    ? process.env.GEMINI_MODEL.trim().replace(/^models\//, '')
    : null;

  // Permissive safety thresholds to prevent false positives on technical terminology
  const defaultSafetySettings = [
    { category: 'HARM_CATEGORY_HARASSMENT', threshold: 'BLOCK_ONLY_HIGH' },
    { category: 'HARM_CATEGORY_HATE_SPEECH', threshold: 'BLOCK_ONLY_HIGH' },
    { category: 'HARM_CATEGORY_SEXUALLY_EXPLICIT', threshold: 'BLOCK_ONLY_HIGH' },
    { category: 'HARM_CATEGORY_DANGEROUS_CONTENT', threshold: 'BLOCK_ONLY_HIGH' }
  ];

  const payloadWithSafety = {
    safetySettings: defaultSafetySettings,
    ...requestPayload
  };
  if (requestPayload.safetySettings) {
    payloadWithSafety.safetySettings = requestPayload.safetySettings;
  }

  // Canonical high-speed modern models that natively support v1beta, system_instruction, and JSON/Markdown modes.
  // Prioritizes v1beta models directly without listModels GET latency (saving 12-24s per request).
  // Canonical modern models that natively support v1beta, system_instruction, and JSON/Markdown modes.
  // Prioritizes gemini-3.8-flash first as preferred, followed by contemporary Gemini 2.x/3.x flash models.
  // Eliminates outdated v1 endpoint calls for flash models to prevent "not found for API version v1" errors.
  const primaryCandidates = [
    ...(userSpecifiedModel ? [{ model: userSpecifiedModel, apiVersion: 'v1beta' }] : []),
    ...(cachedGeminiModel ? [cachedGeminiModel] : []),
    { model: 'gemini-3.8-flash', apiVersion: 'v1beta' },
    { model: 'gemini-2.5-flash', apiVersion: 'v1beta' },
    { model: 'gemini-2.0-flash', apiVersion: 'v1beta' },
    { model: 'gemini-2.0-flash-001', apiVersion: 'v1beta' },
    { model: 'gemini-1.5-flash', apiVersion: 'v1beta' },
    { model: 'gemini-1.5-flash-latest', apiVersion: 'v1beta' },
    { model: 'gemini-1.5-pro', apiVersion: 'v1beta' }
  ];

  const candidateList = [];
  const visited = new Set();
  for (const item of primaryCandidates) {
    const key = `${item.apiVersion}:${item.model}`;
    if (!visited.has(key)) {
      visited.add(key);
      candidateList.push(item);
    }
  }

  let lastError = null;
  let lastStatusCode = 502;
  const timeoutMs = 28000; // 28s per attempt to stay safely within Vercel execution limits

  for (const { model, apiVersion } of candidateList) {
    const endpoint = `https://generativelanguage.googleapis.com/${apiVersion}/models/${model}:generateContent?key=${apiKey.trim()}`;
    const maxRetries = 1; // 1 quick retry for transient errors

    for (let retryCount = 0; retryCount <= maxRetries; retryCount++) {
      try {
        const response = await fetchWithTimeout(
          endpoint,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payloadWithSafety)
          },
          timeoutMs
        );

        if (response.ok) {
          const data = await response.json();
          const extractedText = extractTextFromGeminiResponse(data);

          if (extractedText && extractedText.trim().length > 0) {
            return { success: true, data, rawContent: extractedText, usedModel: model, apiVersion };
          }

          // Response returned HTTP 200 but candidate text is empty
          const diagnosis = inspectGeminiResponseDiagnosis(data);
          console.warn(`[Gemini AutoDiscovery] Model ${model} on ${apiVersion} returned 200 OK without usable text: ${redactSensitiveInfo(diagnosis)}`);

          // If blocked by SAFETY, do NOT retry!
          const isSafety = data?.candidates?.[0]?.finishReason === 'SAFETY' || data?.promptFeedback?.blockReason === 'SAFETY';
          if (isSafety) {
            lastError = `Model ${model} on ${apiVersion}: ${diagnosis}`;
            lastStatusCode = 422;
            return { success: false, error: lastError, statusCode: 422, isSafety: true };
          }

          // If responseMimeType was 'application/json' and produced empty candidate,
          // immediately retry WITHOUT responseMimeType on this endpoint (Markdown mode).
          // For 1500+ word articles, raw Markdown mode bypasses JSON constraint stalls completely.
          if (payloadWithSafety.generationConfig?.responseMimeType) {
            try {
              const noJsonPayload = {
                ...payloadWithSafety,
                generationConfig: {
                  ...payloadWithSafety.generationConfig
                }
              };
              delete noJsonPayload.generationConfig.responseMimeType;

              const retryRes = await fetchWithTimeout(
                endpoint,
                {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify(noJsonPayload)
                },
                timeoutMs
              );

              if (retryRes.ok) {
                const retryData = await retryRes.json();
                const retryText = extractTextFromGeminiResponse(retryData);
                if (retryText && retryText.trim().length > 0) {
                  return { success: true, data: retryData, rawContent: retryText, usedModel: model, apiVersion };
                }
              }
            } catch (_) {}
          }

          lastError = `Model ${model} on ${apiVersion}: ${diagnosis}`;
          lastStatusCode = 502;
          break; // Advance to next model candidate
        }

        const errText = await response.text();

        // Check if model rejected system_instruction or responseMimeType (HTTP 400)
        if (response.status === 400 && (payloadWithSafety.system_instruction || payloadWithSafety.generationConfig?.responseMimeType)) {
          const errLower = (errText || '').toLowerCase();
          if (errLower.includes('system_instruction') || errLower.includes('system instruction') || errLower.includes('responsemimetype')) {
            const fallbackPayload = {
              ...payloadWithSafety,
              generationConfig: {
                ...payloadWithSafety.generationConfig
              }
            };
            delete fallbackPayload.generationConfig.responseMimeType;
            if (payloadWithSafety.system_instruction) {
              const sysText = payloadWithSafety.system_instruction.parts?.[0]?.text || '';
              const userText = payloadWithSafety.contents?.[0]?.parts?.[0]?.text || '';
              fallbackPayload.contents = [
                {
                  role: 'user',
                  parts: [{ text: `${sysText}\n\n---\n\n${userText}` }]
                }
              ];
              delete fallbackPayload.system_instruction;
            }

            const retryRes = await fetchWithTimeout(
              endpoint,
              {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(fallbackPayload)
              },
              timeoutMs
            );
            if (retryRes.ok) {
              const data = await retryRes.json();
              const retryText = extractTextFromGeminiResponse(data);
              if (retryText && retryText.trim().length > 0) {
                return { success: true, data, rawContent: retryText, usedModel: model, apiVersion };
              }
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

        // Non-retryable: API key missing / invalid
        if (response.status === 400 && (lastError.toLowerCase().includes('api key') || lastError.toLowerCase().includes('api_key'))) {
          lastStatusCode = 401;
          return { success: false, error: lastError, statusCode: 401 };
        }
        if (response.status === 403) {
          lastStatusCode = 403;
          return { success: false, error: lastError, statusCode: 403 };
        }

        // Retryable: 429, 500, 502, 503, 504 with limited exponential backoff
        if (isRetryableStatusCode(response.status)) {
          lastStatusCode = response.status;
          if (retryCount < maxRetries) {
            const delay = Math.round(1000 * Math.pow(2, retryCount) + Math.random() * 200);
            console.warn(`[Gemini API Retry] Model ${model} on ${apiVersion} returned HTTP ${response.status}. Retrying in ${delay}ms...`);
            await sleep(delay);
            continue;
          }
        } else {
          lastStatusCode = response.status;
          break; // Non-retryable status, advance to next model
        }
      } catch (err) {
        lastError = err.message || 'Network request failed';
        lastStatusCode = isRetryableError(err) ? 504 : 502;

        if (isRetryableError(err) && retryCount < maxRetries) {
          const delay = Math.round(1000 * Math.pow(2, retryCount) + Math.random() * 200);
          console.warn(`[Gemini API Network Retry] ${err.name || 'Network Error'} on ${model}. Retrying in ${delay}ms...`);
          await sleep(delay);
          continue;
        }
        break; // Advance to next model in candidateList
      }
    }
  }

  // Dynamic fallback: If static candidates failed and Models API wasn't checked, query live supported models
  if (!cachedGeminiModel) {
    console.log('[Gemini AutoDiscovery] Candidate models exhausted. Querying Gemini Models API for verified supported models...');
    const discovered = await queryGeminiModelsApi(apiKey);
    for (const { model, apiVersion } of discovered) {
      if (candidateList.some(c => c.model === model && c.apiVersion === apiVersion)) continue;
      const endpoint = `https://generativelanguage.googleapis.com/${apiVersion}/models/${model}:generateContent?key=${apiKey.trim()}`;
      try {
        const response = await fetchWithTimeout(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payloadWithSafety)
        }, timeoutMs);
        if (response.ok) {
          const data = await response.json();
          const extractedText = extractTextFromGeminiResponse(data);
          if (extractedText && extractedText.trim().length > 0) {
            cachedGeminiModel = { model, apiVersion };
            return { success: true, data, rawContent: extractedText, usedModel: model, apiVersion };
          }
        }
      } catch (_) {}
    }
  }

  return { success: false, error: lastError, statusCode: lastStatusCode };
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
    const apiKey = getGeminiApiKey();
    if (!apiKey) {
      const err = new Error('AI API Key is not configured in backend environment variables.');
      err.status = 503;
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
      const err = new Error(res.error || 'Failed to generate outline from Gemini.');
      err.status = res.statusCode || 502;
      throw err;
    }

    const raw = res.rawContent || extractTextFromGeminiResponse(res.data);
    if (!raw) {
      const diagnosis = inspectGeminiResponseDiagnosis(res.data);
      const err = new Error(diagnosis || 'Empty outline response received from Gemini API.');
      err.status = res.statusCode || 502;
      throw err;
    }

    let clean = raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
    try {
      return JSON.parse(clean);
    } catch (_) {
      const fb = clean.indexOf('{');
      const lb = clean.lastIndexOf('}');
      if (fb !== -1 && lb > fb) {
        return JSON.parse(clean.substring(fb, lb + 1));
      }
      const err = new Error('Failed to parse outline JSON.');
      err.status = 502;
      throw err;
    }
  }

  /**
   * Safe Continuation Pass for MAX_TOKENS responses or articles cut off before Conclusion/FAQs.
   * Prompts Gemini to seamlessly resume and complete the article without duplicating content.
   */
  async executeContinuationPass(apiKey, systemInstruction, topic, primaryKeyword, partialMarkdown, existingFaqs = []) {
    const words = (partialMarkdown || '').trim().split(/\s+/);
    const trailingWordCount = Math.min(words.length, 150);
    const trailingContext = words.slice(-trailingWordCount).join(' ');

    const continuationPrompt = `The previous generation reached output limits or was interrupted before completion.

ORIGINAL BRIEF:
- Topic: ${topic.trim()}
- Primary Keyword: ${primaryKeyword.trim()}

THE ARTICLE WAS CUT OFF AFTER THIS EXACT TEXT:
"...${trailingContext}..."

CONTINUATION INSTRUCTIONS:
1. Continue and complete the article smoothly starting directly from where it was cut off.
2. Complete the in-progress section, then provide:
   - Any remaining major H2/H3 body sections needed for exhaustive coverage
   - Relevant comparison tables, lists, and real-world examples where appropriate
   - Mandatory '## Conclusion'
   - Mandatory '## Frequently Asked Questions' (generate between 3 to 10 relevant FAQs) strictly AFTER the conclusion.
3. Do NOT repeat headings, sentences, or paragraphs already written. Start immediately with the continuation.
4. Output valid JSON:
{
  "continuation_markdown": "Smooth continuation text starting directly after the cut-off point...",
  "faqs": [
    { "question": "Relevant question?", "answer": "Concise authoritative answer." }
  ]
}`;

    const continuationPayload = {
      system_instruction: { parts: [{ text: systemInstruction }] },
      contents: [{ role: 'user', parts: [{ text: continuationPrompt }] }],
      generationConfig: {
        temperature: 0.42,
        topP: 0.92,
        maxOutputTokens: 8192,
        responseMimeType: 'application/json'
      }
    };

    const contRes = await callGeminiWithAutoDiscovery(apiKey, continuationPayload);
    if (!contRes.success || !contRes.data) return null;

    const contRaw = contRes.rawContent || extractTextFromGeminiResponse(contRes.data);
    if (!contRaw) return null;

    let contParsed = null;
    try {
      contParsed = JSON.parse(contRaw);
    } catch (_) {
      contParsed = safeParseBlogJson(contRaw);
    }

    const contText = contParsed?.continuation_markdown || contParsed?.content_markdown || contRaw;
    const newFaqs = Array.isArray(contParsed?.faqs) ? contParsed.faqs : [];

    return {
      continuationText: typeof contText === 'string' ? contText : '',
      faqs: newFaqs
    };
  }

  /**
   * Stage 2: Generates the Full Blog Article with Word Count Expansion & Quality Validation
   */
  async generateBlog(payload) {
    const apiKey = getGeminiApiKey();
    if (!apiKey) {
      const err = new Error('AI API Key is not configured in backend environment variables.');
      err.status = 503;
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
    let lastStatusCode = 502;
    let retryFeedback = null;
    const maxAttempts = 2; // Capped at 2 to stay well within serverless function timeouts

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
          maxOutputTokens: 8192, // Broad compatibility across v1 and v1beta models (~6,000 words headroom)
          responseMimeType: 'application/json'
        }
      };

      const geminiResult = await callGeminiWithAutoDiscovery(apiKey, geminiPayload);

      if (!geminiResult.success || !geminiResult.data) {
        lastError = geminiResult.error || 'Failed to generate content from Google Gemini API.';
        lastStatusCode = geminiResult.statusCode || 502;
        continue;
      }

      const rawContent = geminiResult.rawContent || extractTextFromGeminiResponse(geminiResult.data);

      if (!rawContent || !rawContent.trim()) {
        const diagnosis = inspectGeminiResponseDiagnosis(geminiResult.data);
        lastError = diagnosis || 'Gemini API returned an empty response candidate.';
        lastStatusCode = geminiResult.statusCode || 502;
        continue;
      }

      const parsed = safeParseBlogJson(rawContent);

      if (!parsed) {
        lastError = 'Failed to parse JSON response from Gemini.';
        retryFeedback = 'Response was not valid JSON.';
        lastStatusCode = 502;
        continue;
      }

      // Check whether response was truncated by MAX_TOKENS or missing conclusion/FAQs
      const firstCandidate = geminiResult.data?.candidates?.[0];
      const finishReason = firstCandidate?.finishReason;
      const isMaxTokens = finishReason === 'MAX_TOKENS';
      const hasConclusion = /##\s+(?:conclusion|final thoughts|wrapping up|summary|final verdict)\b/i.test(parsed.content_markdown || '');
      const hasFaqs = (Array.isArray(parsed.faqs) && parsed.faqs.length >= 2) || /##\s+(?:frequently asked questions|faqs)\b/i.test(parsed.content_markdown || '');

      if ((isMaxTokens || !hasConclusion || !hasFaqs) && parsed.content_markdown) {
        console.log(`[Writora AI Continuation] Response truncated (finishReason: ${finishReason || 'EARLY_CUTOFF'}, hasConclusion: ${hasConclusion}, hasFaqs: ${hasFaqs}). Executing safe continuation pass...`);
        try {
          const continuationResult = await this.executeContinuationPass(
            apiKey,
            systemInstruction,
            topic,
            primaryKeyword,
            parsed.content_markdown,
            parsed.faqs
          );

          if (continuationResult && continuationResult.continuationText) {
            const stitched = `${parsed.content_markdown}\n\n${continuationResult.continuationText}`;
            parsed.content_markdown = ContentDeduplicator.deduplicateContent(stitched);

            const combinedFaqs = [...(parsed.faqs || []), ...(continuationResult.faqs || [])];
            const seenQ = new Set();
            const deduplicatedFaqs = [];
            for (const item of combinedFaqs) {
              if (!item || !item.question) continue;
              const qKey = item.question.toLowerCase().replace(/[^a-z0-9]/g, ' ').trim();
              if (!seenQ.has(qKey)) {
                seenQ.add(qKey);
                deduplicatedFaqs.push(item);
                if (deduplicatedFaqs.length >= 10) break;
              }
            }
            parsed.faqs = deduplicatedFaqs;

            if (!parsed.meta_title) parsed.meta_title = `${parsed.title || topic.trim()} | Complete Guide`;
            if (!parsed.meta_description) {
              const plain = parsed.content_markdown.replace(/[#*`|\[\]]/g, ' ').replace(/\s+/g, ' ').trim();
              parsed.meta_description = plain.substring(0, 155).trim();
            }
            if (!parsed.slug) {
              parsed.slug = (parsed.title || topic.trim()).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
            }
          }
        } catch (contErr) {
          console.warn('[Writora AI Continuation] Continuation pass skipped due to error:', contErr.message);
        }
      }

      // Run strict editorial output validation
      const validation = validateBlogOutput(parsed, briefConstraints);

      if (!validation.isValid) {
        console.warn(`[Writora AI Validation Attempt ${attempt}/${maxAttempts}] Rejected: ${validation.reason}`);
        retryFeedback = validation.reason;
        lastError = validation.reason;
        lastStatusCode = 422;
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
              maxOutputTokens: 8192,
              responseMimeType: 'application/json'
            }
          };

          const expRes = await callGeminiWithAutoDiscovery(apiKey, expansionPayload);
          if (expRes.success && expRes.data) {
            const expRaw = expRes.rawContent || extractTextFromGeminiResponse(expRes.data);
            if (expRaw) {
              const expParsed = safeParseBlogJson(expRaw);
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
      err.status = lastStatusCode || 502;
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
    const apiKey = getGeminiApiKey();
    if (!apiKey) {
      const err = new Error('AI API Key is not configured in backend environment variables.');
      err.status = 503;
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
3. REMOVE PUBLISHING-STAGE ERRORS (DO NOT PENALIZE):
   - Do NOT flag missing image alt-text, missing images, blog URL, URL slug, or publishing metadata as SEO errors during this markdown content audit.
   - Images and alt-text will be manually added by users after blog generation.
   - Blog URL and URL slug will be configured manually during publishing.
   - Do NOT reduce the SEO score for these missing publishing elements.
   - Do NOT show them under Missing or High Priority recommendations.
   - Provide optional publishing suggestions separately under the "publishing_stage" category with status "Requires Website Check" (score: null).
4. INTERNAL AND EXTERNAL LINKS:
   - Missing internal links must NOT automatically reduce the content quality score.
   - Internal link opportunities can remain optional suggestions under the "publishing_stage" category.
   - External references should be recommended where factual claims, technical specifications, or statistics need supporting evidence.
   - NEVER penalize a blog simply because publishing URLs or internal site links have not yet been configured.
5. IMPROVE E-E-A-T EVALUATION:
   - Do NOT award Experience points simply because the article contains technical terminology, professional vocabulary, or architectural explanations.
   - Rigorously evaluate:
     * Experience: First-hand testing, practical examples, real-world observations, configuration logs, benchmark measurements, or hands-on implementation steps.
     * Expertise: Technical precision, depth, and architectural accuracy.
     * Authoritativeness: Credible sources, industry documentation citations, and recognized expertise.
     * Trustworthiness: Transparent limitations, verified claims, and honest disclosure of pricing/renewal terms.
   - When evidence of first-hand testing or practical execution is absent or theoretical, mark the Experience checkpoint as "Partially Present" or "Cannot Verify" (NOT "Present").
6. IMPROVE FACTUAL ACCURACY & VERIFICATION:
   - Identify claims involving pricing, performance benchmarks, server locations, statistics, product features, and technical specifications.
   - Distinguish between:
     * Verified claims ("Present"): Claims with transparent parameters, stated trade-offs, or standard verifiable industry specifications.
     * Claims requiring verification ("Cannot Verify"): Specific server locations/regions, live hardware tier allocations, or unlinked empirical statistics that require external provider dashboard verification.
     * Unsupported or potentially inaccurate claims ("Missing"): Fabricated personal test claims, contradictory numbers, or ungrounded superlative statements.
   - NEVER invent verification evidence or simulate personal lab benchmarks that do not exist.
7. ZERO AUTHOR BIAS / EXCLUDE AUTHOR PROFILES COMPLETELY:
   - Completely exclude author bio, author name, credentials, qualifications, and author sections from this audit. Users manage author details externally on their publishing CMS.
   - NEVER mark missing author information as Missing, error, warning, or recommendation.
   - NEVER penalize or reduce the SEO or E-E-A-T score for missing author information.
8. CONTENT FORMATTING & SCANABILITY (BULLET POINTS & NUMBERED LISTS):
   - Evaluate whether the article makes appropriate, natural use of bullet points (for features, advantages, key considerations) and numbered lists (for step-by-step processes and tutorials).
   - Verify proper balance between analytical paragraphs, scannable lists, and comparison tables.
9. KEEP AUDIT CATEGORIES SEPARATE:
   The audit MUST be separated into the following 7 scored content categories and 1 non-penalizing publishing category:
   1. "content_quality": Content Quality Analysis (original depth, actionable utility, thoroughness, no generic filler)
   2. "eeat": E-E-A-T Analysis (Experience, Expertise, Authoritativeness, Trustworthiness)
   3. "aeo": AEO / Featured Snippet Readiness (direct answer boxes, question headings, FAQ readiness)
   4. "onpage_seo": On-Page SEO Analysis (heading hierarchy, keyword placement, metadata alignment; NO publishing errors)
   5. "search_intent": Search Intent Fulfillment (direct fulfillment, trade-off clarity, actionable next steps)
   6. "factual_accuracy": Factual Accuracy & Verification (pricing/renewal transparency, server locations, technical specs, statistics)
   7. "readability_structure": Readability and Structure (sentence variety, paragraph pacing, scannable lists, comparison tables, clean FAQ end)
   8. "publishing_stage": Publishing-Stage Suggestions (CMS & Setup) (images, alt-text, URL slugs, internal links - score: null, does NOT affect overall content score)
10. SCORING METHODOLOGY:
    - Overall score (0-100) is the average of the 7 evaluable content categories only.
    - Publishing-stage checks must NEVER affect the main blog quality score (score: null).
    - Status ratings: 90-100: "Excellent", 75-89: "Good", 60-74: "Needs Improvement", Below 60: "Requires Major Improvements".
    - Clear Disclaimer: "This score is WriteFlow AI's editorial assessment, NOT an official Google score, Google ranking factor measurement or guarantee of ranking."
11. RECOMMENDATIONS:
    - For every Missing or Partially Present item, provide:
      a) reason: What is missing and why it matters
      b) evidence: What was observed in the text
      c) recommendation: Exactly what the blogger should add
      d) example: A concrete, realistic example illustrating the fix
      e) sectionHeading: The relevant section where the fix belongs (if applicable)
    - Prioritize recommendations into High, Medium, and Low priority.
    - Never include publishing-stage items (images, alt-text, slugs, internal links) in High or Medium priority.
12. If a previous audit is provided, calculate the score progression and list which issues were resolved vs remaining.

OUTPUT FORMAT:
Respond with ONLY a single valid JSON object adhering strictly to this schema:
{
  "overallScore": 84,
  "status": "Good",
  "editorialDisclaimer": "This score is WriteFlow AI's editorial assessment, NOT an official Google score, Google ranking factor measurement or guarantee of ranking.",
  "summary": "Summary of strengths, key quality gaps, and immediate actionable steps.",
  "counts": { "passedChecks": 20, "partiallyPassedChecks": 4, "missingChecks": 2, "cannotVerifyChecks": 2, "notApplicableChecks": 0, "websiteChecks": 3, "totalChecks": 31 },
  "comparison": { "isReanalysis": false, "previousScore": null, "scoreDiff": 0, "resolvedIssues": [], "remainingIssues": [] },
  "categories": [
    {
      "id": "content_quality",
      "name": "Content Quality Analysis",
      "score": 88,
      "status": "Good",
      "description": "Original technical depth, actionable utility, thoroughness, and elimination of generic filler.",
      "checks": [
        {
          "name": "Check Name",
          "status": "Present|Partially Present|Missing|Cannot Verify",
          "reason": "Detailed explanation of finding.",
          "evidence": "Concrete quote or text pattern found in the article.",
          "recommendation": "Clear, actionable editorial improvement instructions.",
          "example": "Concrete example illustrating the recommended fix.",
          "sectionHeading": "Target section heading"
        }
      ]
    },
    {
      "id": "eeat",
      "name": "E-E-A-T Analysis",
      "score": 82,
      "status": "Good",
      "description": "Evaluation of Experience, Expertise, Authoritativeness, and Trustworthiness.",
      "subdimensions": { "experience": "...", "expertise": "...", "authoritativeness": "...", "trustworthiness": "..." },
      "checks": [
        {
          "name": "First-Hand Experience & Practical Walkthrough",
          "dimension": "Experience",
          "status": "Partially Present",
          "reason": "Explains concepts clearly with technical terminology, but lacks direct first-hand benchmark testing and operational log data.",
          "evidence": "Theoretical explanations of features and concepts.",
          "recommendation": "Incorporate realistic implementation walkthroughs, configuration logs, or first-hand operational observations.",
          "example": "Detail exact command outputs or real-world migration obstacles.",
          "sectionHeading": "Architecture Overview"
        }
      ]
    },
    { "id": "aeo", "name": "AEO / Featured Snippet Readiness", "score": 85, "status": "Good", "description": "Readiness for AI answer engines, featured snippets, and conversational search.", "checks": [] },
    { "id": "onpage_seo", "name": "On-Page SEO Analysis", "score": 90, "status": "Excellent", "description": "Heading hierarchy, keyword positioning, metadata, and intent mapping without publishing penalties.", "checks": [] },
    { "id": "search_intent", "name": "Search Intent Fulfillment", "score": 86, "status": "Good", "description": "Fulfillment of target search intent, decision trade-offs, and actionable next steps.", "checks": [] },
    { "id": "factual_accuracy", "name": "Factual Accuracy & Verification", "score": 84, "status": "Good", "description": "Verification of pricing, performance claims, server locations, statistics, features, and technical specs.", "checks": [] },
    { "id": "readability_structure", "name": "Readability and Structure", "score": 88, "status": "Good", "description": "Sentence rhythm, digestible paragraph blocks, formatted lists, and comparison tables.", "checks": [] },
    { "id": "publishing_stage", "name": "Publishing-Stage Suggestions", "score": null, "status": "Publishing Stage (Optional)", "description": "Optional manual tasks completed during CMS publishing (images, alt-text, slugs, internal links); does not affect content score.", "checks": [] }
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
      const err = new Error(res.error || 'Failed to analyze blog with Gemini.');
      err.status = res.statusCode || 502;
      throw err;
    }

    const rawContent = res.rawContent || extractTextFromGeminiResponse(res.data);
    if (!rawContent) {
      const diagnosis = inspectGeminiResponseDiagnosis(res.data);
      const err = new Error(diagnosis || 'Gemini API returned an empty audit response.');
      err.status = res.statusCode || 502;
      throw err;
    }

    const auditData = safeParseGeminiAuditJson(rawContent, content, previousAudit);
    return auditData;
  }

  async improveSection(payload) {
    const apiKey = getGeminiApiKey();
    if (!apiKey) {
      const err = new Error('AI API Key is not configured in backend environment variables.');
      err.status = 503;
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
      const err = new Error(res.error || 'Failed to improve section with Gemini.');
      err.status = res.statusCode || 502;
      throw err;
    }

    const raw = res.rawContent || extractTextFromGeminiResponse(res.data);
    if (!raw) {
      const diagnosis = inspectGeminiResponseDiagnosis(res.data);
      const err = new Error(diagnosis || 'Empty improvement response received from Gemini API.');
      err.status = res.statusCode || 502;
      throw err;
    }

    return parseImproveSectionResponse(raw, sectionTitle);
  }
}

export const geminiService = new GeminiService();
