require('dotenv').config({ quiet: true });
if (process.env.MONGO_URL_TEST?.startsWith('mongodb+srv')) {
  require('dns').setServers(['8.8.8.8', '1.1.1.1']);
}
const request = require('supertest');
const mongoose = require('mongoose');
const app = require('../src/app');
const { redis } = require('../src/config/redis');
const Message = require('../src/models/Message');

jest.setTimeout(30000);

beforeAll(async () => {
  await mongoose.connect(process.env.MONGO_URL_TEST, { serverSelectionTimeoutMS: 5000 });
  await redis.connect();
});

afterEach(async () => {
  const collections = mongoose.connection.collections;
  for (const key in collections) {
    await collections[key].deleteMany({});
  }
  jest.restoreAllMocks();
  await redis.flushdb();
});

afterAll(async () => {
  await mongoose.disconnect();
  await redis.quit();
});

async function getToken(name = 'Himanshu') {
  const user = { name, email: `${name.toLowerCase()}@gmail.com`, password: 'test1234' };
  await request(app).post('/auth/signup').send(user);
  const res = await request(app).post('/auth/login').send({ email: user.email, password: user.password });
  return res.body.token;
}

async function createRoom(token, name = 'general') {
  const res = await request(app).post('/rooms').set('Authorization', `Bearer ${token}`).send({ name });
  return res.body._id;
}

function sendMessage(token, roomId, body) {
  return request(app).post(`/rooms/${roomId}/messages`).set('Authorization', `Bearer ${token}`).send(body);
}

function getMessages(token, roomId, query = '') {
  return request(app).get(`/rooms/${roomId}/messages${query}`).set('Authorization', `Bearer ${token}`);
}

describe('Room messages', () => {
  test('sending without a token returns 401', async () => {
    const roomId = await createRoom(await getToken());
    const res = await request(app).post(`/rooms/${roomId}/messages`).send({ text: 'hi' });
    expect(res.status).toBe(401);
  });

  test('a member can send a message, saved with the sender name and room', async () => {
    const token = await getToken();
    const roomId = await createRoom(token);
    const res = await sendMessage(token, roomId, { text: 'hi' });
    expect(res.status).toBe(201);
    expect(res.body.text).toBe('hi');
    expect(res.body.sender.name).toBe('Himanshu');
    expect(res.body.room).toBe(roomId);
  });

  test('text as a number returns 400', async () => {
    const token = await getToken();
    const roomId = await createRoom(token);
    const res = await sendMessage(token, roomId, { text: 123 });
    expect(res.status).toBe(400);
  });

  test('a fake sender in the body is ignored', async () => {
    const token = await getToken();
    const roomId = await createRoom(token);
    const res = await sendMessage(token, roomId, { text: 'hi', sender: '000000000000000000000000' });
    expect(res.body.sender.name).toBe('Himanshu');
  });

  test('getting messages returns only this room, newest first', async () => {
    const token = await getToken();
    const roomId = await createRoom(token);
    const otherRoomId = await createRoom(token, 'random');
    await sendMessage(token, roomId, { text: 'first' });
    await sendMessage(token, roomId, { text: 'second' });
    await sendMessage(token, otherRoomId, { text: 'other room' });

    const res = await getMessages(token, roomId);
    expect(res.status).toBe(200);
    expect(res.body.messages.map((m) => m.text)).toEqual(['second', 'first']);
  });

  test('a non-member gets 403 for reading and sending, and 200 after joining', async () => {
    const roomId = await createRoom(await getToken());
    const outsider = await getToken('Riya');

    expect((await getMessages(outsider, roomId)).status).toBe(403);
    expect((await sendMessage(outsider, roomId, { text: 'hi' })).status).toBe(403);

    await request(app).post(`/rooms/${roomId}/join`).set('Authorization', `Bearer ${outsider}`);
    expect((await getMessages(outsider, roomId)).status).toBe(200);
  });

  test('pagination walks through all messages without gaps or repeats', async () => {
    const token = await getToken();
    const roomId = await createRoom(token);
    for (const text of ['1', '2', '3', '4', '5']) await sendMessage(token, roomId, { text });

    const pages = [];
    let query = '?limit=2';
    while (query) {
      const { body } = await getMessages(token, roomId, query);
      pages.push(body.messages.map((m) => m.text));
      query = body.nextCursor && `?limit=2&before=${body.nextCursor}`;
    }
    expect(pages).toEqual([['5', '4'], ['3', '2'], ['1']]);
  });

  test('nextCursor is null when the last page is exactly full', async () => {
    const token = await getToken();
    const roomId = await createRoom(token);
    await sendMessage(token, roomId, { text: '1' });
    await sendMessage(token, roomId, { text: '2' });
    const res = await getMessages(token, roomId, '?limit=2');
    expect(res.body.messages.length).toBe(2);
    expect(res.body.nextCursor).toBeNull();
  });

  test('a bad cursor or limit returns 400', async () => {
    const token = await getToken();
    const roomId = await createRoom(token);
    for (const query of ['?before=abc', '?limit=0', '?limit=101', '?limit=abc']) {
      expect((await getMessages(token, roomId, query)).status).toBe(400);
    }
  });

  test('an invalid or unknown room id returns 404', async () => {
    const token = await getToken();
    expect((await getMessages(token, 'abc')).status).toBe(404);
    expect((await getMessages(token, '000000000000000000000000')).status).toBe(404);
  });
});

describe('Latest page cache', () => {
  test('the second read comes from Redis, not Mongo', async () => {
    const token = await getToken();
    const roomId = await createRoom(token);
    await sendMessage(token, roomId, { text: 'hi' });
    const find = jest.spyOn(Message, 'find');

    const first = await getMessages(token, roomId);
    const second = await getMessages(token, roomId);

    expect(find).toHaveBeenCalledTimes(1);
    expect(second.body).toEqual(first.body);
  });

  test('a new message clears the cache', async () => {
    const token = await getToken();
    const roomId = await createRoom(token);
    await sendMessage(token, roomId, { text: 'one' });
    await getMessages(token, roomId); // fills the cache
    await sendMessage(token, roomId, { text: 'two' });

    const res = await getMessages(token, roomId);
    expect(res.body.messages.map((m) => m.text)).toEqual(['two', 'one']);
  });

  test('an upper-case room id uses the same cache', async () => {
    const token = await getToken();
    const roomId = await createRoom(token);
    await getMessages(token, roomId.toUpperCase());
    await sendMessage(token, roomId, { text: 'hi' });
    const res = await getMessages(token, roomId.toUpperCase());
    expect(res.body.messages.length).toBe(1);
  });

  test('messages still work when Redis fails', async () => {
    const token = await getToken();
    const roomId = await createRoom(token);
    jest.spyOn(console, 'error').mockImplementation(() => {});
    for (const command of ['get', 'set', 'del']) {
      jest.spyOn(redis, command).mockRejectedValue(new Error('Redis is down'));
    }

    expect((await sendMessage(token, roomId, { text: 'hi' })).status).toBe(201);
    expect((await getMessages(token, roomId)).body.messages.length).toBe(1);
  });
});
