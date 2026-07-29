const express = require('express');
const router = express.Router();

const budgetController = require('../controllers/budgetController');
const { protect } = require('../middleware/authMiddleware');
const { validate, rules } = require('../middleware/validateMiddleware');

router.use(protect); // every route below requires a logged-in user

// GET /api/budgets/predictions — AI forecasts per group + this month's progress
// (registered before any param-style routes so this literal path always wins)
router.get('/predictions', budgetController.getPredictions);

// GET /api/budgets/suggestion?group=<id> — AI-suggested limit for one group
router.get('/suggestion', budgetController.getSuggestion);

// POST /api/budgets
router.post('/', validate(rules.setBudget), budgetController.setBudget);

// GET /api/budgets
router.get('/', budgetController.getBudgets);

module.exports = router;
