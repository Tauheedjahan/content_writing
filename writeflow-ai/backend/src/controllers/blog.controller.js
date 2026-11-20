import { aiService } from '../services/ai.service.js';
import { geminiService } from '../services/gemini.service.js';
import { v4 as uuidv4 } from 'uuid';

/**
 * Primary Gemini Blog Generation Controller
 * Stateless, high-speed, direct connection to Gemini API.
 */
export const generateGeminiBlogController = async (req, res) => {
  try {
    const payload = req.body || {};
    if (payload.mode === 'outline') {
      const outline = await geminiService.generateOutline(payload);
      return res.status(200).json({
        success: true,
        data: outline
      });
    }

    if (payload.mode === 'analyze') {
      const audit = await geminiService.analyzeBlog(payload);
      return res.status(200).json({
        success: true,
        data: audit
      });
    }

    if (payload.mode === 'improve-section') {
      const fix = await geminiService.improveSection(payload);
      return res.status(200).json({
        success: true,
        data: fix
      });
    }

    const blog = await geminiService.generateBlog(payload);
    return res.status(200).json({
      success: true,
      data: blog
    });
  } catch (err) {
    console.error('Gemini Blog Generation Error:', err);
    return res.status(err.status || 500).json({
      error: err.name || 'Generation Error',
      message: err.message || 'Failed to generate blog article via Gemini.'
    });
  }
};

export const generateBlogController = async (req, res, next) => {
  try {
    const payload = req.body;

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

    const blog = {
      id: uuidv4(),
      title: generated.title || payload.topic,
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
      original_content: generated.contentMarkdown,
      current_content: generated.contentMarkdown,
      humanized_content: null,
      word_count: generated.estimatedWordCount || (generated.contentMarkdown || '').split(/\s+/).filter(Boolean).length,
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
