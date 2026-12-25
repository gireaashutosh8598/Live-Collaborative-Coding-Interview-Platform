const http = require('http');
const { Server } = require('socket.io');

const { createApp } = require('./app');
const { getConfig } = require('./config');
const { connectDatabase, disconnectDatabase } = require('./db');
const { registerSocketGateway } = require('./socketGateway');
const { CollaborativeDocument } = require('./models/CollaborativeDocument');
const { InterviewRoom } = require('./models/InterviewRoom');

const config = getConfig();
const app = createApp(config);
const httpServer = http.createServer(app);
const io = new Server(httpServer, {
  cors: {
    origin: config.clientOrigin,
    credentials: true
  }
});

const collaborationGateway = registerSocketGateway(io, {
  Room: InterviewRoom,
  DocumentModel: CollaborativeDocument,
  jwtSecret: config.jwtAccessSecret
});

let databaseRetryTimer;

async function connectDatabaseWithRetry() {
  try {
    await connectDatabase(config.mongoUri);
    app.locals.databaseReady = true;
    console.log('MongoDB connection established');
  } catch (error) {
    app.locals.databaseReady = false;
    console.error(`MongoDB unavailable: ${error.message}`);
    databaseRetryTimer = setTimeout(() => {
      connectDatabaseWithRetry().catch((retryError) => console.error(retryError));
    }, 5000);
    databaseRetryTimer.unref?.();
  }
}

async function startServer() {
  await new Promise((resolve) => {
    httpServer.listen(config.port, resolve);
  });
  console.log(`API listening on http://localhost:${config.port}`);
  connectDatabaseWithRetry().catch((error) => console.error(error));
}

if (require.main === module) {
  startServer().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });

  const shutdown = async (signal) => {
    console.log(`Received ${signal}; shutting down`);
    if (databaseRetryTimer) clearTimeout(databaseRetryTimer);
    await collaborationGateway.close();
    await disconnectDatabase();
    await new Promise((resolve) => httpServer.close(resolve));
  };
  process.once('SIGINT', () => shutdown('SIGINT').catch(console.error));
  process.once('SIGTERM', () => shutdown('SIGTERM').catch(console.error));
}

module.exports = { app, httpServer, io, startServer, collaborationGateway };
