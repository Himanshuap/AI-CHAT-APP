require('dotenv').config({ quiet: true });
const fs = require('fs/promises');
const http = require('http');
const path = require('path');
const { Server } = require('socket.io');
const { createAdapter } = require('@socket.io/redis-adapter');
const { io: connect } = require('socket.io-client');
const request = require('supertest');
const mongoose = require('mongoose');
const app = require('../src/app');
const initSocket = require('../src/sockets');
const { redis, createPubSub } = require('../src/config/redis');
const Message = require('../src/models/Message');
const { UPLOAD_DIR } = require('../src/storage/LocalStorage');

jest.setTimeout(30000);

let server1;
let server2;
let clients = [];

// Same setup as src/server.js, on any free port
async function startServer() {
  const server = http.createServer(app);
  const io = new Server(server);
  const { pub, sub } = createPubSub();
  io.adapter(createAdapter(pub, sub));
  initSocket(io);
  app.set('io', io);
  await new Promise((resolve) => server.listen(0, resolve)); // port 0 = any free port

  const stop = async () => {
    await io.close();
    await Promise.all([pub.quit(), sub.quit()]);
  };
  return { url: `http://localhost:${server.address().port}`, stop };
}

beforeAll(async () => {
  jest.spyOn(console, 'log').mockImplementation(() => {}); // hide connect/disconnect logs
  await mongoose.connect(process.env.MONGO_URL_TEST, { serverSelectionTimeoutMS: 5000 });
  await redis.connect();
  server1 = await startServer();
  server2 = await startServer();
});

afterEach(async () => {
  clients.forEach((client) => client.disconnect());
  clients = [];
  const collections = mongoose.connection.collections;
  for (const key in collections) {
    await collections[key].deleteMany({});
  }
  await redis.flushdb();
});

afterAll(async () => {
  await server1.stop();
  await server2.stop();
  await mongoose.disconnect();
  await redis.quit();
});

// Signs up a user and returns their token + a connected socket that records received messages
async function createUser(name, server = server1) {
  const user = { name, email: `${name}@gmail.com`, password: 'test1234' };
  await request(app).post('/auth/signup').send(user);
  const res = await request(app).post('/auth/login').send(user);
  const token = res.body.token;

  const socket = connect(server.url, { auth: { token } });
  clients.push(socket);
  const received = [];
  socket.on('message:new', (msg) => received.push(msg.text));
  await new Promise((resolve, reject) => {
    socket.on('connect', resolve);
    socket.on('connect_error', reject);
  });
  return { token, socket, received };
}

async function createRoom(user, name) {
  const res = await request(app).post('/rooms').set('Authorization', `Bearer ${user.token}`).send({ name });
  return res.body._id;
}

function joinRoom(user, roomId) {
  return request(app).post(`/rooms/${roomId}/join`).set('Authorization', `Bearer ${user.token}`);
}

// emitWithAck resolves with whatever the server passes to ack
const emit = (user, event, data) => user.socket.timeout(3000).emitWithAck(event, data);

describe('Socket rooms', () => {
  test('a message reaches only the sockets in that room', async () => {
    const asha = await createUser('asha');
    const ben = await createUser('ben');
    const general = await createRoom(asha, 'general');
    const random = await createRoom(ben, 'random');
    await joinRoom(ben, general);

    // Ben is a member of both rooms, but his socket has only joined "random"
    expect(await emit(asha, 'room:join', { roomId: general })).toEqual({ ok: true });
    expect(await emit(ben, 'room:join', { roomId: random })).toEqual({ ok: true });
    expect(await emit(asha, 'message:send', { roomId: general, text: 'one' })).toEqual({ ok: true });

    // Events arrive in order, so once Ben has "two", a leaked "one" would already be there
    await emit(ben, 'room:join', { roomId: general });
    await emit(asha, 'message:send', { roomId: general, text: 'two' });
    await emit(ben, 'room:join', { roomId: general });

    expect(asha.received).toEqual(['one', 'two']);
    expect(ben.received).toEqual(['two']);
  });

  test('a non-member cannot join or send', async () => {
    const asha = await createUser('asha');
    const ben = await createUser('ben');
    const roomId = await createRoom(asha, 'general');
    const error = 'You are not a member of this room';

    expect(await emit(ben, 'room:join', { roomId })).toEqual({ error });
    expect(await emit(ben, 'message:send', { roomId, text: 'hi' })).toEqual({ error });
    expect(await Message.countDocuments()).toBe(0);
  });

  test('bad data gets an error in the ack', async () => {
    const asha = await createUser('asha');
    const roomId = await createRoom(asha, 'general');

    expect(await emit(asha, 'room:join', {})).toEqual({ error: 'Room id is required' });
    expect(await emit(asha, 'room:join', { roomId: 'abc' })).toEqual({ error: 'Room not found' });
    expect(await emit(asha, 'message:send', { roomId, text: ' ' })).toEqual({ error: 'Text is required' });
  });
});

// Resolves with the next event of this name, or fails after 3 seconds
function nextEvent(user, event) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`no ${event} event`)), 3000);
    user.socket.once(event, (data) => {
      clearTimeout(timer);
      resolve(data);
    });
  });
}

describe('Two servers sharing Redis', () => {
  test('users on different servers get each other\'s messages', async () => {
    const asha = await createUser('asha', server1);
    const ben = await createUser('ben', server2);
    const roomId = await createRoom(asha, 'general');
    await joinRoom(ben, roomId);
    await emit(asha, 'room:join', { roomId });
    await emit(ben, 'room:join', { roomId });

    const benGets = nextEvent(ben, 'message:new');
    await emit(asha, 'message:send', { roomId, text: 'from server 1' });
    expect((await benGets).text).toBe('from server 1');

    const ashaGets = nextEvent(asha, 'message:new');
    await emit(ben, 'message:send', { roomId, text: 'from server 2' });
    expect((await ashaGets).text).toBe('from server 2');
  });

  test('typing reaches the other user once, not the typer', async () => {
    const asha = await createUser('asha', server1);
    const ben = await createUser('ben', server2);
    const roomId = await createRoom(asha, 'general');
    await joinRoom(ben, roomId);
    await emit(asha, 'room:join', { roomId });
    await emit(ben, 'room:join', { roomId });
    const events = [];
    asha.socket.on('typing', () => events.push('asha'));
    ben.socket.on('typing', ({ name }) => events.push(`ben sees ${name}`));

    await emit(asha, 'typing', { roomId });
    await emit(asha, 'typing', { roomId });

    // Events arrive in order, so once Ben has the message, every typing event is already there
    const benGets = nextEvent(ben, 'message:new');
    await emit(asha, 'message:send', { roomId, text: 'done' });
    await benGets;
    expect(events).toEqual(['ben sees asha']);
  });
});

describe('Online users', () => {
  const getOnline = (user, roomId) =>
    request(app).get(`/rooms/${roomId}/online`).set('Authorization', `Bearer ${user.token}`);

  test('shows only members with a live key, and the key expires', async () => {
    const asha = await createUser('asha', server1);
    const ben = await createUser('ben', server2);
    const roomId = await createRoom(asha, 'general');
    const names = async () => (await getOnline(asha, roomId)).body.map((user) => user.name).sort();

    expect(await names()).toEqual(['asha']); // Ben is online but not a member
    const room = (await joinRoom(ben, roomId)).body;
    expect(await names()).toEqual(['asha', 'ben']);

    const benKey = `online:${room.members[1]}`;
    const ttl = await redis.ttl(benKey);
    expect(ttl).toBeGreaterThan(0);
    expect(ttl).toBeLessThanOrEqual(30);

    await redis.del(benKey); // same as the TTL running out
    expect(await names()).toEqual(['asha']);
  });

  test('returns an empty list when Redis is down', async () => {
    const asha = await createUser('asha');
    const roomId = await createRoom(asha, 'general');
    const logError = jest.spyOn(console, 'error').mockImplementation(() => {});
    const mget = jest.spyOn(redis, 'mget').mockRejectedValue(new Error('Redis is down'));

    const res = await getOnline(asha, roomId);
    mget.mockRestore();
    logError.mockRestore();

    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
  });

  test('a non-member gets 403', async () => {
    const asha = await createUser('asha');
    const ben = await createUser('ben');
    const roomId = await createRoom(asha, 'general');
    expect((await getOnline(ben, roomId)).status).toBe(403);
  });
});

describe('Phase 4: images and limits', () => {
  test('an uploaded image reaches a user on the other server', async () => {
    const asha = await createUser('asha', server1);
    const ben = await createUser('ben', server1); // app.js emits through server2's io
    const roomId = await createRoom(asha, 'general');
    await joinRoom(ben, roomId);
    await emit(ben, 'room:join', { roomId });

    const benGets = nextEvent(ben, 'message:new');
    const res = await request(app)
      .post(`/rooms/${roomId}/images`)
      .set('Authorization', `Bearer ${asha.token}`)
      .attach('image', Buffer.from('fake'), { filename: 'a.png', contentType: 'image/png' });
    await fs.unlink(path.join(UPLOAD_DIR, path.basename(res.body.imageUrl)));

    expect((await benGets).imageUrl).toBe(res.body.imageUrl);
  });

  test('REST and socket messages share one limit of 20', async () => {
    const asha = await createUser('asha');
    const roomId = await createRoom(asha, 'general');
    const sendRest = () =>
      request(app).post(`/rooms/${roomId}/messages`).set('Authorization', `Bearer ${asha.token}`).send({ text: 'hi' });

    for (let i = 0; i < 10; i++) {
      expect((await sendRest()).status).toBe(201);
      expect(await emit(asha, 'message:send', { roomId, text: 'hi' })).toEqual({ ok: true });
    }

    expect((await sendRest()).status).toBe(429);
    expect((await emit(asha, 'message:send', { roomId, text: 'hi' })).error).toMatch(/Too many requests/);
    expect(await Message.countDocuments()).toBe(20);
  });
});
