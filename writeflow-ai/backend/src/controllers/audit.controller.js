import { geminiService } from '../services/gemini.service.js';

export const analyzeContentController = async (req, res, next) => {
  try {
    const payload = req.body || {};
    const result = await geminiService.analyzeBlog(payload);
    return res.status(200).json({
      success: true,
      data: result
    });
  } catch (err) {
    console.error('Audit Analysis Error:', err);
    return res.status(err.status || 500).json({
      error: err.name || 'Analysis Error',
      message: err.message || 'Failed to analyze blog content via Gemini.'
    });
  }
};

export const improveSectionController = async (req, res, next) => {
  try {
    const payload = req.body || {};
    const result = await geminiService.improveSection(payload);
    return res.status(200).json({
      success: true,
      data: result
    });
  } catch (err) {
    console.error('Improve Section Error:', err);
    return res.status(err.status || 500).json({
      error: err.name || 'Improvement Error',
      message: err.message || 'Failed to improve section via Gemini.'
    });
  }
};
