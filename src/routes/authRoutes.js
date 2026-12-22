const express = require('express');
const { signup, login, me } = require('../controllers/authController');
const auth = require('../middleware/auth');
const validate = require('../middleware/validate');
const rateLimit = require('../middleware/rateLimit');
const { LOGIN_LIMIT } = require('../services/rateLimitService');
const { signupSchema, loginSchema } = require('../validators/schemas');

const router = express.Router();

router.post('/signup', validate(signupSchema), signup);
router.post('/login', rateLimit(LOGIN_LIMIT, (req) => req.ip), validate(loginSchema), login);
router.get('/me', auth, me);

module.exports = router;