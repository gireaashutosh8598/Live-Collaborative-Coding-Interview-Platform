const dotenv = require('dotenv');

dotenv.config();

function getConfig(env = process.env) {
  return {
    nodeEnv: env.NODE_ENV || 'development',
    port: Number(env.PORT || 3001),
    clientOrigin: env.CLIENT_ORIGIN || 'http://localhost:5173',
    mongoUri: env.MONGODB_URI || 'mongodb://127.0.0.1:27017/live_collaborative_coding',
    jwtAccessSecret: env.JWT_ACCESS_SECRET || 'local-development-secret-change-me',
    allowInterviewerRegistration: env.ALLOW_INTERVIEWER_REGISTRATION === 'true',
    executionServiceUrl: env.EXECUTION_SERVICE_URL || 'http://localhost:4001',
    executionServiceToken: env.EXECUTION_SERVICE_TOKEN || 'local-development-token-change-me',
    jsonBodyLimit: env.JSON_BODY_LIMIT || '1mb'
  };
}

module.exports = { getConfig };
