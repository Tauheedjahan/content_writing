import express from 'express';
import { generateBlogController } from '../controllers/blog.controller.js';
import { humanizeContentController } from '../controllers/humanize.controller.js';
import { analyzeContentController } from '../controllers/audit.controller.js';
import { validateBlogGeneration, validateHumanization } from '../middleware/validate.js';

const router = express.Router();

// 100% Stateless Endpoints (No database storage, no backups, no history)
router.post('/blog/generate', validateBlogGeneration, generateBlogController);
router.post('/blog/humanize', validateHumanization, humanizeContentController);
router.post('/blog/analyze', analyzeContentController);

export default router;
