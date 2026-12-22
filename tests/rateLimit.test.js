require('dotenv').config({ quiet: true });
const request = require('supertest');
const mongoose = require('mongoose');
const logger = require('../src/config/logger');
const app = require('../src/app');
const { redis } = require('../src/config/redis');
const { checkLimit } = require('../src/services/rateLimitService');

jest.setTimeout(30000);

beforeAll(async () => {
  await mongoose.connect(process.env.MONGO_URL_TEST, { serverSelectionTimeoutMS: 5000 });
  await redis.connect();
});

afterEach(async () => {
  app.set('trust proxy', 0);
  jest.restoreAllMocks();
  await mongoose.connection.dropDatabase();
  await redis.flushdb();
});

afterAll(async () => {
  await mongoose.disconnect();
  await redis.quit();
});

const login = (ip = '1.1.1.1') =>
  request(app).post('/auth/login').set('X-Forwarded-For', ip).send({ email: 'a@b.com', password: 'wrong123' });

describe('checkLimit', () => {
  const limit = { name: 'test', max: 2, windowSeconds: 1 };

  test('blocks after max, counts each id separately, and resets after the window', async () => {
    await checkLimit(limit, 'asha');
    await checkLimit(limit, 'asha');
    await expect(checkLimit(limit, 'asha')).rejects.toMatchObject({ status: 429 });
    await checkLimit(limit, 'ben'); // not blocked

    await new Promise((resolve) => setTimeout(resolve, 1100));
    await checkLimit(limit, 'asha'); // new window
  });

  test('lets requests through when Redis is down', async () => {
    const logError = jest.spyOn(logger, 'error').mockImplementation(() => {});
    const closed = new Promise((resolve) => redis.once('end', resolve));
    redis.disconnect(); // a real lost connection, not a mock
    await closed;
    try {
      for (let i = 0; i < 5; i++) await checkLimit(limit, 'asha');
    } finally {
      await redis.connect();
    }
    expect(logError).toHaveBeenCalledTimes(5);
  });
});

describe('Login limit', () => {
  test('the 6th login in a minute from one IP returns 429', async () => {
    for (let i = 0; i < 5; i++) expect((await login()).status).toBe(401);
    const res = await login();
    expect(res.status).toBe(429);
    expect(res.body.error).toMatch(/Too many requests/);
  });

  test('a fake X-Forwarded-For does not help when there is no proxy', async () => {
    for (let i = 0; i < 5; i++) await login(`1.1.1.${i}`);
    expect((await login('2.2.2.2')).status).toBe(429);
  });

  test('behind a proxy, each real client IP has its own limit', async () => {
    app.set('trust proxy', 1);
    for (let i = 0; i < 6; i++) await login('1.1.1.1');
    expect((await login('1.1.1.1')).status).toBe(429);
    expect((await login('2.2.2.2')).status).toBe(401);
  });
});
