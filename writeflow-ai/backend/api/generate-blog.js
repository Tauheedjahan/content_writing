import { geminiService } from '../src/services/gemini.service.js';

export default async function handler(req, res) {
  // CORS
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

    if (body && body.mode === 'outline') {
      const outline = await geminiService.generateOutline(body);
      return res.status(200).json({
        success: true,
        data: outline
      });
    }

    if (body && body.mode === 'analyze') {
      const audit = await geminiService.analyzeBlog(body);
      return res.status(200).json({
        success: true,
        data: audit
      });
    }

    if (body && body.mode === 'improve-section') {
      const fix = await geminiService.improveSection(body);
      return res.status(200).json({
        success: true,
        data: fix
      });
    }

    const blog = await geminiService.generateBlog(body);
    return res.status(200).json({
      success: true,
      data: blog
    });
  } catch (err) {
    console.error('Serverless generate-blog error:', err);
    return res.status(err.status || 500).json({
      error: err.name || 'Generation Error',
      message: err.message || 'Failed to generate blog article.'
    });
  }
}
