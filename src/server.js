require('dotenv').config({ quiet: true });
const http = require('http');
const mongoose = require('mongoose');
const { Server } = require('socket.io');
const { createAdapter } = require('@socket.io/redis-adapter');
const app = require('./app');
const connectDB = require('./config/db');
const logger = require('./config/logger');
const { redis, createPubSub } = require('./config/redis');
const { allowedOrigins } = require('./config/security');
const initSocket = require('./sockets');
const onShutdown = require('./utils/shutdown');

async function start() {
  await connectDB();
  await redis.connect();
  logger.info('Redis connected');

  const server = http.createServer(app);
  const io = new Server(server, { cors: { origin: allowedOrigins } });
  // Sends every io.to(room).emit() through Redis, so sockets on other servers get it too
  const { pub, sub } = createPubSub();
  io.adapter(createAdapter(pub, sub));
  initSocket(io);
  app.set('io', io); // lets a REST controller emit to a room (image upload)

  server.listen(process.env.PORT, () => {
    logger.info(`Server running on port ${process.env.PORT}`);
  });

  onShutdown(async () => {
    // Disconnects the sockets, stops new connections and waits for running requests.
    // The databases close last, because those requests still need them.
    await io.close();
    await Promise.all([pub.quit(), sub.quit(), redis.quit()]);
    await mongoose.disconnect();
  });
}

start().catch((err) => {
  logger.fatal({ err }, 'Could not start the server');
  process.exit(1);
});
