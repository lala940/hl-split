const express = require('express');
const router = express.Router();

const userController = require('../controllers/userController');
const { protect } = require('../middleware/authMiddleware');
const { uploadAvatar, requireFile } = require('../middleware/uploadMiddleware');

router.use(protect); // every route below requires a logged-in user

// GET /api/users/me/summary — dashboard cards + recent activity
router.get('/me/summary', userController.getSummary);

// GET /api/users/me
router.get('/me', userController.getMe);

// PUT /api/users/me
router.put('/me', userController.updateMe);

// DELETE /api/users/me
router.delete('/me', userController.deleteMe);

// PATCH /api/users/me/settings
router.patch('/me/settings', userController.updateSettings);

// POST /api/users/me/avatar  (multipart/form-data, field name: "avatar")
router.post('/me/avatar', uploadAvatar, requireFile('a photo'), userController.uploadAvatar);

module.exports = router;
