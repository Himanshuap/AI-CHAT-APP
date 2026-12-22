const fs = require('fs/promises');
const path = require('path');

const UPLOAD_DIR = path.join(__dirname, '..', '..', 'uploads');

class LocalStorage {
  // Returns the URL of the saved file. app.js serves the folder at /uploads.
  async save({ buffer, fileName }) {
    await fs.mkdir(UPLOAD_DIR, { recursive: true });
    await fs.writeFile(path.join(UPLOAD_DIR, fileName), buffer);
    return `/uploads/${fileName}`;
  }
}

module.exports = { LocalStorage, UPLOAD_DIR };
