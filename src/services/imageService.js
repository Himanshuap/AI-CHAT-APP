const { randomUUID } = require('crypto');
const createStorage = require('../storage');

const storage = createStorage(process.env);

// No SVG: it can contain scripts
const EXTENSIONS = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/gif': 'gif',
  'image/webp': 'webp',
};

const isAllowedImage = (mimeType) => Object.hasOwn(EXTENSIONS, mimeType);

// We choose the file name ourselves: a name from the user could overwrite a file or contain ../
async function saveImage({ buffer, mimeType }) {
  const fileName = `${randomUUID()}.${EXTENSIONS[mimeType]}`;
  return storage.save({ buffer, fileName, mimeType });
}

module.exports = { isAllowedImage, saveImage };
