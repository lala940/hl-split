const express = require('express');
const router = express.Router();

const pushController = require('../controllers/pushController');
const { protect } = require('../middleware/authMiddleware');

router.use(protect); // every route below requires a logged-in user

// GET /api/push/public-key
router.get('/public-key', pushController.getPublicKey);

// POST /api/push/subscribe
router.post('/subscribe', pushController.subscribe);

// POST /api/push/unsubscribe
router.post('/unsubscribe', pushController.unsubscribe);

module.exports = router;