const express = require('express');
const { z } = require('zod');

const {
  comparePassword,
  createAccessToken,
  hashPassword,
  normalizeEmail,
  toPublicUser
} = require('../services/authService');
const { requireAuth } = require('../middleware/auth');

const registerSchema = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.string().trim().email().max(254),
  password: z.string().min(8).max(72),
  role: z.enum(['candidate', 'interviewer']).default('candidate')
});

const loginSchema = z.object({
  email: z.string().trim().email().max(254),
  password: z.string().min(1).max(72)
});

function validationError(response, result) {
  return response.status(400).json({
    error: 'Invalid request',
    details: result.error.flatten().fieldErrors
  });
}

function createAuthRouter({ User, jwtSecret, allowInterviewerRegistration = false }) {
  const router = express.Router();

  router.post('/register', async (request, response, next) => {
    try {
      const result = registerSchema.safeParse(request.body);
      if (!result.success) {
        return validationError(response, result);
      }

      const { name, password, role } = result.data;
      const email = normalizeEmail(result.data.email);

      if (role === 'interviewer' && !allowInterviewerRegistration) {
        return response.status(403).json({
          error: 'Interviewer accounts require an approved invitation'
        });
      }

      const existingUser = await User.findOne({ email });
      if (existingUser) {
        return response.status(409).json({ error: 'Email is already registered' });
      }

      const user = await User.create({
        name,
        email,
        passwordHash: await hashPassword(password),
        role
      });

      return response.status(201).json({
        user: toPublicUser(user),
        accessToken: createAccessToken(user, jwtSecret)
      });
    } catch (error) {
      return next(error);
    }
  });

  router.post('/login', async (request, response, next) => {
    try {
      const result = loginSchema.safeParse(request.body);
      if (!result.success) {
        return validationError(response, result);
      }

      const email = normalizeEmail(result.data.email);
      const userQuery = User.findOne({ email });
      const user = userQuery && typeof userQuery.select === 'function'
        ? await userQuery.select('+passwordHash')
        : await userQuery;
      const passwordMatches = user
        ? await comparePassword(result.data.password, user.passwordHash)
        : false;

      if (!user || !passwordMatches) {
        return response.status(401).json({ error: 'Invalid email or password' });
      }

      return response.json({
        user: toPublicUser(user),
        accessToken: createAccessToken(user, jwtSecret)
      });
    } catch (error) {
      return next(error);
    }
  });

  router.get('/me', requireAuth({ jwtSecret }), async (request, response, next) => {
    try {
      const user = await User.findById(request.auth.sub);
      if (!user) {
        return response.status(404).json({ error: 'User not found' });
      }

      return response.json({ user: toPublicUser(user) });
    } catch (error) {
      return next(error);
    }
  });

  return router;
}

module.exports = { createAuthRouter };
