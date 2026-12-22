const { addAiJob } = require('../queues/aiQueue');
const { checkLimit, AI_LIMIT } = require('../services/rateLimitService');

module.exports = {
  name: '/summarize',
  description: '/summarize - summarize the last messages in this room',

  async execute({ userId, roomId, postMessage }) {
    await checkLimit(AI_LIMIT, userId);
    await postMessage();
    await addAiJob({ type: 'summarize', roomId });
  },
};
