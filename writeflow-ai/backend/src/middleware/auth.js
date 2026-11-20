/**
 * Stateless Authentication Middleware
 * Assigns local creator context without external database dependencies.
 */
export const authMiddleware = async (req, res, next) => {
  req.user = {
    id: 'default-user',
    email: 'creator@writeflow.ai',
    role: 'authenticated'
  };

  next();
};
