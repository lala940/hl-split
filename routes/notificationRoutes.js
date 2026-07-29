const express = require('express');
const router = express.Router();

const notificationController = require('../controllers/notificationController');
const { protect } = require('../middleware/authMiddleware');

router.use(protect); // every route below requires a logged-in user

// GET /api/notifications/unread-count — powers the navbar bell dot
// (registered before "/:id" style routes so this literal path always wins)
router.get('/unread-count', notificationController.getUnreadCount);

// POST /api/notifications/read-all
router.post('/read-all', notificationController.markAllRead);

// GET /api/notifications
router.get('/', notificationController.getNotifications);

// PATCH /api/notifications/:id/read
router.patch('/:id/read', notificationController.markOneRead);

module.exports = router;
