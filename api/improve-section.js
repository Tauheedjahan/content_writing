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

function redactSensitiveInfo(text) {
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
function formatUserFriendlyError(errOrDiagnosis, statusCode = 502) {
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
function getGeminiApiKey() {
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
function extractTextFromGeminiResponse(data) {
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
function inspectGeminiResponseDiagnosis(data) {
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
function safeParseBlogJson(rawText) {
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

  const apiKey = getGeminiApiKey();
  if (!apiKey) {
    return res.status(503).json({
      error: 'Configuration Error',
      message: 'AI API Key is not configured in environment variables. Please set GEMINI_API_KEY in your environment.',
      statusCode: 503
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

    const raw = resGemini.rawContent || extractTextFromGeminiResponse(resGemini.data);
    if (!raw) return res.status(502).json({ error: 'Improvement Error', message: 'Empty improvement response.' });

    const fixData = parseImproveSectionResponse(raw, sectionTitle);

    return res.status(200).json({
      success: true,
      data: fixData
    });
  } catch (error) {
    const statusCode = error.status || error.statusCode || 502;
    const formatted = formatUserFriendlyError(error.message, statusCode);
    console.error('API Error in /api/improve-section:', redactSensitiveInfo(error.message), {
      error: formatted.error,
      code: formatted.code,
      statusCode: formatted.statusCode
    });
    return res.status(formatted.statusCode).json({
      error: formatted.error,
      message: formatted.message,
      code: formatted.code,
      statusCode: formatted.statusCode
    });
  }
}
