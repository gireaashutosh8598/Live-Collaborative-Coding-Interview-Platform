const cors = require('cors');
const express = require('express');
const rateLimit = require('express-rate-limit');
const helmet = require('helmet');

const { User: DefaultUser } = require('./models/User');
const { InterviewRoom: DefaultInterviewRoom } = require('./models/InterviewRoom');
const { InterviewProblem: DefaultInterviewProblem } = require('./models/InterviewProblem');
const { ExecutionRecord: DefaultExecutionRecord } = require('./models/ExecutionRecord');
const { InterviewNote: DefaultInterviewNote } = require('./models/InterviewNote');
const { InterviewSession: DefaultInterviewSession } = require('./models/InterviewSession');
const { createAuthRouter } = require('./routes/authRoutes');
const { createProblemRouter } = require('./routes/problemRoutes');
const { createRoomRouter } = require('./routes/roomRoutes');

function createApp(config, {
  User = DefaultUser,
  Room = DefaultInterviewRoom,
  Problem = DefaultInterviewProblem,
  ExecutionRecord = DefaultExecutionRecord,
  Note = DefaultInterviewNote,
  Session = DefaultInterviewSession,
  executionClient
} = {}) {
  const app = express();

  app.locals.databaseReady = false;

  app.disable('x-powered-by');
  app.use(helmet());
  app.use(cors({ origin: config.clientOrigin, credentials: true }));
  app.use(express.json({ limit: config.jsonBodyLimit }));
  app.use(rateLimit({
    windowMs: 60 * 1000,
    limit: 120,
    standardHeaders: 'draft-8',
    legacyHeaders: false
  }));

  app.get('/health', (_request, response) => {
    response.json({
      status: 'ok',
      service: 'api',
      environment: config.nodeEnv
    });
  });

  app.get('/ready', (_request, response) => {
    if (!app.locals.databaseReady) {
      return response.status(503).json({ status: 'not_ready', service: 'api' });
    }

    return response.json({ status: 'ready', service: 'api' });
  });

  app.use('/api/v1/auth', createAuthRouter({
    User,
    jwtSecret: config.jwtAccessSecret,
    allowInterviewerRegistration: config.allowInterviewerRegistration
  }));

  app.use('/api/v1/rooms', createRoomRouter({
    Room,
    Problem,
    ExecutionRecord,
    Note,
    Session,
    executionClient,
    jwtSecret: config.jwtAccessSecret,
    clientOrigin: config.clientOrigin,
    config
  }));

  app.use('/api/v1/problems', createProblemRouter({
    Problem,
    jwtSecret: config.jwtAccessSecret
  }));

  app.use((_request, response) => {
    response.status(404).json({ error: 'Route not found' });
  });

  app.use((error, _request, response, _next) => {
    console.error(error);
    response.status(500).json({ error: 'Internal server error' });
  });

  return app;
}

module.exports = { createApp };
