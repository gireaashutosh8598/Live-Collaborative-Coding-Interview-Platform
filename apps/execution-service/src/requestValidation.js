const { z } = require('zod');

function createExecutionSchema(config) {
  return z.object({
    language: z.enum(['javascript', 'cpp']),
    source: z.string().min(1).max(config.maxSourceBytes),
    testCases: z.array(z.object({
      id: z.string().min(1).max(80),
      input: z.string().max(config.maxInputBytes),
      expectedOutput: z.string().max(config.maxOutputBytes)
    })).min(1).max(20)
  });
}

module.exports = { createExecutionSchema };
