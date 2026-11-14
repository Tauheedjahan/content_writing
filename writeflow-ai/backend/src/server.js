import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import rateLimit from 'express-rate-limit';
import dotenv from 'dotenv';

import blogRoutes from './routes/blog.routes.js';
import { authMiddleware } from './middleware/auth.js';
import { errorHandler } from './middleware/errorHandler.js';
import { isOpenAIConfigured } from './config/openai.js';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 5000;
const FRONTEND_URL = process.env.FRONTEND_URL || 'http://localhost:5173';

// Security Headers
app.use(helmet({
  crossOriginResourcePolicy: false
}));

// CORS
app.use(cors({
  origin: [FRONTEND_URL, 'http://localhost:5173', 'http://127.0.0.1:5173'],
  credentials: true
}));

// Logging
app.use(morgan('dev'));

// Body Parser
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Rate Limiting
const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 300,
  message: { error: 'Too many requests', message: 'Rate limit exceeded. Please try again shortly.' }
});
app.use('/api/', apiLimiter);

// Auth injection (Stateless session)
app.use(authMiddleware);

// Health check & System Status
app.get('/api/health', (req, res) => {
  res.json({
    status: 'healthy',
    product: 'WriteFlow AI Stateless Backend',
    mode: 'zero-retention (no database storage)',
    version: '2.0.0',
    integrations: {
      openai: isOpenAIConfigured ? 'connected' : 'simulation-mode'
    },
    timestamp: new Date().toISOString()
  });
});

// Mount Stateless Routes
app.use('/api', blogRoutes);

// 404 Handler
app.use((req, res) => {
  res.status(404).json({ error: 'Not Found', message: `Route ${req.originalUrl} does not exist.` });
});

// Central Error Handler
app.use(errorHandler);

// Start Server
app.listen(PORT, () => {
  console.log(`===============================================`);
  console.log(`🚀 WriteFlow AI Stateless Engine active on port ${PORT}`);
  console.log(`📡 Health Check: http://localhost:${PORT}/api/health`);
  console.log(`🔒 Data Storage: Disabled (Zero-retention / ephemeral)`);
  console.log(`🔑 OpenAI Status: ${isOpenAIConfigured ? '✅ Connected' : 'ℹ️ Simulation/Fallback Engine'}`);
  console.log(`===============================================`);
});

export default app;
