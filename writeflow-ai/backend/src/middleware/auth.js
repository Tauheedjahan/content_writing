import { supabase, isSupabaseConfigured } from '../config/supabase.js';

export const authMiddleware = async (req, res, next) => {
  const authHeader = req.headers.authorization;

  if (authHeader && authHeader.startsWith('Bearer ') && isSupabaseConfigured) {
    const token = authHeader.split(' ')[1];
    try {
      const { data: { user }, error } = await supabase.auth.getUser(token);
      if (!error && user) {
        req.user = user;
        return next();
      }
    } catch (err) {
      console.warn('Auth token verification error:', err.message);
    }
  }

  // Fallback default user for developer usability and local development
  req.user = {
    id: 'default-user',
    email: 'creator@writeflow.ai',
    role: 'authenticated'
  };

  next();
};

