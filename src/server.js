require('dotenv').config();
const http = require('http');
const { Server } = require('socket.io');
const { createAdapter } = require('@socket.io/redis-adapter');
const app = require('./app');
const connectDB = require('./config/db');
const { redis, createPubSub } = require('./config/redis');
const initSocket = require('./sockets');

async function start() {
  await connectDB();
  await redis.connect();
  console.log('Redis connected');

  const server = http.createServer(app);
  const io = new Server(server, { cors: { origin: '*' } });
  // Sends every io.to(room).emit() through Redis, so sockets on other servers get it too
  const { pub, sub } = createPubSub();
  io.adapter(createAdapter(pub, sub));
  initSocket(io);
  app.set('io', io); // lets a REST controller emit to a room (image upload)

  server.listen(process.env.PORT, () => {
    console.log(`Server running on port ${process.env.PORT}`);
  });
}

start();