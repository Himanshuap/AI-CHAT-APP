const { Queue } = require('bullmq');
const logger = require('../config/logger');
const { redis } = require('../config/redis');
const httpError = require('../utils/httpError');

const QUEUE_NAME = 'ai';

const JOB_OPTIONS = {
  attempts: 3,
  backoff: { type: 'exponential', delay: 1000 }, // wait 1s, then 2s
  removeOnComplete: true,
  removeOnFail: 100, // keep the last 100 failed jobs for debugging
};

let queue;

// Created on first use, because by then server.js has connected redis
function getQueue() {
  if (!queue) {
    queue = new Queue(QUEUE_NAME, { connection: redis });
    queue.on('error', (err) => logger.error({ err }, 'Queue error'));
  }
  return queue;
}

// type is 'ask' (needs question) or 'summarize'
async function addAiJob({ type, roomId, question }) {
  try {
    await getQueue().add(type, { roomId, question }, JOB_OPTIONS);
  } catch (err) {
    logger.error({ err }, 'Queue error');
    throw httpError('AI is not available right now', 503);
  }
}

module.exports = { QUEUE_NAME, addAiJob };
