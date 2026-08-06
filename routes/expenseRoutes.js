const express = require('express');
const router = express.Router();

const expenseController = require('../controllers/expenseController');
const { protect } = require('../middleware/authMiddleware');
const { validate, rules } = require('../middleware/validateMiddleware');

router.use(protect); // every route below requires a logged-in user

// POST /api/expenses/parse-voice
router.post('/parse-voice', expenseController.parseVoiceExpense);

// GET /api/expenses/search?q=<natural language query>&group=<optional id>
// (registered before "/:id" so the literal path "search" always wins)
router.get('/search', expenseController.searchExpenses);

// POST /api/expenses
router.post('/', validate(rules.addExpense), expenseController.addExpense);

// GET /api/expenses?group=&category=&from=&to=&q=
router.get('/', expenseController.getExpenses);

// GET /api/expenses/:id
router.get('/:id', expenseController.getExpenseById);

// PUT /api/expenses/:id
router.put('/:id', expenseController.updateExpense);

// DELETE /api/expenses/:id
router.delete('/:id', expenseController.deleteExpense);

module.exports = router;