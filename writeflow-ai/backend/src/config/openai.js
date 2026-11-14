import OpenAI from 'openai';
import dotenv from 'dotenv';
dotenv.config();

const apiKey = process.env.OPENAI_API_KEY;

export const isOpenAIConfigured = Boolean(apiKey && apiKey.trim().length > 0);

export const openai = isOpenAIConfigured
  ? new OpenAI({ apiKey })
  : null;

export const DEFAULT_MODEL = process.env.OPENAI_MODEL || 'gpt-4o-mini';

if (!isOpenAIConfigured) {
  console.log('ℹ️ OPENAI_API_KEY not configured. WriteFlow AI will use high-fidelity editorial simulation engine.');
}

