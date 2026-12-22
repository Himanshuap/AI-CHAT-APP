require('dotenv').config({ quiet: true });
const http = require('http');
const { Server } = require('socket.io');
const { io: connect } = require('socket.io-client');
const request = require('supertest');
const mongoose = require('mongoose');
const app = require('../src/app');
const initSocket = require('../src/sockets');
const Message = require('../src/models/Message');

jest.setTimeout(30000);

let io;
let url;
let clients = [];

beforeAll(async () => {
  jest.spyOn(console, 'log').mockImplementation(() => {}); // hide connect/disconnect logs
  await mongoose.connect(process.env.MONGO_URL_TEST, { serverSelectionTimeoutMS: 5000 });

  const server = http.createServer(app);
  io = new Server(server);
  initSocket(io);
  await new Promise((resolve) => server.listen(0, resolve)); // port 0 = any free port
  url = `http://localhost:${server.address().port}`;
});

afterEach(async () => {
  clients.forEach((client) => client.disconnect());
  clients = [];
  const collections = mongoose.connection.collections;
  for (const key in collections) {
    await collections[key].deleteMany({});
  }
});

afterAll(async () => {
  await io.close();
  await mongoose.disconnect();
});

// Signs up a user and returns their token + a connected socket that records received messages
async function createUser(name) {
  const user = { name, email: `${name}@gmail.com`, password: 'test1234' };
  await request(app).post('/auth/signup').send(user);
  const res = await request(app).post('/auth/login').send(user);
  const token = res.body.token;

  const socket = connect(url, { auth: { token } });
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
