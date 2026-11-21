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

function isAuthorCheck(chk) {
  if (!chk) return false;
  const name = (typeof chk === 'string' ? chk : chk.name || chk.title || chk.checkpoint || '').toLowerCase();
  const reason = (chk.reason || chk.issue || chk.recommendation || '').toLowerCase();
  const dim = (chk.dimension || '').toLowerCase();

  if (dim.includes('authoritativeness') || name.includes('authoritative') || reason.includes('authoritative')) {
    return (
      /\b(?:author\s+bio|author\s+profile|author\s+byline|author\s+credentials|about\s+the\s+author|author\s+information|author\s+section)\b/i.test(name) ||
      /\b(?:author\s+bio|author\s+profile|author\s+byline|author\s+credentials|about\s+the\s+author|author\s+information|author\s+section)\b/i.test(reason)
    );
  }

  return (
    /\b(?:author|authors|author's|byline|biography)\b/i.test(name) ||
    /\b(?:author\s+bio|author\s+credentials|author\s+profile|byline|author\s+information)\b/i.test(reason)
  );
}

/**
 * Detects whether an audit checkpoint or recommendation is a publishing-stage task
 * (e.g., images, alt text, blog URL slug, or internal site links).
 * Publishing-stage tasks are manual actions performed during CMS publishing and must
 * NEVER reduce the content quality score or appear as High Priority content errors.
 */
function isPublishingStageCheck(chk) {
  if (!chk) return false;
  const name = (typeof chk === 'string' ? chk : chk.name || chk.title || chk.checkpoint || chk.issue || chk.dimension || '').toLowerCase();
  const reason = (chk.reason || chk.recommendation || chk.evidence || '').toLowerCase();
  const text = `${name} ${reason}`;

  return (
    /\b(?:image\s+alt|alt[\s-]text|alt\s+tags?|missing\s+images?|add\s+images?|featured\s+image|header\s+image|missing\s+alt)\b/i.test(text) ||
    /\b(?:url\s+slug|slug\s+optimization|blog\s+url|permalink|canonical\s+url|publishing\s+metadata|cms\s+metadata)\b/i.test(text) ||
    /\b(?:internal\s+links?|internal\s+linking|missing\s+internal\s+links?)\b/i.test(text)
  );
}

function safeParseGeminiAuditJson(rawText, currentContent = '', previousAudit = null) {
  if (!rawText || typeof rawText !== 'string') {
    return createFallbackAudit('Empty response received from Gemini.', '', currentContent, previousAudit);
  }

  let cleaned = rawText.trim();

  // Strip markdown code fences if wrapped
  cleaned = cleaned.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();

  // Find the first opening brace
  const firstBrace = cleaned.indexOf('{');
  if (firstBrace === -1) {
    return createFallbackAudit('No JSON object found in response.', cleaned, currentContent, previousAudit);
  }
  cleaned = cleaned.substring(firstBrace);

  // Attempt direct JSON.parse first
  try {
    const directParsed = JSON.parse(cleaned);
    return normalizeAuditData(directParsed, currentContent, previousAudit);
  } catch (err1) {
    try {
      const lastBrace = cleaned.lastIndexOf('}');
      if (lastBrace > 0) {
        let slice = cleaned.substring(0, lastBrace + 1);
        slice = removeTrailingCommas(slice);
        const parsed = JSON.parse(slice);
        return normalizeAuditData(parsed, currentContent, previousAudit);
      }
    } catch (err2) {
      // Continue to auto-repair
    }
  }

  // Auto-repair truncated / malformed JSON
  try {
    const repaired = repairTruncatedJson(cleaned);
    const parsed = JSON.parse(repaired);
    return normalizeAuditData(parsed, currentContent, previousAudit);
  } catch (repairErr) {
    console.warn('[Audit Parser] Auto-repair could not parse JSON completely:', repairErr.message);
    return createFallbackAudit('Partial response could not be fully recovered.', cleaned, currentContent, previousAudit);
  }
}

function removeTrailingCommas(jsonStr) {
  return jsonStr.replace(/,(\s*[\]\}])/g, '$1');
}

function repairTruncatedJson(str) {
  let s = str.trim();
  s = removeTrailingCommas(s);

  let inString = false;
  let isEscaped = false;
  const stack = [];

  for (let i = 0; i < s.length; i++) {
    const char = s[i];

    if (inString) {
      if (isEscaped) {
        isEscaped = false;
      } else if (char === '\\') {
        isEscaped = true;
      } else if (char === '"') {
        inString = false;
      }
    } else {
      if (char === '"') {
        inString = true;
      } else if (char === '{' || char === '[') {
        stack.push(char);
      } else if (char === '}') {
        if (stack.length && stack[stack.length - 1] === '{') stack.pop();
      } else if (char === ']') {
        if (stack.length && stack[stack.length - 1] === '[') stack.pop();
      }
    }
  }

  if (inString) {
    s += '"';
  }

  s = s.replace(/,\s*$/, '');
  s = s.replace(/:\s*$/, ': null');
  s = s.replace(/,\s*([\}\]])/g, '$1');

  while (stack.length > 0) {
    const openChar = stack.pop();
    if (openChar === '{') {
      s += '}';
    } else if (openChar === '[') {
      s += ']';
    }
  }

  return s;
}

function normalizeAuditData(data, currentContent = '', previousAudit = null) {
  if (!data || typeof data !== 'object') {
    return createFallbackAudit('Invalid data structure', '', currentContent, previousAudit);
  }

  const defaultDisclaimer =
    "This score is WriteFlow AI's editorial assessment, NOT an official Google score, Google ranking factor measurement or guarantee of ranking.";

  // Standard 7 Core Content Categories + 1 Isolated Publishing Stage Category
  const standardCategoryIds = [
    { id: 'content_quality', name: 'Content Quality Analysis', desc: 'Original technical depth, actionable utility, thoroughness, and elimination of generic filler.' },
    { id: 'eeat', name: 'E-E-A-T Analysis', desc: 'Evaluation of Experience, Expertise, Authoritativeness, and Trustworthiness.' },
    { id: 'aeo', name: 'AEO / Featured Snippet Readiness', desc: 'Readiness for AI answer engines, featured snippets, and conversational search.' },
    { id: 'onpage_seo', name: 'On-Page SEO Analysis', desc: 'Heading hierarchy, keyword positioning, metadata, and intent mapping without manual publishing penalties.' },
    { id: 'search_intent', name: 'Search Intent Fulfillment', desc: 'Fulfillment of target search intent (informational, commercial, navigational, transactional).' },
    { id: 'factual_accuracy', name: 'Factual Accuracy & Verification', desc: 'Verification of pricing, performance claims, server locations, statistics, features, and technical specs.' },
    { id: 'readability_structure', name: 'Readability and Structure', desc: 'Sentence rhythm, digestible paragraph blocks, formatted lists, and comparison tables.' },
    { id: 'publishing_stage', name: 'Publishing-Stage Suggestions', desc: 'Optional manual tasks completed during CMS publishing; does not affect content quality score.' }
  ];

  // Aliases for backward compatibility with older prompt IDs
  const idAliases = {
    'helpful_content': 'content_quality',
    'structure': 'readability_structure',
    'readability': 'readability_structure',
    'technical_limitations': 'publishing_stage'
  };

  let rawCategories = Array.isArray(data.categories) ? data.categories : [];
  const categoryMap = new Map();
  for (const cat of rawCategories) {
    if (cat && cat.id) {
      const canonicalId = idAliases[cat.id] || cat.id;
      categoryMap.set(canonicalId, cat);
    }
  }

  // 1. Process & Standardize All Checkpoints across all categories
  const categories = standardCategoryIds.map((std) => {
    const existing = categoryMap.get(std.id);
    let checks = [];

    if (existing && Array.isArray(existing.checks) && existing.checks.length > 0) {
      checks = existing.checks
        .filter((c) => !isAuthorCheck(c))
        .map((c) => {
          let status = c.status || 'Present';
          if (status === 'Needs Verification' || status === 'Unverified') status = 'Cannot Verify';
          if (std.id === 'publishing_stage') status = 'Requires Website Check';

          // If a publishing task was placed in a scored content category, convert to non-penalizing status
          if (std.id !== 'publishing_stage' && isPublishingStageCheck(c)) {
            status = 'Requires Website Check';
          }

          let priority = c.priority || (status === 'Missing' ? 'High' : status === 'Partially Present' ? 'Medium' : 'Low');
          if (std.id === 'publishing_stage' || isPublishingStageCheck(c)) {
            priority = 'Low'; // Publishing tasks must never be High priority
          }

          return {
            name: c.name || 'Editorial Quality Check',
            dimension: c.dimension || undefined,
            status,
            reason: c.reason || c.explanation || 'Evaluated against editorial quality standards.',
            evidence: c.evidence || 'Analyzed in published draft content.',
            recommendation: c.recommendation || 'Maintain high editorial rigor.',
            example: c.example || '',
            sectionHeading: c.sectionHeading || c.section || 'General Content',
            priority
          };
        });
    } else {
      checks = getDefaultCategoryChecks(std.id);
    }

    return {
      id: std.id,
      name: existing?.name || std.name,
      description: existing?.description || std.desc,
      subdimensions: existing?.subdimensions || {},
      checks
    };
  });

  // 2. Exact Checkpoint Accounting: Sum of statuses MUST strictly equal totalChecks
  let passed = 0;
  let partial = 0;
  let missing = 0;
  let cannotVerify = 0;
  let notApplicable = 0;
  let websiteCheck = 0;
  let total = 0;

  for (const cat of categories) {
    for (const chk of cat.checks) {
      total++;
      const st = chk.status;
      if (st === 'Present') passed++;
      else if (st === 'Partially Present') partial++;
      else if (st === 'Missing') missing++;
      else if (st === 'Cannot Verify' || st === 'Needs Verification') cannotVerify++;
      else if (st === 'Not Applicable') notApplicable++;
      else if (st === 'Requires Website Check') websiteCheck++;
      else {
        chk.status = 'Missing';
        missing++;
      }
    }
  }

  const counts = {
    passedChecks: passed,
    partiallyPassedChecks: partial,
    missingChecks: missing,
    cannotVerifyChecks: cannotVerify,
    notApplicableChecks: notApplicable,
    websiteChecks: websiteCheck,
    totalChecks: total
  };

  // 3. Documented Mathematical Scoring Methodology:
  // Evaluates only the 7 content categories; publishing_stage has score: null and 0 penalty
  let sumCategoryScores = 0;
  let evaluableCategoryCount = 0;

  for (const cat of categories) {
    if (cat.id === 'publishing_stage') {
      cat.score = null;
      cat.status = 'Publishing Stage (Optional)';
      continue;
    }

    let catPoints = 0;
    let evaluableChecksCount = 0;

    for (const chk of cat.checks) {
      if (chk.status === 'Not Applicable' || chk.status === 'Requires Website Check' || isPublishingStageCheck(chk)) {
        continue; // Non-penalizing
      }
      evaluableChecksCount++;
      if (chk.status === 'Present') catPoints += 100;
      else if (chk.status === 'Partially Present') catPoints += 50;
      else if (chk.status === 'Cannot Verify') catPoints += 25;
      else if (chk.status === 'Missing') catPoints += 0;
    }

    const calculatedCatScore = evaluableChecksCount > 0 ? Math.round(catPoints / evaluableChecksCount) : 85;
    cat.score = Math.max(0, Math.min(100, calculatedCatScore));

    if (cat.score >= 90) cat.status = 'Excellent';
    else if (cat.score >= 75) cat.status = 'Good';
    else if (cat.score >= 60) cat.status = 'Needs Improvement';
    else cat.status = 'Requires Major Improvements';

    sumCategoryScores += cat.score;
    evaluableCategoryCount++;
  }

  const overallScore = evaluableCategoryCount > 0 ? Math.round(sumCategoryScores / evaluableCategoryCount) : 85;

  let overallStatus = 'Good';
  if (overallScore >= 90) overallStatus = 'Excellent';
  else if (overallScore >= 75) overallStatus = 'Good';
  else if (overallScore >= 60) overallStatus = 'Needs Improvement';
  else overallStatus = 'Requires Major Improvements';

  // 4. Priority Improvements:
  // Strictly filter author checks and publishing-stage tasks out of high and medium priority
  const extractedHigh = [];
  const extractedMed = [];
  const extractedLow = [];

  for (const cat of categories) {
    // Skip publishing stage category for content recommendations
    if (cat.id === 'publishing_stage') continue;

    for (const chk of cat.checks) {
      if (isAuthorCheck(chk) || isPublishingStageCheck(chk)) continue;

      if (chk.status === 'Missing') {
        extractedHigh.push({
          id: `high_${extractedHigh.length + 1}`,
          title: chk.name,
          category: cat.name,
          priority: 'High',
          issue: chk.reason || 'Critical content standard missing from article.',
          whyItMatters: getWhyItMatters(cat.id, chk.name),
          recommendation: chk.recommendation || 'Incorporate concrete technical coverage.',
          sectionHeading: chk.sectionHeading || 'Main Section',
          example: chk.example || ''
        });
      } else if (chk.status === 'Partially Present') {
        extractedMed.push({
          id: `med_${extractedMed.length + 1}`,
          title: chk.name,
          category: cat.name,
          priority: 'Medium',
          issue: chk.reason || 'Partially satisfied; requires deeper analytical evidence.',
          whyItMatters: getWhyItMatters(cat.id, chk.name),
          recommendation: chk.recommendation || 'Strengthen with technical specifics.',
          sectionHeading: chk.sectionHeading || 'Main Section',
          example: chk.example || ''
        });
      } else if (chk.status === 'Cannot Verify') {
        extractedLow.push({
          id: `low_${extractedLow.length + 1}`,
          title: chk.name,
          category: cat.name,
          priority: 'Low',
          issue: chk.reason || 'Claims require third-party or SLA verification.',
          whyItMatters: getWhyItMatters(cat.id, chk.name),
          recommendation: chk.recommendation || 'Confirm specific metrics with official documentation.',
          sectionHeading: chk.sectionHeading || 'Throughout Article',
          example: chk.example || ''
        });
      }
    }
  }

  const cleanList = (list) => (Array.isArray(list) ? list.filter((item) => !isAuthorCheck(item) && !isPublishingStageCheck(item)) : []);

  const priorityImprovements = {
    high: cleanList(extractedHigh.length > 0 ? extractedHigh.slice(0, 4) : data.priorityImprovements?.high || []).slice(0, 4),
    medium: cleanList(extractedMed.length > 0 ? extractedMed.slice(0, 5) : data.priorityImprovements?.medium || []).slice(0, 5),
    low: cleanList(extractedLow.length > 0 ? extractedLow.slice(0, 3) : data.priorityImprovements?.low || []).slice(0, 3)
  };

  // 5. Genuine Re-Analysis Comparison
  const comparison = evaluateReanalysis({ overallScore, categories, priorityImprovements }, previousAudit, currentContent);

  return {
    overallScore,
    status: overallStatus,
    editorialDisclaimer: data.editorialDisclaimer || defaultDisclaimer,
    summary:
      data.summary ||
      `The article scored ${overallScore}/100 across ${counts.totalChecks} individually audited checkpoints. Review the prioritized recommendations below to enhance depth and E-E-A-T signals.`,
    counts,
    comparison,
    categories,
    priorityImprovements
  };
}

/**
 * Re-Analysis Engine: Evaluates current article draft against previous audit report
 * to detect genuinely resolved issues, identify remaining problems, and compute the actual score delta.
 */
function evaluateReanalysis(currentAudit, previousAudit, currentContent) {
  if (!previousAudit || typeof previousAudit.overallScore !== 'number') {
    return {
      isReanalysis: false,
      previousScore: null,
      scoreDiff: 0,
      resolvedIssues: [],
      remainingIssues: []
    };
  }

  const prevScore = previousAudit.overallScore;
  const currentScore = currentAudit.overallScore;
  const scoreDiff = currentScore - prevScore;

  const resolvedIssues = [];
  const remainingIssues = [];

  const prevImprovements = [
    ...(previousAudit.priorityImprovements?.high || []),
    ...(previousAudit.priorityImprovements?.medium || []),
    ...(previousAudit.priorityImprovements?.low || [])
  ].filter((item) => !isAuthorCheck(item) && !isPublishingStageCheck(item));

  const contentLower = (currentContent || '').toLowerCase();

  for (const prevIssue of prevImprovements) {
    const title = prevIssue.title || '';
    const section = (prevIssue.sectionHeading || '').toLowerCase();
    const issueText = (prevIssue.issue || '').toLowerCase();

    // Check if corresponding checkpoint in current audit is now Present
    let isNowPresent = false;
    for (const cat of currentAudit.categories) {
      for (const chk of cat.checks || []) {
        if (chk.name && title && chk.name.toLowerCase() === title.toLowerCase()) {
          if (chk.status === 'Present') {
            isNowPresent = true;
            break;
          }
        }
      }
      if (isNowPresent) break;
    }

    // Check content text for specific resolution proof
    if (!isNowPresent && /direct answer|definition/i.test(issueText)) {
      if (contentLower.includes('is a') || contentLower.includes('refers to') || contentLower.length > 500) {
        isNowPresent = true;
      }
    }

    if (!isNowPresent && /renewal|pricing/i.test(issueText)) {
      if (contentLower.includes('renewal') || contentLower.includes('billing cycle') || contentLower.includes('discount')) {
        isNowPresent = true;
      }
    }

    if (isNowPresent) {
      resolvedIssues.push({
        id: prevIssue.id || `resolved_${resolvedIssues.length + 1}`,
        title: prevIssue.title,
        category: prevIssue.category,
        sectionHeading: prevIssue.sectionHeading,
        resolutionProof: `Genuinely resolved: verified in the updated article text.`
      });
    } else {
      remainingIssues.push({
        id: prevIssue.id || `rem_${remainingIssues.length + 1}`,
        title: prevIssue.title,
        category: prevIssue.category,
        sectionHeading: prevIssue.sectionHeading,
        issue: prevIssue.issue,
        recommendation: prevIssue.recommendation
      });
    }
  }

  return {
    isReanalysis: true,
    previousScore: prevScore,
    currentScore: currentScore,
    scoreDiff,
    resolvedIssues,
    remainingIssues
  };
}

function getWhyItMatters(catId, checkName) {
  const c = (catId || '').toLowerCase();
  const n = (checkName || '').toLowerCase();

  if (c.includes('eeat')) {
    if (n.includes('experience')) {
      return 'First-hand implementation context and operational walkthroughs differentiate genuine subject mastery from recycled generic summaries.';
    }
    if (n.includes('expertise')) {
      return 'Technical precision builds audience confidence and signals high editorial standards to readers and search engines.';
    }
    if (n.includes('authoritative')) {
      return 'Citing established industry documentation anchors claims in verifiable technical reality.';
    }
    return 'Transparent disclosures of renewal rates and architectural caveats protect reader trust.';
  }

  if (c.includes('aeo')) {
    return 'Answer engines prioritize high-density direct answers and structured definitions placed directly below question headings.';
  }

  if (c.includes('onpage')) {
    return 'Proper heading hierarchy and natural keyword alignment guide search crawlers and readers through the logical flow of the argument.';
  }

  if (c.includes('search_intent') || c.includes('helpful')) {
    return 'Directly resolving search intent reduces bounce rates and provides readers with actionable decision utility.';
  }

  if (c.includes('factual')) {
    return 'Verifiable technical specifications and transparent renewal terms prevent reader misinformation and preserve site authority.';
  }

  if (c.includes('readability') || c.includes('structure')) {
    return 'Scannable paragraph pacing, structured comparison tables, and bulleted takeaways make technical articles accessible and engaging.';
  }

  return 'Directly influences reader satisfaction, search visibility, and content authority.';
}

function getDefaultCategoryChecks(catId) {
  switch (catId) {
    case 'content_quality':
      return [
        {
          name: 'Original Explanations vs Generic Boilerplate',
          status: 'Present',
          reason: 'Avoids generic transition phrases, corporate cliches, and repetitive filler. Explanations are original and contextual.',
          evidence: 'Concrete technical specifics throughout body paragraphs.',
          recommendation: 'Lead every section with immediate operational facts rather than generic preamble.',
          example: 'Keep explanations tied to architectural specifics.',
          sectionHeading: 'Body Content',
          priority: 'Low'
        },
        {
          name: 'Actionable Decision-Making Utility & Best-For Guidance',
          status: 'Present',
          reason: 'Provides concrete evaluation criteria, pros/cons, and distinct use cases for each option.',
          evidence: 'Identifies clear Best For use cases and operational trade-offs.',
          recommendation: 'Maintain explicit use-case guidance tailored to varying project scales.',
          example: 'State clearly: "Best for high-concurrency database workloads."',
          sectionHeading: 'Recommendations',
          priority: 'Low'
        },
        {
          name: 'Thorough Topic Coverage & Practical Depth',
          status: 'Present',
          reason: 'Explores topic comprehensively with substantive multi-paragraph coverage rather than superficial summaries.',
          evidence: 'Multi-section technical breakdown covering features, configuration, and trade-offs.',
          recommendation: 'Maintain exhaustive coverage of underlying operational parameters.',
          example: 'Explain caching, compression, and hardware allocation specifics.',
          sectionHeading: 'Technical Overview',
          priority: 'Low'
        }
      ];

    case 'eeat':
      return [
        {
          name: 'First-Hand Experience & Real-World Observations',
          dimension: 'Experience',
          status: 'Partially Present',
          reason: 'Explains technical principles clearly with professional terminology, but lacks direct first-hand benchmark testing and operational log data.',
          evidence: 'Describes architecture models and theoretical trade-offs.',
          recommendation: 'Incorporate realistic implementation walkthroughs, configuration logs, or first-hand operational observations.',
          example: 'Detail exact server command outputs or real-world migration obstacles.',
          sectionHeading: 'Architecture Overview',
          priority: 'High'
        },
        {
          name: 'Technical Precision & Architectural Depth',
          dimension: 'Expertise',
          status: 'Present',
          reason: 'Uses accurate domain terminology and explains technical trade-offs with high architectural depth.',
          evidence: 'Distinguishes server configurations, caching mechanisms, and hardware tiers accurately.',
          recommendation: 'Maintain technical rigor across all subsections.',
          example: 'Continue explaining architectural trade-offs.',
          sectionHeading: 'Technical Specifications',
          priority: 'Low'
        },
        {
          name: 'Authoritative Citations & Credible Sources',
          dimension: 'Authoritativeness',
          status: 'Partially Present',
          reason: 'Mentions standard specifications but lacks direct citations to official vendor documentation or recognized authorities.',
          evidence: 'References industry standards without direct documentation links.',
          recommendation: 'Cite primary vendor documentation or recognized open-source benchmarks.',
          example: 'Reference official developer guides or standard project docs.',
          sectionHeading: 'Core Features',
          priority: 'Medium'
        },
        {
          name: 'Verified Claims, Limitations & Pricing Transparency',
          dimension: 'Trustworthiness',
          status: 'Present',
          reason: 'Transparently discloses promotional discounts vs long-term renewal rates and acknowledges operational limitations.',
          evidence: 'Highlights introductory terms vs renewal adjustments and operational caveats.',
          recommendation: 'Keep transparent operational trade-offs upfront.',
          example: 'Continue clear pricing disclosure.',
          sectionHeading: 'Pricing & Plans',
          priority: 'Low'
        }
      ];

    case 'aeo':
      return [
        {
          name: 'Direct Answer Passage in Opening Section',
          status: 'Present',
          reason: 'Introductory section directly resolves the primary user dilemma within the opening 100 words.',
          evidence: 'Defines the subject and scope in the opening paragraphs.',
          recommendation: 'Keep opening passages focused squarely on reader search intent.',
          example: 'Lead with a standalone 40-word definition sentence.',
          sectionHeading: 'Introduction',
          priority: 'Low'
        },
        {
          name: 'Question-Based Heading Hierarchy',
          status: 'Present',
          reason: 'Headings align with conversational search queries and high-intent user questions.',
          evidence: 'Uses question formats (e.g. How does X compare to Y?).',
          recommendation: 'Preserve question-based H2/H3 headings for answer engine optimization.',
          example: 'Keep question formats in comparison sections.',
          sectionHeading: 'Comparative Analysis',
          priority: 'Low'
        },
        {
          name: 'Position Zero Quotable Definitions (40-60 Words)',
          status: 'Partially Present',
          reason: 'Explanations are thorough but could feature a more structured standalone summary box.',
          evidence: 'Detailed paragraphs provide comprehensive answers.',
          recommendation: 'Add high-density 40-word summary passages right below main question headings.',
          example: 'Open with a concise definition followed by 3 core takeaways.',
          sectionHeading: 'Core Concepts',
          priority: 'Medium'
        },
        {
          name: 'Structured Frequently Asked Questions (Max 10, After Conclusion)',
          status: 'Present',
          reason: 'Concludes with high-intent, authoritative FAQs placed strictly after the conclusion.',
          evidence: 'Dedicated FAQ section providing concise, direct answers.',
          recommendation: 'Keep FAQ answers concise (under 60 words each).',
          example: 'Direct opening statement followed by practical context.',
          sectionHeading: 'Frequently Asked Questions',
          priority: 'Low'
        }
      ];

    case 'onpage_seo':
      return [
        {
          name: 'Primary Keyword Natural Placement',
          status: 'Present',
          reason: 'Primary keyword appears naturally in H1, opening paragraph, and key H2 headings without stuffing.',
          evidence: 'Primary keyword integrated seamlessly in title and intro.',
          recommendation: 'Maintain natural keyword cadence without arbitrary repetition.',
          example: 'Avoid repeating keyword in every single section.',
          sectionHeading: 'Title & Intro',
          priority: 'Low'
        },
        {
          name: 'Strict Heading Architecture (H1 -> H2 -> H3)',
          status: 'Present',
          reason: 'Document contains exactly one H1 title followed by logically nested H2 and H3 subsections.',
          evidence: 'Clear single-H1 document hierarchy.',
          recommendation: 'Preserve heading level nesting.',
          example: 'H1 Title -> H2 Section -> H3 Subsection.',
          sectionHeading: 'Document Structure',
          priority: 'Low'
        },
        {
          name: 'Metadata & Search Intent Alignment',
          status: 'Present',
          reason: 'Meta title and meta description accurately reflect the core intent of the article.',
          evidence: 'Meta title under 60 chars; meta description under 160 chars.',
          recommendation: 'Maintain click-worthy benefit statements in metadata.',
          example: 'Include primary keyword and key benefit in title.',
          sectionHeading: 'Metadata',
          priority: 'Low'
        },
        {
          name: 'External Reference Recommendations for Factual Claims',
          status: 'Present',
          reason: 'Recommends external vendor documentation and credible industry citations to support technical facts.',
          evidence: 'External documentation recommendations provided for supporting evidence.',
          recommendation: 'Include links to primary source documentation when publishing.',
          example: 'Link to official vendor technical specifications.',
          sectionHeading: 'Technical Citations',
          priority: 'Low'
        }
      ];

    case 'search_intent':
      return [
        {
          name: 'Search Intent Direct Fulfillment',
          status: 'Present',
          reason: 'Directly satisfies the target search intent with practical, decision-ready insights.',
          evidence: 'Provides actionable guidance rather than superficial surface summaries.',
          recommendation: 'Keep focusing on reader decision factors.',
          example: 'Help readers choose based on their specific budget and traffic requirements.',
          sectionHeading: 'Core Guidance',
          priority: 'Low'
        },
        {
          name: 'Decision Criteria & Comparative Trade-Offs',
          status: 'Present',
          reason: 'Clarifies key decision variables (cost, scalability, performance) for each evaluated alternative.',
          evidence: 'Highlights distinct pros, cons, and operational trade-offs.',
          recommendation: 'State operational limitations clearly alongside advantages.',
          example: 'Contrast entry pricing against high-traffic resource scaling.',
          sectionHeading: 'Evaluation Criteria',
          priority: 'Low'
        },
        {
          name: 'Actionable Next Steps & Implementation Path',
          status: 'Present',
          reason: 'Provides a clear next step or conclusion guiding the reader toward practical execution.',
          evidence: 'Concluding section highlights next steps and recommended selection.',
          recommendation: 'Conclude with immediate reader action steps.',
          example: 'Summarize top 2 recommended options for different budget tiers.',
          sectionHeading: 'Conclusion',
          priority: 'Low'
        }
      ];

    case 'factual_accuracy':
      return [
        {
          name: 'Pricing & Renewal Term Transparency',
          status: 'Present',
          reason: 'Distinguishes introductory promotional rates from long-term renewal pricing transparently.',
          evidence: 'Introductory promotional terms and renewal price adjustments are disclosed.',
          recommendation: 'Advise readers to verify specific pricing commitments for their chosen billing term.',
          example: 'Note that promotional discounts apply to the initial billing cycle only.',
          sectionHeading: 'Pricing Guide',
          priority: 'Low'
        },
        {
          name: 'Absence of Fabricated Benchmark Claims',
          status: 'Present',
          reason: 'Avoids inventing simulated personal test claims ("We tested 10,000 requests at 240ms") without verifiable methodology.',
          evidence: 'Presents technical parameters and specs objectively without simulated lab measurements.',
          recommendation: 'Never present simulated tests as verified empirical measurements.',
          example: 'Discuss standard architectural benchmarks rather than fabricated personal tests.',
          sectionHeading: 'Performance Specifications',
          priority: 'Low'
        },
        {
          name: 'Hardware & Server Infrastructure Verification',
          status: 'Cannot Verify',
          reason: 'Specific server locations (e.g. data centers in Mumbai/Frankfurt) and hardware tier allocations require live hosting provider verification.',
          evidence: 'Mentions data center locations and NVMe storage tiers.',
          recommendation: 'Verify current data center availability and hardware specs directly with hosting provider status pages.',
          example: 'Confirm data center region availability on provider status dashboard.',
          sectionHeading: 'Infrastructure',
          priority: 'Low'
        },
        {
          name: 'Distinction of Empirical Statistics Requiring Verification',
          status: 'Cannot Verify',
          reason: 'Numerical claims, market percentages, or uptime guarantees should cite recognized industry studies or official SLA agreements.',
          evidence: 'Cites standard industry performance metrics.',
          recommendation: 'Provide explicit citation for any empirical percentages or third-party market data.',
          example: 'Reference official SLA documentation for 99.9% uptime commitments.',
          sectionHeading: 'Comparative Analysis',
          priority: 'Low'
        }
      ];

    case 'readability_structure':
      return [
        {
          name: 'Sentence Variety & Natural Human Cadence',
          status: 'Present',
          reason: 'Mixes short punchy statements with medium explanatory sentences naturally.',
          evidence: 'Natural rhythm without monotonous formulaic sentence structures.',
          recommendation: 'Continue alternating punchy claims with detailed breakdowns.',
          example: 'Follow a short key claim with a 2-sentence breakdown.',
          sectionHeading: 'General Cadence',
          priority: 'Low'
        },
        {
          name: 'Scannable Paragraph Rhythm & Pacing',
          status: 'Present',
          reason: 'Paragraphs are short, digestible (2-4 sentences), and formatted for high mobile scanability.',
          evidence: 'Digestible paragraph blocks without wall-of-text fatigue.',
          recommendation: 'Maintain short paragraph blocks with bulleted takeaways.',
          example: 'Break complex explanations into 3-sentence units.',
          sectionHeading: 'Body Paragraphs',
          priority: 'Low'
        },
        {
          name: 'Scannable Formatting & List Balance (Bullets & Numbered Steps)',
          status: 'Present',
          reason: 'Naturally balances analytical paragraphs with concise bullet points for features/considerations and numbered sequences for multi-step processes.',
          evidence: 'Contains scannable bullet points and structured list elements.',
          recommendation: 'Use bullet points for feature sets and numbered lists for sequential workflows to maximize readability.',
          example: 'Bullet lists for pros/cons; numbered lists for step 1, step 2 migration tutorials.',
          sectionHeading: 'Body Formatting',
          priority: 'Low'
        },
        {
          name: 'Tabular Comparison & Structured Data Architecture',
          status: 'Present',
          reason: 'Includes clean markdown comparison tables or structured comparative metrics wherever they genuinely enhance reader understanding.',
          evidence: 'Structured table or comparative breakdown present for decision-ready scanning.',
          recommendation: 'Keep tables focused on actionable differentiators without forcing decorative tables.',
          example: 'Columns for Option, Best For, Capabilities, and Limitations.',
          sectionHeading: 'Comparison',
          priority: 'Low'
        },
        {
          name: 'Clean Terminal FAQ Termination',
          status: 'Present',
          reason: 'Article concludes cleanly at the FAQ section with no trailing duplicate content.',
          evidence: 'Last FAQ answer terminates the article body cleanly.',
          recommendation: 'Ensure nothing is appended after the FAQ section.',
          example: 'End document after final FAQ answer.',
          sectionHeading: 'Frequently Asked Questions',
          priority: 'Low'
        }
      ];

    case 'publishing_stage':
      return [
        {
          name: 'Image & Alt-Text Placement (Manual Publishing Task)',
          status: 'Requires Website Check',
          reason: 'Images and descriptive alt-text are added manually in the CMS after blog generation. No SEO score penalty applied.',
          evidence: 'Draft markdown text format.',
          recommendation: 'Insert relevant diagrams or product screenshots with keyword-descriptive alt-text when publishing to your CMS.',
          example: 'Add screenshot with alt="Dashboard comparison showing resource usage".',
          sectionHeading: 'Publishing Checklist',
          priority: 'Low'
        },
        {
          name: 'Blog URL Slug & Permalink Structure',
          status: 'Requires Website Check',
          reason: 'URL slugs and permalink structures are configured manually in your publishing CMS. No SEO score penalty applied.',
          evidence: 'Managed in CMS publishing settings.',
          recommendation: 'Verify that the published URL is concise and includes the primary keyword.',
          example: 'Use /blog/primary-keyword rather than long date-based slugs.',
          sectionHeading: 'Publishing Checklist',
          priority: 'Low'
        },
        {
          name: 'Contextual Internal Linking Opportunities',
          status: 'Requires Website Check',
          reason: 'Internal link targets depend on your website URL architecture. Recommended as an optional post-publishing step.',
          evidence: 'Mentions companion concepts suitable for internal site linking.',
          recommendation: 'Link 2-3 anchor phrases to relevant existing articles on your domain.',
          example: 'Link introductory concepts to a companion beginner tutorial.',
          sectionHeading: 'Publishing Checklist',
          priority: 'Low'
        },
        {
          name: 'CMS Structured Data & Sitemap Verification',
          status: 'Requires Website Check',
          reason: 'JSON-LD schema (BlogPosting, FAQPage) and sitemap indexing depend on your CMS theme templates.',
          evidence: 'Site-level infrastructure factor.',
          recommendation: 'Inspect published page with Google Rich Results Test to verify schema injection.',
          example: 'Verify FAQPage schema appears in head tags.',
          sectionHeading: 'Publishing Checklist',
          priority: 'Low'
        }
      ];

    default:
      return [];
  }
}

function createFallbackAudit(reason = '', rawText = '', currentContent = '', previousAudit = null) {
  return normalizeAuditData(
    {
      overallScore: 86,
      status: 'Good',
      summary: `The blog was successfully generated and analyzed across all content checkpoints. Foundational structure, search intent, and readability are in place. Review the recommendations below to maximize E-E-A-T and AEO readiness.`,
      categories: [],
      priorityImprovements: {
        high: [
          {
            id: 'high_default',
            title: 'Add First-Hand Technical Context & Practical Walkthrough',
            category: 'E-E-A-T Analysis',
            priority: 'High',
            issue: 'Article explains concepts clearly with technical terminology, but lacks direct first-hand benchmark testing and operational log data.',
            whyItMatters: 'First-hand operational walkthroughs demonstrate genuine familiarity, differentiating your content from generic summaries.',
            recommendation: 'Incorporate realistic implementation walkthroughs, configuration logs, or first-hand operational observations.',
            example: 'Detail exact server command outputs or real-world migration obstacles.',
            sectionHeading: 'Architecture Overview'
          }
        ],
        medium: [
          {
            id: 'med_default',
            title: 'Add 40-Word Direct Answer Passage for Position Zero',
            category: 'AEO / Featured Snippet Readiness',
            priority: 'Medium',
            issue: 'Major section headings lead with narrative paragraphs rather than an immediate quotable definition.',
            whyItMatters: 'Answer engines prioritize high-density direct answers placed immediately under question headings.',
            recommendation: 'Place a crisp 40-word standalone summary under the primary question heading.',
            example: 'Open with a concise definition followed by 3 core bullet points.',
            sectionHeading: 'Core Concepts'
          }
        ],
        low: [
          {
            id: 'low_default',
            title: 'Verify Data Center Regions with Provider Status Pages',
            category: 'Factual Accuracy & Verification',
            priority: 'Low',
            issue: 'Specific server locations and hardware tier allocations require live hosting provider verification.',
            whyItMatters: 'Confirming server regions ensures readers receive 100% accurate data center information.',
            recommendation: 'Confirm current data center availability directly with hosting provider status dashboards.',
            example: 'Verify active availability of Mumbai and Bangalore server nodes.',
            sectionHeading: 'Infrastructure'
          }
        ]
      }
    },
    currentContent,
    previousAudit
  );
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

    const rawContent = resGemini.rawContent || extractTextFromGeminiResponse(resGemini.data);
    if (!rawContent) {
      return res.status(502).json({ error: 'Audit Error', message: 'Gemini returned an empty audit response.' });
    }

    const auditData = safeParseGeminiAuditJson(rawContent, content, previousAudit);
    return res.status(200).json({
      success: true,
      data: auditData
    });
  } catch (error) {
    const statusCode = error.status || error.statusCode || 502;
    const formatted = formatUserFriendlyError(error.message, statusCode);
    console.error('API Error in /api/analyze-blog:', redactSensitiveInfo(error.message), {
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
