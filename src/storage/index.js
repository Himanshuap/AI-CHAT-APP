const logger = require('../config/logger');
const { LocalStorage } = require('./LocalStorage');
const S3Storage = require('./S3Storage');

// Strategy pattern: both classes have the same save() method,
// so the rest of the app doesn't know or care which one it uses.
function createStorage(env) {
  if (env.STORAGE_DRIVER !== 's3') return new LocalStorage();

  const hasKeys = env.AWS_ACCESS_KEY_ID && env.AWS_SECRET_ACCESS_KEY && env.AWS_REGION && env.S3_BUCKET;
  if (!hasKeys) {
    logger.warn('STORAGE_DRIVER is s3 but some AWS settings are missing, using local storage');
    return new LocalStorage();
  }

  return new S3Storage({ bucket: env.S3_BUCKET, region: env.AWS_REGION });
}

module.exports = createStorage;
