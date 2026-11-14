import { aiService } from '../services/ai.service.js';
import { v4 as uuidv4 } from 'uuid';

export const generateBlogController = async (req, res, next) => {
  try {
    const payload = req.body;
    // Generate full blog via modular AI service (stateless)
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

    res.status(201).json({
      success: true,
      data: blog
    });
  } catch (err) {
    next(err);
  }
};
