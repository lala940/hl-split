const Budget = require('../models/Budget');
const Group = require('../models/Group');
const Expense = require('../models/Expense');
const { catchAsync, AppError } = require('../utils/helpers');
const { predictBudget, suggestBudget } = require('../utils/aiBudgetPrediction');

// POST /api/budgets
exports.setBudget = catchAsync(async (req, res, next) => {
  const { groupId, monthlyLimit, alertAt80Percent } = req.body;

  if (!groupId || !monthlyLimit) {
    return next(new AppError('groupId and monthlyLimit are required.', 400));
  }
  if (Number(monthlyLimit) <= 0) {
    return next(new AppError('Monthly limit must be greater than zero.', 400));
  }

  const group = await Group.findOne({ _id: groupId, 'members.user': req.user.id });
  if (!group) return next(new AppError('Group not found.', 404));

  const budget = await Budget.findOneAndUpdate(
    { group: groupId },
    { monthlyLimit, alertAt80Percent: alertAt80Percent !== false, createdBy: req.user.id },
    { new: true, upsert: true, runValidators: true }
  );

  res.status(200).json(budget);
});

// GET /api/budgets
exports.getBudgets = catchAsync(async (req, res) => {
  const groups = await Group.find({ 'members.user': req.user.id }).select('_id');
  const budgets = await Budget.find({ group: { $in: groups.map((g) => g._id) } }).populate('group', 'name');
  res.status(200).json(budgets);
});

// GET /api/budgets/suggestion?group=<id>
exports.getSuggestion = catchAsync(async (req, res, next) => {
  const { group: groupId } = req.query;
  if (!groupId) return next(new AppError('A group id is required.', 400));

  // Without this check, any logged-in user could pass any group's id here
  // and get back an AI-suggested budget derived from that group's private
  // spending history — even for a group they're not a member of.
  const group = await Group.findOne({ _id: groupId, 'members.user': req.user.id });
  if (!group) return next(new AppError('Group not found.', 404));

  const amount = await suggestBudget(groupId);
  res.status(200).json({ amount });
});

// GET /api/budgets/predictions
// Powers the whole budget-prediction page: AI forecasts per group +
// this month's live progress against any budgets already set.
exports.getPredictions = catchAsync(async (req, res) => {
  const groups = await Group.find({ 'members.user': req.user.id });
  const budgets = await Budget.find({ group: { $in: groups.map((g) => g._id) } });
  const budgetByGroup = Object.fromEntries(budgets.map((b) => [b.group.toString(), b]));

  const predictions = await Promise.all(
    groups.map(async (group) => {
      const forecast = await predictBudget(group._id);
      return {
        month: forecast.month,
        groupName: group.name,
        amount: forecast.amount,
        trendNote: forecast.trendNote,
      };
    })
  );

  const startOfMonth = new Date();
  startOfMonth.setDate(1);
  startOfMonth.setHours(0, 0, 0, 0);

  const progress = await Promise.all(
    groups
      .filter((group) => budgetByGroup[group._id.toString()])
      .map(async (group) => {
        const spentAgg = await Expense.aggregate([
          { $match: { group: group._id, date: { $gte: startOfMonth } } },
          { $group: { _id: null, total: { $sum: '$amount' } } },
        ]);
        const spent = spentAgg[0] ? spentAgg[0].total : 0;
        return {
          groupName: group.name,
          spent: Math.round(spent * 100) / 100,
          limit: budgetByGroup[group._id.toString()].monthlyLimit,
        };
      })
  );

  res.status(200).json({ predictions, progress });
});