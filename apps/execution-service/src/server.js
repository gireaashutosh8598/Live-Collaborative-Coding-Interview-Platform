const { createApp } = require('./app');
const { getConfig } = require('./config');
const { DockerRunner } = require('./dockerRunner');

const config = getConfig();
const runner = new DockerRunner({ config });
const app = createApp(config, { runner });

if (require.main === module) {
  app.listen(config.port, () => {
    console.log(`Execution service listening on http://localhost:${config.port}`);
  });
}

module.exports = { app };
