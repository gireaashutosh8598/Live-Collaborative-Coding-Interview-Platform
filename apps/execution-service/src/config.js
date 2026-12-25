const dotenv = require('dotenv');

dotenv.config();

function getConfig(env = process.env) {
  return {
    nodeEnv: env.NODE_ENV || 'development',
    port: Number(env.EXECUTION_SERVICE_PORT || 4001),
    serviceToken: env.EXECUTION_SERVICE_TOKEN || 'local-development-token-change-me',
    timeoutMs: Number(env.EXECUTION_TIMEOUT_MS || 5000),
    maxOutputBytes: Number(env.EXECUTION_MAX_OUTPUT_BYTES || 65536),
    maxSourceBytes: Number(env.EXECUTION_MAX_SOURCE_BYTES || 200000),
    maxInputBytes: Number(env.EXECUTION_MAX_INPUT_BYTES || 32768),
    images: {
      javascript: env.EXECUTION_JS_IMAGE || 'node:22-alpine',
      cpp: env.EXECUTION_CPP_IMAGE || 'gcc:14'
    }
  };
}

module.exports = { getConfig };
