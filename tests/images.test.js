require('dotenv').config({ quiet: true });
const fs = require('fs/promises');
const path = require('path');
const request = require('supertest');
const mongoose = require('mongoose');
const logger = require('../src/config/logger');
const app = require('../src/app');
const { redis } = require('../src/config/redis');
const Message = require('../src/models/Message');
const createStorage = require('../src/storage');
const { LocalStorage, UPLOAD_DIR } = require('../src/storage/LocalStorage');
const S3Storage = require('../src/storage/S3Storage');
const createMessageData = require('../src/factories/messageFactory');

jest.setTimeout(30000);

const png = Buffer.from('fake png content');
let savedFiles = [];

beforeAll(async () => {
  await mongoose.connect(process.env.MONGO_URL_TEST, { serverSelectionTimeoutMS: 5000 });
  await redis.connect();
  // These tests have no socket server. sockets.test.js checks the real live event.
  app.set('io', { to: () => ({ emit: () => {} }) });
});

afterEach(async () => {
  for (const url of savedFiles) await fs.unlink(path.join(UPLOAD_DIR, path.basename(url)));
  savedFiles = [];
  jest.restoreAllMocks();
  await mongoose.connection.dropDatabase();
  await redis.flushdb();
});

afterAll(async () => {
  await mongoose.disconnect();
  await redis.quit();
});

async function getToken(name) {
  const user = { name, email: `${name}@gmail.com`, password: 'test1234' };
  await request(app).post('/auth/signup').send(user);
  return (await request(app).post('/auth/login').send(user)).body.token;
}

async function createRoom(token) {
  const res = await request(app).post('/rooms').set('Authorization', `Bearer ${token}`).send({ name: 'general' });
  return res.body._id;
}

const post = (token, roomId) => request(app).post(`/rooms/${roomId}/images`).set('Authorization', `Bearer ${token}`);

const upload = (token, roomId, buffer = png, contentType = 'image/png') =>
  post(token, roomId).attach('image', buffer, { filename: '../../evil.html', contentType });

describe('Image upload', () => {
  test('a member can upload an image, open it, and see it in history', async () => {
    const token = await getToken('asha');
    const roomId = await createRoom(token);

    const res = await upload(token, roomId);
    expect(res.status).toBe(201);
    savedFiles.push(res.body.imageUrl);
    expect(res.body.type).toBe('image');
    expect(res.body.sender.name).toBe('asha');
    expect(res.body.imageUrl).toMatch(/^\/uploads\/[0-9a-f-]{36}\.png$/); // our name, not the user's

    const image = await request(app).get(res.body.imageUrl);
    expect(image.status).toBe(200);
    expect(image.headers['content-type']).toBe('image/png');
    expect(image.headers['x-content-type-options']).toBe('nosniff');
    expect(image.body).toEqual(png);

    const history = await request(app).get(`/rooms/${roomId}/messages`).set('Authorization', `Bearer ${token}`);
    expect(history.body.messages[0].imageUrl).toBe(res.body.imageUrl);
  });

  test('a wrong type, a missing file and a wrong field name return 400', async () => {
    const token = await getToken('asha');
    const roomId = await createRoom(token);
    expect((await upload(token, roomId, png, 'image/svg+xml')).status).toBe(400);
    expect((await post(token, roomId)).status).toBe(400);
    expect((await post(token, roomId).attach('photo', png, 'a.png')).status).toBe(400);
    expect(await Message.countDocuments()).toBe(0);
  });

  test('an image over 5 MB returns 413', async () => {
    const token = await getToken('asha');
    const roomId = await createRoom(token);
    const res = await upload(token, roomId, Buffer.alloc(5 * 1024 * 1024 + 1));
    expect(res.status).toBe(413);
  });

  test('a non-member gets 403', async () => {
    const roomId = await createRoom(await getToken('asha'));
    const res = await upload(await getToken('ben'), roomId);
    expect(res.status).toBe(403);
  });
});

describe('Storage', () => {
  const s3Env = {
    STORAGE_DRIVER: 's3',
    AWS_ACCESS_KEY_ID: 'fake',
    AWS_SECRET_ACCESS_KEY: 'fake',
    AWS_REGION: 'ap-south-1',
    S3_BUCKET: 'my-bucket',
  };

  test('the env chooses the storage, and s3 without keys uses local', () => {
    const warn = jest.spyOn(logger, 'warn').mockImplementation(() => {});
    expect(createStorage({})).toBeInstanceOf(LocalStorage);
    expect(createStorage(s3Env)).toBeInstanceOf(S3Storage);
    expect(createStorage({ ...s3Env, AWS_ACCESS_KEY_ID: '' })).toBeInstanceOf(LocalStorage);
    expect(warn).toHaveBeenCalledTimes(1);
  });

  test('S3Storage uploads the file and returns its URL', async () => {
    const client = { send: jest.fn() }; // fake client: no AWS account needed
    const storage = new S3Storage({ bucket: 'my-bucket', region: 'ap-south-1', client });

    const url = await storage.save({ buffer: png, fileName: 'a.png', mimeType: 'image/png' });

    expect(url).toBe('https://my-bucket.s3.ap-south-1.amazonaws.com/uploads/a.png');
    expect(client.send.mock.calls[0][0].input).toEqual({
      Bucket: 'my-bucket', Key: 'uploads/a.png', Body: png, ContentType: 'image/png',
    });
  });
});

describe('Message factory', () => {
  const senderId = new mongoose.Types.ObjectId();
  const roomId = new mongoose.Types.ObjectId();

  test('builds only the fields each type needs, and the model accepts them', async () => {
    const text = createMessageData({ type: 'text', text: 'hi', senderId, roomId });
    const image = createMessageData({ type: 'image', imageUrl: '/uploads/a.png', senderId, roomId });
    const ai = createMessageData({ type: 'ai', text: 'hello', senderId, roomId });

    expect(text).toEqual({ type: 'text', text: 'hi', sender: senderId, room: roomId });
    expect(image).toEqual({ type: 'image', imageUrl: '/uploads/a.png', sender: senderId, room: roomId });
    expect(ai).toEqual({ type: 'ai', text: 'hello', room: roomId });
    for (const data of [text, image, ai]) await new Message(data).validate();
  });

  test('an unknown type throws', () => {
    expect(() => createMessageData({ type: 'video', roomId })).toThrow('Unknown message type');
  });
});
