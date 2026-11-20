import express from 'express';
import { generateGeminiBlogController, generateBlogController } from '../controllers/blog.controller.js';
import { humanizeContentController } from '../controllers/humanize.controller.js';
import { analyzeContentController } from '../controllers/audit.controller.js';
import { validateBlogGeneration, validateHumanization } from '../middleware/validate.js';

const router = express.Router();

// 100% Stateless Endpoints (No database storage, no backups, no history)
router.post('/generate-blog', generateGeminiBlogController);
router.post('/blog/generate', generateGeminiBlogController);
router.post('/generate-outline', generateGeminiBlogController);
router.post('/blog/outline', generateGeminiBlogController);
router.post('/blog/humanize', validateHumanization, humanizeContentController);
router.post('/blog/analyze', analyzeContentController);

export default router;
