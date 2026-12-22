const { checkLimit } = require('../services/rateLimitService');

// getId picks who to count, e.g. (req) => req.ip.
// If checkLimit throws, Express 5 passes the error to the error handler.
function rateLimit(limit, getId) {
  return async (req, res, next) => {
    await checkLimit(limit, getId(req));
    next();
  };
}

module.exports = rateLimit;
