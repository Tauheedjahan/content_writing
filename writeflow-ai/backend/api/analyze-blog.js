import { geminiService } from '../src/services/gemini.service.js';

export default async function handler(req, res) {
  const origin = req.headers.origin || '*';
  res.setHeader('Access-Control-Allow-Origin', origin);
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, PUT, PATCH, POST, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Requested-With, Accept, Origin');

  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }

  if (req.method !== 'POST') {
    return res.status(405).json({
      error: 'Method Not Allowed',
      message: 'Only POST is supported.'
    });
  }

  try {
    let body = req.body;
    if (typeof body === 'string') {
      try {
        body = JSON.parse(body);
      } catch (_) {}
    }

    const audit = await geminiService.analyzeBlog(body);
    return res.status(200).json({
      success: true,
      data: audit
    });
  } catch (err) {
    console.error('Serverless analyze-blog error:', err);
    return res.status(err.status || 500).json({
      error: err.name || 'Analysis Error',
      message: err.message || 'Failed to analyze blog content.'
    });
  }
}
