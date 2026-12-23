require('dotenv').config({ quiet: true });
const { spawn } = require('child_process');
const { once } = require('events');
const net = require('net');
const path = require('path');
const { setTimeout: wait } = require('timers/promises');
const { io: connect } = require('socket.io-client');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const { redis } = require('../src/config/redis');
const Message = require('../src/models/Message');
const Room = require('../src/models/Room');
const User = require('../src/models/User');

jest.setTimeout(60000); // starting a whole server can take a while on a slow machine

describe('Redis URL', () => {
  // Loads config/redis.js again with this URL. Nothing connects, because of lazyConnect.
  function loadConnections(url) {
    const oldUrl = process.env.REDIS_URL_TEST;
    process.env.REDIS_URL_TEST = url;
    try {
      let config;
      jest.isolateModules(() => { config = require('../src/config/redis'); });
      const { pub, sub } = config.createPubSub();
      return [config.redis, pub, sub];
    } finally {
      process.env.REDIS_URL_TEST = oldUrl;
    }
  }

  test.each([
    ['redis://default:p%40ss@redis.example.com:6380', false],
    ['rediss://default:p%40ss@redis.example.com:6380', true],
  ])('%s works for every connection', (url, usesTls) => {
    for (const { options } of loadConnections(url)) {
      expect(options).toMatchObject({
        host: 'redis.example.com', port: 6380, username: 'default', password: 'p@ss', // %40 is @
      });
      expect(Boolean(options.tls)).toBe(usesTls);
    }
  });
});

// Starts the real server.js, the same way as the Dockerfile does
describe('server.js', () => {
  let child;
  let client;

  beforeAll(async () => {
    await mongoose.connect(process.env.MONGO_URL_TEST, { serverSelectionTimeoutMS: 5000 });
    await redis.connect();
    await redis.flushdb();
  });

  afterEach(async () => {
    client?.disconnect();
    if (child && child.exitCode === null) {
      const exited = once(child, 'exit');
      child.kill('SIGTERM');
      const [code] = await exited;
      // Windows has no real SIGTERM: it just kills the process
      if (process.platform !== 'win32') expect(code).toBe(0);
    }
    await Promise.all([User, Room, Message].map((model) => model.deleteMany({})));
    await redis.flushdb();
  });

  afterAll(async () => {
    await mongoose.disconnect();
    await redis.quit();
  });

  async function getFreePort() {
    const server = net.createServer().listen(0);
    await once(server, 'listening');
    const { port } = server.address();
    server.close();
    await once(server, 'close');
    return port;
  }

  async function startServer(runWorkerInProcess) {
    const port = await getFreePort();
    child = spawn(process.execPath, [path.join(__dirname, '..', 'src', 'server.js')], {
      env: {
        ...process.env, // has NODE_ENV=test, so it uses REDIS_URL_TEST
        PORT: String(port),
        MONGO_URL: process.env.MONGO_URL_TEST,
        RUN_WORKER_IN_PROCESS: runWorkerInProcess,
        ANTHROPIC_API_KEY: '', // never the real AI
      },
      stdio: 'ignore',
    });

    const url = `http://127.0.0.1:${port}`;
    for (let i = 0; i < 300; i++) {
      const res = await fetch(`${url}/health`).catch(() => null);
      if (res?.ok) return url;
      await wait(100);
    }
    throw new Error('The server did not start');
  }

  // A user in a room asks the AI. Resolves when the server has accepted the message.
  async function askAi(url) {
    const user = await User.create({ name: 'asha', email: 'asha@gmail.com', password: 'not-used' });
    const room = await Room.create({ name: 'general', createdBy: user.id, members: [user.id] });
    client = connect(url, { auth: { token: jwt.sign({ userId: user.id }, process.env.JWT_SECRET) } });
    await once(client, 'connect');
    const emit = (event, data) => client.timeout(3000).emitWithAck(event, data);
    expect(await emit('room:join', { roomId: room.id })).toEqual({ ok: true });
    expect(await emit('message:send', { roomId: room.id, text: '@ai hi' })).toEqual({ ok: true });
  }

  test('listens on PORT and answers @ai by itself with RUN_WORKER_IN_PROCESS=true', async () => {
    await askAi(await startServer('true'));
    const tokens = [];
    client.on('ai:token', (token) => tokens.push(token));
    const [done] = await once(client, 'ai:done');
    expect(tokens.length).toBeGreaterThan(0);
    expect(done.message).toMatchObject({ type: 'ai', text: 'This is a mock AI reply. You sent: hi' });
  });

  test('leaves AI jobs for the separate worker with RUN_WORKER_IN_PROCESS=false', async () => {
    await askAi(await startServer('false'));
    await wait(1000); // enough time for a worker to take the job
    expect(await redis.llen('bull:ai:wait')).toBe(1);
    expect(await Message.countDocuments({ type: 'ai' })).toBe(0);
  });
});
