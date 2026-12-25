const { verifyAccessToken } = require('../services/authService');

function requireAuth({ jwtSecret }) {
  return (request, response, next) => {
    const header = request.get('authorization') || '';
    const [scheme, token] = header.split(' ');

    if (scheme !== 'Bearer' || !token) {
      return response.status(401).json({ error: 'Authentication required' });
    }

    try {
      request.auth = verifyAccessToken(token, jwtSecret);
      return next();
    } catch (_error) {
      return response.status(401).json({ error: 'Invalid or expired token' });
    }
  };
}

function requireRole(...allowedRoles) {
  return (request, response, next) => {
    if (!request.auth || !allowedRoles.includes(request.auth.role)) {
      return response.status(403).json({ error: 'Insufficient permissions' });
    }

    return next();
  };
}

module.exports = { requireAuth, requireRole };
