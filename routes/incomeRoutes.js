const express = require('express');
const router = express.Router();

const incomeController = require('../controllers/incomeController');
const { protect } = require('../middleware/authMiddleware');

router.use(protect); // every route below requires a logged-in user

// POST /api/incomes
router.post('/', incomeController.createIncome);

// GET /api/incomes
router.get('/', incomeController.getIncomes);

// DELETE /api/incomes/:id
router.delete('/:id', incomeController.deleteIncome);

module.exports = router;