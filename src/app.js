const path = require('path'); 
const cors = require('cors');
const express = require('express');
const helmet = require('helmet');
const { allowedOrigins, helmetOptions } = require('./config/security');
const requestLogger = require('./middleware/requestLogger');
const authRoutes = require('./routes/authRoutes');
const healthRoutes = require('./routes/healthRoutes');
const roomRoutes = require('./routes/roomRoutes'); 
const { UPLOAD_DIR } = require('./storage/LocalStorage');

const app = express();

// Behind Nginx, req.ip is Nginx's IP unless we read the real one from X-Forwarded-For.
// TRUST_PROXY = number of proxies in front of us. Default 0, because without a proxy
// anyone could fake that header and get around the login limit.
app.set('trust proxy', Number(process.env.TRUST_PROXY) || 0);

app.use(requestLogger); // first, so it also logs requests that fail in the lines below
app.use(helmet(helmetOptions));
app.use(cors({ origin: allowedOrigins }));
app.use(express.json());
// The built React app. In development Vite serves it instead (see client/vite.config.js).
app.use(express.static(path.join(__dirname, '..', 'client', 'dist')));
// nosniff: the browser must treat the file as an image, even if its content is really HTML
app.use('/uploads', express.static(UPLOAD_DIR, {
  setHeaders: (res) => res.set('X-Content-Type-Options', 'nosniff'),
}));

app.use('/health', healthRoutes);
app.use('/auth', authRoutes);
app.use('/rooms', roomRoutes);   

app.use((err, req, res, next) => {
  const status = err.status || 500;
  if (status >= 500) res.err = err; // pino-http adds res.err, with its stack, to the request's log line
  res.status(status).json({
    error: status === 500 ? 'Something went wrong' : err.message,
  });
});

module.exports = app;