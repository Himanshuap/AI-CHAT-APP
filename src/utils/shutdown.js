const logger = require('../config/logger');

const FORCE_EXIT_MS = 10000; // less than stop_grace_period in docker-compose.yml

// Runs close() when the process is asked to stop: SIGTERM from Docker, SIGINT from Ctrl+C
function onShutdown(close) {
  let stopping = false;

  async function shutdown(signal) {
    if (stopping) return;
    stopping = true;
    logger.info(`${signal} received, shutting down`);

    setTimeout(() => {
      logger.error('Shutdown took too long, forcing exit');
      process.exit(1);
    }, FORCE_EXIT_MS).unref();

    try {
      await close();
      logger.info('Shutdown complete');
      process.exit(0);
    } catch (err) {
      logger.error({ err }, 'Shutdown failed');
      process.exit(1);
    }
  }

  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

module.exports = onShutdown;
