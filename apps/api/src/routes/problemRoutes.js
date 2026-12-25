const express = require('express');
const { z } = require('zod');

const { requireAuth, requireRole } = require('../middleware/auth');
const { serializeProblem } = require('../services/problemService');

const testCaseSchema = z.object({
  input: z.string().max(32768),
  expectedOutput: z.string().max(65536)
});

const problemSchema = z.object({
  title: z.string().trim().min(3).max(160),
  description: z.string().min(1).max(20000),
  difficulty: z.enum(['easy', 'medium', 'hard']),
  supportedLanguages: z.array(z.enum(['javascript', 'cpp'])).min(1),
  constraints: z.array(z.string().max(1000)).max(50).default([]),
  sampleTestCases: z.array(testCaseSchema).max(20).default([]),
  evaluationTestCases: z.array(testCaseSchema).min(1).max(100)
});

function createProblemRouter({ Problem, jwtSecret }) {
  const router = express.Router();
  const authenticated = requireAuth({ jwtSecret });

  router.post('/', authenticated, requireRole('interviewer'), async (request, response, next) => {
    try {
      const result = problemSchema.safeParse(request.body);
      if (!result.success) {
        return response.status(400).json({
          error: 'Invalid problem',
          details: result.error.flatten().fieldErrors
        });
      }

      const problem = await Problem.create({
        ...result.data,
        createdBy: request.auth.sub
      });
      return response.status(201).json({ problem: serializeProblem(problem, { includeEvaluationCases: true }) });
    } catch (error) {
      return next(error);
    }
  });

  router.get('/', authenticated, requireRole('interviewer'), async (request, response, next) => {
    try {
      const query = Problem.find({ createdBy: request.auth.sub });
      const problems = query && typeof query.sort === 'function'
        ? await query.sort({ createdAt: -1 }).limit(100)
        : await query;
      return response.json({ problems: problems.map((problem) => serializeProblem(problem)) });
    } catch (error) {
      return next(error);
    }
  });

  router.get('/:problemId', authenticated, requireRole('interviewer'), async (request, response, next) => {
    try {
      const problem = await Problem.findById(request.params.problemId);
      if (!problem) {
        return response.status(404).json({ error: 'Problem not found' });
      }
      if (String(problem.createdBy) !== String(request.auth.sub)) {
        return response.status(403).json({ error: 'You do not own this problem' });
      }
      return response.json({ problem: serializeProblem(problem) });
    } catch (error) {
      return next(error);
    }
  });

  return router;
}

module.exports = { createProblemRouter };
