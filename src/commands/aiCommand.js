const { addAiJob } = require('../queues/aiQueue');
const { checkLimit, AI_LIMIT } = require('../services/rateLimitService');
const httpError = require('../utils/httpError');

module.exports = {
  name: '/ai',
  description: '/ai <question> (or @ai <question>) - ask the AI',

  async execute({ args, userId, roomId, postMessage }) {
    if (!args) throw httpError('Write a question, for example: /ai what is Redis?', 400);
    await checkLimit(AI_LIMIT, userId);
    await postMessage();
    await addAiJob({ type: 'ask', roomId, question: args });
  },
};
