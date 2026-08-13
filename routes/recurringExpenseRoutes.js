const express = require('express');
const router = express.Router();

const recurringExpenseController = require('../controllers/recurringExpenseController');
const { protect } = require('../middleware/authMiddleware');

router.use(protect); // every route below requires a logged-in user

// POST /api/recurring-expenses
router.post('/', recurringExpenseController.createRecurringExpense);

// GET /api/recurring-expenses
router.get('/', recurringExpenseController.getRecurringExpenses);

// PATCH /api/recurring-expenses/:id  — pause/resume or edit
router.patch('/:id', recurringExpenseController.updateRecurringExpense);

// DELETE /api/recurring-expenses/:id
router.delete('/:id', recurringExpenseController.deleteRecurringExpense);

module.exports = router;