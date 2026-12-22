require('dotenv').config({ quiet: true });
process.env.CORS_ORIGINS = 'https://friend.com, https://other.com'; // read when app.js loads
const request = require('supertest');
const mongoose = require('mongoose');
const app = require('../src/app');
const User = require('../src/models/User');
const { redis } = require('../src/config/redis');
const onShutdown = require('../src/utils/shutdown');

jest.setTimeout(30000);

const connectMongo = () => mongoose.connect(process.env.MONGO_URL_TEST, { serverSelectionTimeoutMS: 5000 });

beforeAll(async () => {
  await connectMongo();
  await redis.connect();
});

afterEach(() => jest.restoreAllMocks());

afterAll(async () => {
  await mongoose.disconnect();
  await redis.flushdb();
  await redis.quit();
});

describe('Health', () => {
  test('everything up returns 200', async () => {
    const res = await request(app).get('/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok', mongo: 'up', redis: 'up' });
  });

  test('Redis down returns 200 degraded', async () => {
    const closed = new Promise((resolve) => redis.once('end', resolve));
    redis.disconnect();
    await closed;
    try {
      const res = await request(app).get('/health');
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ status: 'degraded', mongo: 'up', redis: 'down' });
    } finally {
      await redis.connect();
    }
  });

  test('Mongo down returns 503', async () => {
    await mongoose.disconnect();
    try {
      const res = await request(app).get('/health');
      expect(res.status).toBe(503);
      expect(res.body).toEqual({ status: 'error', mongo: 'down', redis: 'up' });
    } finally {
      await connectMongo();
    }
  });

  test('a ping that never answers counts as down', async () => {
    jest.spyOn(redis, 'ping').mockReturnValue(new Promise(() => {}));
    const res = await request(app).get('/health');
    expect(res.body.redis).toBe('down');
  });
});

describe('Requests', () => {
  test('each request gets its own id', async () => {
    const first = await request(app).get('/health');
    const second = await request(app).get('/health');
    expect(first.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);
    expect(first.headers['x-request-id']).not.toBe(second.headers['x-request-id']);
  });

  test('an unexpected error returns 500 without its details', async () => {
    jest.spyOn(User, 'findOne').mockImplementation(() => {
      throw new Error('secret detail');
    });
    const res = await request(app).post('/auth/login').send({ email: 'a@b.com', password: 'test1234' });
    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: 'Something went wrong' });
  });
});

describe('Security headers', () => {
  test('helmet headers are set and http is not upgraded to https', async () => {
    const res = await request(app).get('/health');
    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['content-security-policy']).toContain("script-src 'self'");
    expect(res.headers['content-security-policy']).not.toContain('upgrade-insecure-requests');
  });

  test('CORS allows only the origins in the list', async () => {
    const allowed = await request(app).get('/health').set('Origin', 'https://other.com');
    const blocked = await request(app).get('/health').set('Origin', 'https://evil.com');
    expect(allowed.headers['access-control-allow-origin']).toBe('https://other.com');
    expect(blocked.headers['access-control-allow-origin']).toBeUndefined();
  });
});

describe('Shutdown', () => {
  afterEach(() => jest.useRealTimers());

  // Catches the SIGTERM handler and process.exit, so the test process itself keeps running
  function setup(close) {
    jest.useFakeTimers(); // or the real 10s force-exit timer would fire after the test
    const on = jest.spyOn(process, 'on').mockReturnValue(process);
    const exit = jest.spyOn(process, 'exit').mockImplementation(() => {});
    onShutdown(close);
    const handler = on.mock.calls.find(([signal]) => signal === 'SIGTERM')[1];
    return { stop: () => handler('SIGTERM'), exit };
  }

  test('waits for close() before it exits, and ignores a second signal', async () => {
    let finishClose;
    const close = jest.fn(() => new Promise((resolve) => { finishClose = resolve; }));
    const { stop, exit } = setup(close);

    const stopped = stop();
    await stop();
    expect(exit).not.toHaveBeenCalled();

    finishClose();
    await stopped;
    expect(close).toHaveBeenCalledTimes(1);
    expect(exit).toHaveBeenCalledWith(0);
  });

  test('forces an exit when close() hangs', () => {
    const { stop, exit } = setup(() => new Promise(() => {}));
    stop();
    jest.advanceTimersByTime(10000);
    expect(exit).toHaveBeenCalledWith(1);
  });

  test('exits with 1 when close() fails', async () => {
    const { stop, exit } = setup(() => Promise.reject(new Error('fail')));
    await stop();
    expect(exit).toHaveBeenCalledWith(1);
  });
});
