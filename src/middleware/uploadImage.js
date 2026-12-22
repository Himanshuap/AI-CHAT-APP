const multer = require('multer');
const httpError = require('../utils/httpError');
const { isAllowedImage } = require('../services/imageService');

const MAX_MB = 5;

// memoryStorage: the file stays in memory (req.file.buffer), so any storage class can save it
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_MB * 1024 * 1024, files: 1 },
  fileFilter: (req, file, done) => {
    if (isAllowedImage(file.mimetype)) return done(null, true);
    done(httpError('Only png, jpg, gif and webp images are allowed', 400));
  },
}).single('image');

function uploadImage(req, res, next) {
  upload(req, res, (err) => {
    if (err?.code === 'LIMIT_FILE_SIZE') return next(httpError(`Image must be ${MAX_MB} MB or smaller`, 413));
    // Multer's other errors have no status; they all mean the upload itself was bad
    if (err) return next(err.status ? err : httpError(err.message, 400));
    if (!req.file) return next(httpError('Image is required', 400));
    next();
  });
}

module.exports = uploadImage;
