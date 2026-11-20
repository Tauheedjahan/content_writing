import { aiService } from '../services/ai.service.js';
import { geminiService, redactSensitiveInfo, formatUserFriendlyError } from '../services/gemini.service.js';
import { sanitizeBlogMarkdown } from '../utils/sanitizer.js';
import { v4 as uuidv4 } from 'uuid';

// In-flight request tracker to prevent duplicate concurrent generation requests
const activeGenerations = new Map();

/**
 * Primary Gemini Blog Generation Controller
 * Stateless, high-speed, direct connection to Gemini API.
 */
export const generateGeminiBlogController = async (req, res) => {
  const startTime = Date.now();
  const payload = req.body || {};
  const { topic = '', primaryKeyword = '', mode = 'full' } = payload;
  const safeTopic = redactSensitiveInfo(topic).trim();
  const safeKeyword = redactSensitiveInfo(primaryKeyword).trim();
  console.log(`[Blog Generation Request] mode="${mode}", topic="${safeTopic}", primaryKeyword="${safeKeyword}"`);

  // Validate required inputs
  if (!safeTopic) {
    return res.status(400).json({
      error: 'Validation Error',
      message: 'Blog topic is required.',
      code: 'INVALID_TOPIC',
      statusCode: 400
    });
  }

  if (!safeKeyword && mode !== 'analyze' && mode !== 'improve-section') {
    return res.status(400).json({
      error: 'Validation Error',
      message: 'Primary keyword is required.',
      code: 'INVALID_KEYWORD',
      statusCode: 400
    });
  }

  // Prevent duplicate concurrent generation requests
  const reqKey = `${mode}:${safeTopic.toLowerCase()}:${safeKeyword.toLowerCase()}`;
  if (activeGenerations.has(reqKey)) {
    const existing = activeGenerations.get(reqKey);
    if (Date.now() - existing.timestamp < 60000) {
      console.warn(`[Blog Generation Duplicate] Request already in progress for key: "${reqKey}"`);
      return res.status(429).json({
        error: 'Duplicate Request',
        message: 'A blog generation request for this topic is already being processed. Please wait for it to finish.',
        code: 'DUPLICATE_REQUEST',
        statusCode: 429
      });
    }
  }

  activeGenerations.set(reqKey, { timestamp: Date.now() });

  try {
    if (payload.mode === 'outline') {
      const outline = await geminiService.generateOutline(payload);
      console.log(`[Blog Generation Success] Outline created in ${Date.now() - startTime}ms`);
      return res.status(200).json({
        success: true,
        data: outline
      });
    }

    if (payload.mode === 'analyze') {
      const audit = await geminiService.analyzeBlog(payload);
      console.log(`[Blog Generation Success] Blog audit completed in ${Date.now() - startTime}ms`);
      return res.status(200).json({
        success: true,
        data: audit
      });
    }

    if (payload.mode === 'improve-section') {
      const fix = await geminiService.improveSection(payload);
      console.log(`[Blog Generation Success] Section improved in ${Date.now() - startTime}ms`);
      return res.status(200).json({
        success: true,
        data: fix
      });
    }

    const blog = await geminiService.generateBlog(payload);
    console.log(`[Blog Generation Success] Full article generated in ${Date.now() - startTime}ms: "${blog.title}" (${blog.word_count} words)`);
    return res.status(200).json({
      success: true,
      data: blog
    });
  } catch (err) {
    // If Gemini key is not configured, seamlessly fallback to high-fidelity editorial fallback engine
    if ((err.status === 503 || err.status === 500) && (!process.env.GEMINI_API_KEY && !process.env.GOOGLE_API_KEY)) {
      console.warn('[Blog Controller] Gemini key not present; seamlessly delegating to fallback engine...');
      try {
        return await generateBlogController(req, res);
      } catch (openAiErr) {
        console.error('[Fallback Engine Error]:', openAiErr);
      }
    }

    const statusCode = err.status || err.statusCode || (err.message && err.message.includes('API key') ? 401 : 502);
    const formatted = formatUserFriendlyError(err.message, statusCode);

    console.error(`[Blog Generation Failure] HTTP ${formatted.statusCode} (${Date.now() - startTime}ms) - ${redactSensitiveInfo(err.message)}`, {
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
  } finally {
    activeGenerations.delete(reqKey);
  }
};

export const generateBlogController = async (req, res, next) => {
  try {
    const payload = req.body || {};
    const trimmedTopic = (payload.topic || '').trim();
    const trimmedKeyword = (payload.primaryKeyword || '').trim();

    if (!trimmedTopic) {
      return res.status(400).json({
        error: 'Validation Error',
        message: 'Blog topic is required.',
        code: 'INVALID_TOPIC',
        statusCode: 400
      });
    }

    if (!trimmedKeyword) {
      return res.status(400).json({
        error: 'Validation Error',
        message: 'Primary keyword is required.',
        code: 'INVALID_KEYWORD',
        statusCode: 400
      });
    }

    // Prioritize Gemini when GEMINI_API_KEY is configured
    if (process.env.GEMINI_API_KEY) {
      const blog = await geminiService.generateBlog(payload);
      return res.status(200).json({
        success: true,
        data: blog
      });
    }

    // Fallback to legacy aiService (OpenAI / Simulation)
    const generated = await aiService.generateBlog(payload);

    const rawMarkdown = generated.contentMarkdown || generated.content_markdown || '';
    const finalTitle = generated.title || payload.topic;
    const finalContent = sanitizeBlogMarkdown(rawMarkdown, finalTitle, generated.faqs || []);

    const blog = {
      id: uuidv4(),
      title: finalTitle,
      slug: generated.slug || payload.topic.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, ''),
      primary_keyword: payload.primaryKeyword,
      secondary_keywords: payload.secondaryKeywords || [],
      search_intent: payload.searchIntent || 'Informational',
      desired_word_count: payload.desiredWordCount || '1,000–1,500',
      target_audience: payload.targetAudience || '',
      target_country: payload.targetCountry || '',
      writing_tone: payload.writingTone || 'Professional',
      blog_type: payload.blogType || 'Informational article',
      current_status: 'Generated',
      meta_title: generated.metaTitle || `${payload.topic} | Complete Guide`,
      meta_description: generated.metaDescription || `Learn all about ${payload.primaryKeyword} in this comprehensive article.`,
      quick_answer: generated.quickAnswer || generated.quick_answer || `Direct summary answering ${payload.primaryKeyword} concisely in 40-60 words.`,
      content_markdown: finalContent,
      original_content: finalContent,
      current_content: finalContent,
      humanized_content: null,
      word_count: finalContent.split(/\s+/).filter(Boolean).length,
      faqs: generated.faqs || [],
      outline: generated.outline || [],
      eeat_signals: generated.eeatSignals || [],
      keyword_metrics: generated.keywordMetrics || null,
      created_at: new Date().toISOString()
    };

    return res.status(201).json({
      success: true,
      data: blog
    });
  } catch (err) {
    next(err);
  }
};
