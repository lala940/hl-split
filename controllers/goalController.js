const Goal = require('../models/Goal');
const Group = require('../models/Group');
const { catchAsync, AppError, round2 } = require('../utils/helpers');
const { computeSpendingData } = require('../utils/aiInsights');
const { computeGoalPlan, generateEncouragement } = require('../utils/aiGoalPlanner');

/** Rough average monthly spend across the user's groups over the last 3 months — used for feasibility checks. */
async function getAvgMonthlySpend(userId) {
  const groups = await Group.find({ 'members.user': userId }).select('_id');
  const groupIds = groups.map((g) => g._id);
  if (!groupIds.length) return 0;

  const since = new Date();
  since.setMonth(since.getMonth() - 2);
  const { monthlyTrend } = await computeSpendingData(userId, groupIds, since);
  if (!monthlyTrend.length) return 0;

  const total = monthlyTrend.reduce((s, m) => s + m.amount, 0);
  return round2(total / monthlyTrend.length);
}

function serializeGoal(goal) {
  return {
    id: goal._id,
    title: goal.title,
    category: goal.category,
    targetAmount: goal.targetAmount,
    currentAmount: goal.currentAmount,
    targetDate: goal.targetDate,
    status: goal.status,
    group: goal.group,
    contributions: goal.contributions,
    createdAt: goal.createdAt,
  };
}

// POST /api/goals
// body: { title, category, targetAmount, currentAmount?, targetDate, groupId? }
exports.createGoal = catchAsync(async (req, res, next) => {
  const { title, category, targetAmount, currentAmount, targetDate, groupId } = req.body;

  if (!title || !targetAmount || !targetDate) {
    return next(new AppError('Title, target amount and target date are required.', 400));
  }
  if (Number(targetAmount) <= 0) {
    return next(new AppError('Target amount must be greater than zero.', 400));
  }
  if (new Date(targetDate) <= new Date()) {
    return next(new AppError('Target date must be in the future.', 400));
  }

  if (groupId) {
    const group = await Group.findOne({ _id: groupId, 'members.user': req.user.id });
    if (!group) return next(new AppError('Group not found.', 404));
  }

  const goal = await Goal.create({
    user: req.user.id,
    group: groupId || null,
    title,
    category: category || 'Other',
    targetAmount,
    currentAmount: currentAmount || 0,
    targetDate,
  });

  res.status(201).json(serializeGoal(goal));
});

// GET /api/goals?status=active
exports.getGoals = catchAsync(async (req, res) => {
  const { status } = req.query;
  const filter = { user: req.user.id };
  if (status) filter.status = status;

  const goals = await Goal.find(filter).sort({ targetDate: 1 });
  res.status(200).json(goals.map(serializeGoal));
});

// GET /api/goals/:id
exports.getGoalById = catchAsync(async (req, res, next) => {
  const goal = await Goal.findOne({ _id: req.params.id, user: req.user.id });
  if (!goal) return next(new AppError('Goal not found.', 404));
  res.status(200).json(serializeGoal(goal));
});

// PUT /api/goals/:id
exports.updateGoal = catchAsync(async (req, res, next) => {
  const { title, category, targetAmount, targetDate, status } = req.body;

  const goal = await Goal.findOneAndUpdate(
    { _id: req.params.id, user: req.user.id },
    { title, category, targetAmount, targetDate, status },
    { new: true, runValidators: true, omitUndefined: true }
  );
  if (!goal) return next(new AppError('Goal not found.', 404));

  res.status(200).json(serializeGoal(goal));
});

// POST /api/goals/:id/contribute
// body: { amount, note? }
exports.addContribution = catchAsync(async (req, res, next) => {
  const { amount, note } = req.body;
  if (!amount || Number(amount) <= 0) {
    return next(new AppError('A positive contribution amount is required.', 400));
  }

  const goal = await Goal.findOne({ _id: req.params.id, user: req.user.id });
  if (!goal) return next(new AppError('Goal not found.', 404));

  goal.contributions.push({ amount, note });
  goal.currentAmount = round2(goal.currentAmount + Number(amount));
  if (goal.currentAmount >= goal.targetAmount) goal.status = 'achieved';
  await goal.save();

  res.status(200).json(serializeGoal(goal));
});

// DELETE /api/goals/:id
exports.deleteGoal = catchAsync(async (req, res, next) => {
  const goal = await Goal.findOneAndDelete({ _id: req.params.id, user: req.user.id });
  if (!goal) return next(new AppError('Goal not found.', 404));
  res.status(200).json({ message: 'Goal deleted.' });
});

// GET /api/goals/:id/plan — AI-assisted savings plan for this goal
exports.getGoalPlan = catchAsync(async (req, res, next) => {
  const goal = await Goal.findOne({ _id: req.params.id, user: req.user.id });
  if (!goal) return next(new AppError('Goal not found.', 404));

  const avgMonthlySpend = await getAvgMonthlySpend(req.user.id);
  const plan = computeGoalPlan(goal, avgMonthlySpend);
  const message = await generateEncouragement(goal, plan);

  res.status(200).json({ ...plan, message, avgMonthlySpend });
});