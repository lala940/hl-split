const express = require('express');
const router = express.Router();

const insightController = require('../controllers/insightController');
const { protect } = require('../middleware/authMiddleware');

router.use(protect); // every route below requires a logged-in user

// GET /api/insights
// GET /api/insights?group=<id>
router.get('/', insightController.getInsights);

// GET /api/insights/summary
// GET /api/insights/summary?group=<id>
router.get('/summary', insightController.getInsightsSummary);

module.exports = router;