const express = require('express');
const helmet = require('helmet');
const { createExecutionSchema } = require('./requestValidation');

function requireServiceToken(expectedToken) {
  return (request, response, next) => {
    const token = request.get('x-execution-token');
    if (!token || token !== expectedToken) {
      return response.status(401).json({ error: 'Execution service authentication required' });
    }
    return next();
  };
}

function createApp(config, { runner } = {}) {
  const app = express();

  app.disable('x-powered-by');
  app.use(helmet());
  app.use(express.json({ limit: '1mb' }));

  app.get('/health', (_request, response) => {
    response.json({
      status: 'ok',
      service: 'execution-service',
      environment: config.nodeEnv
    });
  });

  app.post('/internal/executions', requireServiceToken(config.serviceToken), async (request, response, next) => {
    try {
      if (!runner) {
        return response.status(503).json({ error: 'Execution runner is not configured' });
      }

      const result = createExecutionSchema(config).safeParse(request.body);
      if (!result.success) {
        return response.status(400).json({
          error: 'Invalid execution request',
          details: result.error.flatten().fieldErrors
        });
      }

      return response.json(await runner.execute(result.data));
    } catch (error) {
      return next(error);
    }
  });

  app.use((_request, response) => {
    response.status(404).json({ error: 'Route not found' });
  });

  app.use((error, _request, response, _next) => {
    console.error(error);
    response.status(500).json({ error: 'Execution service failure' });
  });

  return app;
}

module.exports = { createApp };
