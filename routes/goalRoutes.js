const express = require('express');
const router = express.Router();

const goalController = require('../controllers/goalController');
const { protect } = require('../middleware/authMiddleware');

router.use(protect); // every route below requires a logged-in user

// POST /api/goals
router.post('/', goalController.createGoal);

// GET /api/goals?status=active
router.get('/', goalController.getGoals);

// GET /api/goals/:id
router.get('/:id', goalController.getGoalById);

// GET /api/goals/:id/plan — AI-assisted monthly savings plan
router.get('/:id/plan', goalController.getGoalPlan);

// PUT /api/goals/:id
router.put('/:id', goalController.updateGoal);

// POST /api/goals/:id/contribute
router.post('/:id/contribute', goalController.addContribution);

// DELETE /api/goals/:id
router.delete('/:id', goalController.deleteGoal);

module.exports = router;