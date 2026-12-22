const dns = require('dns');
dns.setServers(['8.8.8.8', '1.1.1.1']); 

const mongoose = require('mongoose');
const logger = require('./logger');

async function connectDB() {
  await mongoose.connect(process.env.MONGO_URL);
  logger.info('Mongo connected');
}


module.exports = connectDB;