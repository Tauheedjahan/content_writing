import { auditService } from '../services/audit.service.js';

export const analyzeContentController = async (req, res, next) => {
  try {
    const result = await auditService.analyzeContent(req.body);
    res.json({
      success: true,
      data: result
    });
  } catch (err) {
    next(err);
  }
};
