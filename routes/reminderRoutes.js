const express = require('express');
const router = express.Router();

const reminderController = require('../controllers/reminderController');
const { protect } = require('../middleware/authMiddleware');
const { validate, rules } = require('../middleware/validateMiddleware');

router.use(protect); // every route below requires a logged-in user

// GET /api/reminders — pending balances owed to/by the current user
router.get('/', reminderController.getReminders);

// POST /api/reminders/send
router.post('/send', reminderController.sendReminder);

// PUT /api/reminders/settings
router.put('/settings', validate(rules.updateReminderSettings), reminderController.updateReminderSettings);

module.exports = router;
