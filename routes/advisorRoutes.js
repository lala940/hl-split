const express = require('express');
const router = express.Router();

const advisorController = require('../controllers/advisorController');
const { protect } = require('../middleware/authMiddleware');

router.use(protect);

router.post('/chat', advisorController.chat);

// GET /api/advisor/savings-recommendations
// GET /api/advisor/savings-recommendations?group=<id>
router.get('/savings-recommendations', advisorController.getSavingsRecommendations);

module.exports = router;