import { humanizeService } from '../services/humanize.service.js';

export const humanizeContentController = async (req, res, next) => {
  try {
    const result = await humanizeService.humanizeExternal(req.body);
    res.json({
      success: true,
      data: result
    });
  } catch (err) {
    next(err);
  }
};
