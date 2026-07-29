const express = require('express');
const router = express.Router();

const reportController = require('../controllers/reportController');
const { protect } = require('../middleware/authMiddleware');
const { validate, rules } = require('../middleware/validateMiddleware');

router.use(protect); // every route below requires a logged-in user

// POST /api/reports
router.post('/', validate(rules.generateReport), reportController.generateReport);

// GET /api/reports
router.get('/', reportController.getReports);

module.exports = router;
