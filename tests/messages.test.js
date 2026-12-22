require('dotenv').config({ quiet: true });
if (process.env.MONGO_URL_TEST?.startsWith('mongodb+srv')) {
  require('dns').setServers(['8.8.8.8', '1.1.1.1']);
}
const request = require('supertest');
const mongoose = require('mongoose');
const app = require('../src/app');

jest.setTimeout(30000);

beforeAll(async () => {
  await mongoose.connect(process.env.MONGO_URL_TEST, { serverSelectionTimeoutMS: 5000 });
});

afterEach(async () => {
  const collections = mongoose.connection.collections;
  for (const key in collections) {
    await collections[key].deleteMany({});
  }
});

afterAll(async () => {
  await mongoose.disconnect();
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

function getMessages(token, roomId) {
  return request(app).get(`/rooms/${roomId}/messages`).set('Authorization', `Bearer ${token}`);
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
    expect(res.body.map((m) => m.text)).toEqual(['second', 'first']);
  });

  test('a non-member gets 403 for reading and sending, and 200 after joining', async () => {
    const roomId = await createRoom(await getToken());
    const outsider = await getToken('Riya');

    expect((await getMessages(outsider, roomId)).status).toBe(403);
    expect((await sendMessage(outsider, roomId, { text: 'hi' })).status).toBe(403);

    await request(app).post(`/rooms/${roomId}/join`).set('Authorization', `Bearer ${outsider}`);
    expect((await getMessages(outsider, roomId)).status).toBe(200);
  });

  test('an invalid or unknown room id returns 404', async () => {
    const token = await getToken();
    expect((await getMessages(token, 'abc')).status).toBe(404);
    expect((await getMessages(token, '000000000000000000000000')).status).toBe(404);
  });
});
