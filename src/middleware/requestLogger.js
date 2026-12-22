const { randomUUID } = require('crypto');
const pinoHttp = require('pino-http');
const logger = require('../config/logger');

// Logs one line per request when the response is finished
const requestLogger = pinoHttp({
  logger,
  // The client gets the id too, so a bug report can be matched to its log line
  genReqId: (req, res) => {
    const id = randomUUID();
    res.setHeader('X-Request-Id', id);
    return id;
  },
  // Only these fields. The default also logs the headers, which contain the user's JWT.
  serializers: {
    req: ({ id, method, url }) => ({ id, method, url }),
    res: ({ statusCode }) => ({ statusCode }),
  },
  autoLogging: { ignore: (req) => req.url === '/health' }, // called every few seconds
});

module.exports = requestLogger;
