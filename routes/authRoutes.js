const express = require('express');
const router = express.Router();

const authController = require('../controllers/authController');
const { protect } = require('../middleware/authMiddleware');
const { validate, rules } = require('../middleware/validateMiddleware');

// POST /api/auth/register
router.post('/register', validate(rules.register), authController.register);

// POST /api/auth/login
router.post('/login', validate(rules.login), authController.login);

// POST /api/auth/verify-2fa
router.post('/verify-2fa', authController.verifyTwoFactor);

// POST /api/auth/forgot-password
router.post('/forgot-password', validate(rules.forgotPassword), authController.forgotPassword);

// POST /api/auth/reset-password
router.post('/reset-password', validate(rules.resetPassword), authController.resetPassword);

// POST /api/auth/logout
router.post('/logout', protect, authController.logout);

module.exports = router;