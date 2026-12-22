const pino = require('pino');

// One JSON object per line, so log tools can search by field (level, req.id, ...)
const logger = pino({
  level: process.env.NODE_ENV === 'test' ? 'silent' : process.env.LOG_LEVEL || 'info',
  timestamp: pino.stdTimeFunctions.isoTime,
  formatters: { level: (label) => ({ level: label }) }, // "info" instead of pino's number 30
});

module.exports = logger;
