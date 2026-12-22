const healthService = require('../services/healthService');

async function getHealth(req, res) {
  const health = await healthService.checkHealth();
  res.status(health.status === 'error' ? 503 : 200).json(health);
}

module.exports = { getHealth };
