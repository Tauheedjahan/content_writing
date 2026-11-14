/**
 * Request validation middleware
 */

export const validateBlogGeneration = (req, res, next) => {
  const { topic, primaryKeyword } = req.body;

  if (!topic || typeof topic !== 'string' || !topic.trim()) {
    return res.status(400).json({
      error: 'Validation Error',
      message: 'Blog Topic / Heading is required.'
    });
  }

  if (topic.length > 250) {
    return res.status(400).json({
      error: 'Validation Error',
      message: 'Blog topic cannot exceed 250 characters.'
    });
  }

  if (!primaryKeyword || typeof primaryKeyword !== 'string' || !primaryKeyword.trim()) {
    return res.status(400).json({
      error: 'Validation Error',
      message: 'Primary Keyword is required.'
    });
  }

  if (primaryKeyword.length > 100) {
    return res.status(400).json({
      error: 'Validation Error',
      message: 'Primary keyword cannot exceed 100 characters.'
    });
  }

  next();
};

export const validateHumanization = (req, res, next) => {
  const { content } = req.body;

  if (!content || typeof content !== 'string' || !content.trim()) {
    return res.status(400).json({
      error: 'Validation Error',
      message: 'Content is required for humanization.'
    });
  }

  if (content.length > 100000) {
    return res.status(400).json({
      error: 'Validation Error',
      message: 'Content exceeds the maximum permissible limit of 100,000 characters.'
    });
  }

  next();
};

export const validateTemplate = (req, res, next) => {
  const { name } = req.body;

  if (!name || typeof name !== 'string' || !name.trim()) {
    return res.status(400).json({
      error: 'Validation Error',
      message: 'Template name is required.'
    });
  }

  next();
};

