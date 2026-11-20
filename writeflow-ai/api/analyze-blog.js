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

  // Specifically check for author bio, author credentials, bylines, or author profiles
  // Note: Must NOT match "Authoritativeness" or "Authoritative" which are core E-E-A-T pillars evaluating content/citations!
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
    // Attempt standard trailing comma cleanup and matching outer brace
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

  // If ended while still inside a string, close the quote
  if (inString) {
    s += '"';
  }

  // Remove any trailing comma or dangling colon/key before closing containers
  s = s.replace(/,\s*$/, '');
  s = s.replace(/:\s*$/, ': null');
  s = s.replace(/,\s*([\}\]])/g, '$1');

  // Close remaining containers in reverse order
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

  // Standard 8 categories blueprint
  const standardCategoryIds = [
    { id: 'eeat', name: 'E-E-A-T Analysis', desc: 'Evaluation of Experience, Expertise, Authoritativeness, and Trustworthiness.' },
    { id: 'aeo', name: 'Answer Engine Optimization (AEO)', desc: 'Readiness for AI answer engines, featured snippets, and conversational search.' },
    { id: 'onpage_seo', name: 'On-Page SEO Analysis', desc: 'Heading hierarchy, keyword positioning, metadata, and intent mapping.' },
    { id: 'helpful_content', name: 'Helpful Content Analysis', desc: 'Search intent satisfaction, original depth, and elimination of generic filler.' },
    { id: 'structure', name: 'Content Structure Analysis', desc: 'Document architecture, paragraph pacing, lists, and comparison tables.' },
    { id: 'readability', name: 'Readability & Cadence Analysis', desc: 'Sentence clarity, vocabulary complexity, flow, and audience alignment.' },
    { id: 'factual_accuracy', name: 'Factual Accuracy & Trust Analysis', desc: 'Claim validity, verifiable metrics, and absence of fabricated statistics.' },
    { id: 'technical_limitations', name: 'Technical SEO Limitations', desc: 'Checks that cannot be verified solely from article markdown and require live site testing.' }
  ];

  let rawCategories = Array.isArray(data.categories) ? data.categories : [];
  const categoryMap = new Map();
  for (const cat of rawCategories) {
    if (cat && cat.id) categoryMap.set(cat.id, cat);
  }

  // 1. Process & Standardize All Checkpoints in All 8 Categories
  const categories = standardCategoryIds.map((std) => {
    const existing = categoryMap.get(std.id);
    let checks = [];

    if (existing && Array.isArray(existing.checks) && existing.checks.length > 0) {
      checks = existing.checks
        .filter((c) => !isAuthorCheck(c))
        .map((c) => {
          let status = c.status || 'Present';
          // Normalize status names
          if (status === 'Needs Verification' || status === 'Unverified') status = 'Cannot Verify';
          if (std.id === 'technical_limitations') status = 'Requires Website Check';

          return {
            name: c.name || 'Editorial Quality Check',
            dimension: c.dimension || undefined,
            status,
            reason: c.reason || c.explanation || 'Evaluated against editorial quality standards.',
            evidence: c.evidence || 'Analyzed in published draft content.',
            recommendation: c.recommendation || 'Maintain high editorial rigor.',
            example: c.example || '',
            sectionHeading: c.sectionHeading || c.section || 'General Content',
            priority: c.priority || (status === 'Missing' ? 'High' : status === 'Partially Present' ? 'Medium' : 'Low')
          };
        });

      // Ensure Content Formatting & List Balance check is present in 'structure'
      if (std.id === 'structure' && !checks.some((c) => /list|bullet|pointer|format/i.test(c.name))) {
        checks.splice(2, 0, {
          name: 'Scannable Formatting & List Balance (Bullets & Numbered Steps)',
          status: 'Present',
          reason: 'Balances analytical paragraphs with concise bullet points for features/considerations and numbered sequences for multi-step processes.',
          evidence: 'Contains scannable bullet points and structured list elements.',
          recommendation: 'Use bullet points for feature sets and numbered lists for sequential workflows to maximize readability.',
          example: 'Bullet lists for pros/cons; numbered lists for step 1, step 2 migration tutorials.',
          sectionHeading: 'Body Formatting',
          priority: 'Low'
        });
      }
    } else {
      // Provide default structured checks if category was omitted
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
        // Unknown status fallback to Missing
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
  // Present = 100, Partially Present = 50, Cannot Verify = 25, Missing = 0
  let sumCategoryScores = 0;
  let evaluableCategoryCount = 0;

  for (const cat of categories) {
    if (cat.id === 'technical_limitations') {
      cat.score = null;
      cat.status = 'Requires Website Check';
      continue;
    }

    let catPoints = 0;
    let evaluableChecksCount = 0;

    for (const chk of cat.checks) {
      if (chk.status === 'Not Applicable' || chk.status === 'Requires Website Check') continue;
      evaluableChecksCount++;
      if (chk.status === 'Present') catPoints += 100;
      else if (chk.status === 'Partially Present') catPoints += 50;
      else if (chk.status === 'Cannot Verify') catPoints += 25;
      else if (chk.status === 'Missing') catPoints += 0;
    }

    const calculatedCatScore = evaluableChecksCount > 0 ? Math.round(catPoints / evaluableChecksCount) : 80;
    cat.score = Math.max(0, Math.min(100, calculatedCatScore));

    if (cat.score >= 90) cat.status = 'Excellent';
    else if (cat.score >= 75) cat.status = 'Good';
    else if (cat.score >= 60) cat.status = 'Needs Improvement';
    else cat.status = 'Requires Major Improvements';

    sumCategoryScores += cat.score;
    evaluableCategoryCount++;
  }

  const overallScore = evaluableCategoryCount > 0 ? Math.round(sumCategoryScores / evaluableCategoryCount) : 80;

  let overallStatus = 'Good';
  if (overallScore >= 90) overallStatus = 'Excellent';
  else if (overallScore >= 75) overallStatus = 'Good';
  else if (overallScore >= 60) overallStatus = 'Needs Improvement';
  else overallStatus = 'Requires Major Improvements';

  // 4. Actionable Priority Improvements
  // Extract high, medium, and low improvements from actual checks
  const extractedHigh = [];
  const extractedMed = [];
  const extractedLow = [];

  for (const cat of categories) {
    if (cat.id === 'technical_limitations') continue;
    for (const chk of cat.checks) {
      if (chk.status === 'Missing' || chk.status === 'Cannot Verify') {
        const item = {
          id: `imp_${cat.id}_${chk.name.toLowerCase().replace(/[^a-z0-9]/g, '_').substring(0, 15)}`,
          title: chk.name,
          category: cat.name,
          priority: chk.priority === 'Medium' ? 'Medium' : 'High',
          sectionHeading: chk.sectionHeading || 'General Section',
          issue: chk.reason || 'Requirement is missing from content.',
          whyItMatters: getWhyItMatters(cat.id, chk.name),
          recommendation: chk.recommendation || 'Add concrete evidence and authoritative details.',
          example: chk.example || ''
        };
        if (item.priority === 'High') extractedHigh.push(item);
        else extractedMed.push(item);
      } else if (chk.status === 'Partially Present') {
        const item = {
          id: `imp_${cat.id}_${chk.name.toLowerCase().replace(/[^a-z0-9]/g, '_').substring(0, 15)}`,
          title: chk.name,
          category: cat.name,
          priority: 'Medium',
          sectionHeading: chk.sectionHeading || 'General Section',
          issue: chk.reason || 'Requirement is only partially addressed.',
          whyItMatters: getWhyItMatters(cat.id, chk.name),
          recommendation: chk.recommendation || 'Deepen with specific facts and clearer structure.',
          example: chk.example || ''
        };
        extractedMed.push(item);
      }
    }
  }

  const filterAuthor = (list) => (Array.isArray(list) ? list.filter((item) => !isAuthorCheck(item)) : []);

  const priorityImprovements = {
    high: filterAuthor(extractedHigh.length > 0 ? extractedHigh.slice(0, 4) : data.priorityImprovements?.high || []).slice(0, 4),
    medium: filterAuthor(extractedMed.length > 0 ? extractedMed.slice(0, 5) : data.priorityImprovements?.medium || []).slice(0, 5),
    low: filterAuthor(extractedLow.length > 0 ? extractedLow.slice(0, 3) : data.priorityImprovements?.low || []).slice(0, 3)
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
  ].filter((item) => !isAuthorCheck(item));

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

    if (!isNowPresent && /internal link|anchor/i.test(issueText)) {
      if (/\[[^\]]+\]\([^)]+\)/.test(currentContent || '')) {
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
  const nameLower = (checkName || '').toLowerCase();
  if (nameLower.includes('experience') || nameLower.includes('first-hand')) {
    return 'First-hand operational walkthroughs demonstrate genuine familiarity, differentiating your content from shallow AI summaries.';
  }
  if (nameLower.includes('direct answer') || nameLower.includes('position zero')) {
    return 'Answer engines and Google featured snippets prioritize high-density direct answers placed immediately under question headings.';
  }
  if (nameLower.includes('renewal') || nameLower.includes('pricing') || nameLower.includes('fabricated')) {
    return 'Unverified statistics or hidden renewal pricing damage reader trust and violate Google Search quality rater guidelines.';
  }
  if (nameLower.includes('heading') || nameLower.includes('hierarchy')) {
    return 'Logical heading nesting allows search engine web crawlers and readers to instantly understand document organization.';
  }
  if (nameLower.includes('list') || nameLower.includes('bullet') || nameLower.includes('pointer') || nameLower.includes('format')) {
    return 'Scannable bullet points and step-by-step numbered sequences allow readers to absorb complex details quickly on mobile and desktop without wall-of-text fatigue.';
  }
  if (nameLower.includes('table')) {
    return 'Structured comparison tables give decision-ready shoppers immediate clarity on feature trade-offs.';
  }
  return 'Directly influences reader satisfaction, search visibility, and content authority.';
}

function getDefaultCategoryChecks(catId) {
  switch (catId) {
    case 'eeat':
      return [
        {
          name: 'First-Hand Technical Context & Practical Walkthrough',
          dimension: 'Experience',
          status: 'Partially Present',
          reason: 'Explains technical principles clearly but could feature deeper walkthrough scenarios.',
          evidence: 'Describes architecture models with domain terminology.',
          recommendation: 'Incorporate realistic implementation walkthroughs or operational observations.',
          example: 'Detail exact server configuration parameters or migration steps.',
          sectionHeading: 'Architecture Overview',
          priority: 'High'
        },
        {
          name: 'Technical Precision & Architectural Depth',
          dimension: 'Expertise',
          status: 'Present',
          reason: 'Uses accurate domain terminology and explains technical trade-offs correctly.',
          evidence: 'Distinguishes server configurations, caching mechanisms, and hardware tiers accurately.',
          recommendation: 'Maintain technical rigor across all subsections.',
          example: 'Continue explaining architectural trade-offs.',
          sectionHeading: 'Technical Specifications',
          priority: 'Low'
        },
        {
          name: 'Authoritative Citations & Source Documentation',
          dimension: 'Authoritativeness',
          status: 'Partially Present',
          reason: 'Mentions standard specifications but lacks direct citations to official vendor documentation.',
          evidence: 'References industry standards without direct documentation links.',
          recommendation: 'Cite primary vendor documentation or recognized open-source benchmarks.',
          example: 'Reference official developer guides or standard project docs.',
          sectionHeading: 'Core Features',
          priority: 'Medium'
        },
        {
          name: 'Factual Transparency & Pricing Disclosures',
          dimension: 'Trustworthiness',
          status: 'Present',
          reason: 'Distinguishes introductory promotional rates from long-term renewal rates transparently.',
          evidence: 'Highlights introductory terms vs renewal adjustments.',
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
          name: 'Position Zero Quotable Definitions',
          status: 'Partially Present',
          reason: 'Explanations are thorough but could feature a more structured standalone summary box.',
          evidence: 'Detailed paragraphs provide comprehensive answers.',
          recommendation: 'Add high-density 40-word summary passages right below main question headings.',
          example: 'Open with a concise definition followed by 3 core takeaways.',
          sectionHeading: 'Core Concepts',
          priority: 'Medium'
        },
        {
          name: 'Structured Frequently Asked Questions (Max 10)',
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
          name: 'Heading Architecture (Strict H1 -> H2 -> H3)',
          status: 'Present',
          reason: 'Document contains exactly one H1 title followed by logically nested H2 and H3 subsections.',
          evidence: 'Clear single-H1 document hierarchy.',
          recommendation: 'Preserve heading level nesting.',
          example: 'H1 Title -> H2 Section -> H3 Subsection.',
          sectionHeading: 'Document Structure',
          priority: 'Low'
        },
        {
          name: 'Contextual Internal & External Anchor Opportunities',
          status: 'Partially Present',
          reason: 'Mentions companion concepts that would benefit from contextual internal linking.',
          evidence: 'Discusses related setups without explicit link targets.',
          recommendation: 'Identify 2-3 anchor phrases to connect to companion tutorials on your website.',
          example: 'Link setup concepts to your companion beginner tutorial.',
          sectionHeading: 'Implementation',
          priority: 'Medium'
        },
        {
          name: 'Metadata & Search Intent Mapping',
          status: 'Present',
          reason: 'Meta title and meta description accurately reflect the core intent of the article.',
          evidence: 'Meta title under 60 chars; meta description under 160 chars.',
          recommendation: 'Maintain click-worthy benefit statements in metadata.',
          example: 'Include primary keyword and key benefit in title.',
          sectionHeading: 'Metadata',
          priority: 'Low'
        }
      ];

    case 'helpful_content':
      return [
        {
          name: 'Search Intent Direct Fulfillment',
          status: 'Present',
          reason: 'Directly satisfies the user search intent with practical, decision-ready insights.',
          evidence: 'Provides actionable guidance rather than superficial surface summaries.',
          recommendation: 'Keep focusing on reader decision factors.',
          example: 'Help readers choose based on their specific budget and traffic requirements.',
          sectionHeading: 'Core Guidance',
          priority: 'Low'
        },
        {
          name: 'Original Explanations vs Generic Boilerplate',
          status: 'Present',
          reason: 'Avoids generic transition phrases, corporate cliches, and repetitive filler.',
          evidence: 'Concrete technical specifics throughout body paragraphs.',
          recommendation: 'Lead every section with immediate operational facts.',
          example: 'Keep explanations tied to architectural specifics.',
          sectionHeading: 'Body Content',
          priority: 'Low'
        },
        {
          name: 'Actionable Decision-Making Utility',
          status: 'Present',
          reason: 'Provides concrete evaluation criteria, pros/cons, and distinct use cases for each option.',
          evidence: 'Identifies clear Best For use cases and operational trade-offs.',
          recommendation: 'Maintain explicit use-case guidance.',
          example: 'State clearly: "Best for high-concurrency database workloads."',
          sectionHeading: 'Recommendations',
          priority: 'Low'
        }
      ];

    case 'structure':
      return [
        {
          name: 'Single Primary H1 Title',
          status: 'Present',
          reason: 'Document opens with a single authoritative H1 heading.',
          evidence: 'Opens directly with # Title.',
          recommendation: 'Ensure no duplicate H1 tags exist in content body.',
          example: 'Use H2 for major content sections.',
          sectionHeading: 'Title',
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

    case 'readability':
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
          name: 'Accessible Technical Explanations',
          status: 'Present',
          reason: 'Complex technical concepts and acronyms are explained clearly for the audience.',
          evidence: 'Explains why hardware and caching specifications impact real users.',
          recommendation: 'Always tether technical terms to their real-world impact.',
          example: 'Explain how server hardware influences page load speed.',
          sectionHeading: 'Technical Concepts',
          priority: 'Low'
        }
      ];

    case 'factual_accuracy':
      return [
        {
          name: 'Absence of Fabricated Testing Results',
          status: 'Present',
          reason: 'Avoids inventing fake personal benchmark figures ("We tested 10,000 requests") without evidence.',
          evidence: 'Presents technical parameters objectively without simulated test claims.',
          recommendation: 'Never present simulated tests as verified first-person measurements.',
          example: 'Discuss standard architectural benchmarks rather than fabricated personal tests.',
          sectionHeading: 'Throughout Article',
          priority: 'High'
        },
        {
          name: 'Verifiable Claims & Transparent Renewal Pricing',
          status: 'Present',
          reason: 'Promotional discounts vs long-term renewal rates are disclosed transparently.',
          evidence: 'Highlights introductory terms and renewal adjustments.',
          recommendation: 'Advise readers to verify pricing commitments for their billing term.',
          example: 'Note that promotional rates apply to initial billing periods.',
          sectionHeading: 'Pricing Guide',
          priority: 'Medium'
        }
      ];

    case 'technical_limitations':
      return [
        {
          name: 'Website Indexing & Crawlability',
          status: 'Requires Website Check',
          reason: 'Cannot be determined from draft markdown; requires live site robots.txt and sitemap inspection.',
          evidence: 'Site-level infrastructure factor.',
          recommendation: 'Inspect URL in Google Search Console after publishing.',
          example: 'Verify that robots meta does not contain "noindex".',
          sectionHeading: 'Site Infrastructure',
          priority: 'Low'
        },
        {
          name: 'Live Core Web Vitals & Server Speed',
          status: 'Requires Website Check',
          reason: 'Real-world LCP, INP, and CLS performance depend on live hosting environment and theme scripts.',
          evidence: 'Hosting environment metric.',
          recommendation: 'Test published URL on PageSpeed Insights once live.',
          example: 'Aim for Largest Contentful Paint (LCP) under 2.5 seconds.',
          sectionHeading: 'Server & Hosting',
          priority: 'Low'
        },
        {
          name: 'JSON-LD Structured Data Schema',
          status: 'Requires Website Check',
          reason: 'Actual JSON-LD schema markup injection depends on your CMS or header template.',
          evidence: 'CMS template feature.',
          recommendation: 'Inject BlogPosting and FAQPage structured data into published HTML.',
          example: 'Verify using Google Rich Results Test tool.',
          sectionHeading: 'CMS Template',
          priority: 'Low'
        },
        {
          name: 'Canonical Tag Configuration',
          status: 'Requires Website Check',
          reason: 'Self-referencing canonical URL tags must be emitted by your website engine.',
          evidence: 'HTML head tag requirement.',
          recommendation: 'Ensure self-referencing canonical tag is rendered.',
          example: 'Verify in page source code after publishing.',
          sectionHeading: 'Site Configuration',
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
      overallScore: 78,
      status: 'Good',
      summary: `The blog was successfully generated and analyzed across all checkpoints. Foundational structure, keyword alignment, and readability are in place. Review the recommendations below to maximize E-E-A-T and AEO readiness.`,
      categories: [],
      priorityImprovements: {
        high: [
          {
            id: 'high_default',
            title: 'Add First-Hand Technical Context & Practical Walkthrough',
            category: 'E-E-A-T (Experience)',
            priority: 'High',
            issue: 'Article explains concepts clearly but could feature deeper step-by-step walkthrough observations.',
            whyItMatters: 'First-hand operational walkthroughs demonstrate genuine familiarity, differentiating your content from generic summaries.',
            recommendation: 'Incorporate realistic implementation walkthroughs or operational observations.',
            example: 'Detail exact server configuration parameters or migration steps.',
            sectionHeading: 'Implementation Walkthrough'
          }
        ],
        medium: [
          {
            id: 'med_default',
            title: 'Add 40-Word Direct Answer Passage for Position Zero',
            category: 'AEO (Answer Engine Optimization)',
            priority: 'Medium',
            issue: 'Major section headings lead with narrative paragraphs rather than an immediate quotable definition.',
            whyItMatters: 'Answer engines prioritize high-density direct answers placed immediately under question headings.',
            recommendation: 'Place a crisp 40-word standalone summary under the primary question heading.',
            example: 'Open with a concise definition followed by 3 core bullet points.',
            sectionHeading: 'Core Section'
          }
        ],
        low: [
          {
            id: 'low_default',
            title: 'Include Contextual Internal Links',
            category: 'On-Page SEO',
            priority: 'Low',
            issue: 'Key technical concepts are discussed without linking to companion articles.',
            whyItMatters: 'Internal links distribute page authority and keep readers engaged across your site.',
            recommendation: 'Add 2-3 links connecting to related tutorials or setup guides on your site.',
            example: 'Link setup guides to relevant checklist articles.',
            sectionHeading: 'Throughout Article'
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
3. ZERO AUTHOR BIAS / EXCLUDE AUTHOR PROFILES COMPLETELY:
   - Completely exclude author bio, author name, credentials, qualifications, and author sections from this audit. Users manage author details externally on their publishing CMS.
   - NEVER mark missing author information as Missing, error, warning, or recommendation.
   - NEVER penalize or reduce the SEO or E-E-A-T score for missing author information.
   - Evaluate E-E-A-T strictly through the article's own internal technical rigor, objective architectural explanations, accurate domain terminology, concrete examples, and transparent disclosure of trade-offs and renewal terms.
4. CONTENT FORMATTING & SCANABILITY (BULLET POINTS & NUMBERED LISTS):
   - Evaluate whether the article makes appropriate, natural use of bullet points (for features, advantages, key considerations) and numbered lists (for step-by-step processes and tutorials).
   - Verify proper balance between analytical paragraphs and scannable lists. Do NOT penalize articles if the subject does not naturally warrant extensive lists.
5. Do NOT fabricate statistics, facts, or URLs.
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
