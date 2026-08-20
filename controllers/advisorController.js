const Group = require('../models/Group');
const Budget = require('../models/Budget');
const { catchAsync, AppError } = require('../utils/helpers');
const { askFinancialAdvisor } = require('../utils/aiFinancialAdvisor');
const { computeSpendingData } = require('../utils/aiInsights');
const { buildRuleBasedRecommendations, personalizeSummary } = require('../utils/aiSavingsRecommendations');

// POST /api/advisor/chat
// body: { message: string, history?: [{ role: 'user'|'assistant', content: string }] }
exports.chat = catchAsync(async (req, res, next) => {
  const { message, history } = req.body;

  if (!message || !message.trim()) {
    return next(new AppError('A message is required.', 400));
  }

  const reply = await askFinancialAdvisor(req.user.id, message.trim(), Array.isArray(history) ? history : []);
  res.status(200).json({ reply });
});
// GET /api/advisor/savings-recommendations
// GET /api/advisor/savings-recommendations?group=<id>
// Personalized Savings Recommendations — real category/trend spending
// data turned into concrete tips, with an AI-personalised headline.
exports.getSavingsRecommendations = catchAsync(async (req, res, next) => {
  const { group: groupId } = req.query;
  let groupIds;
  if (groupId) {
    // Same access-control gap as insightController: without this check,
    // any logged-in user could pull another group's spending breakdown
    // (and, below, its private monthly budget limit) just by knowing or
    // guessing its id.
    const group = await Group.findOne({ _id: groupId, 'members.user': req.user.id });
    if (!group) return next(new AppError('Group not found.', 404));
    groupIds = [groupId];
  } else {
    groupIds = (await Group.find({ 'members.user': req.user.id }).select('_id')).map((g) => g._id);
  }

  const since = new Date();
  since.setMonth(since.getMonth() - 5);
  const { byCategory, monthlyTrend } = await computeSpendingData(req.user.id, groupIds, since);

  let monthlyBudget = null;
  if (groupId) {
    const budget = await Budget.findOne({ group: groupId });
    if (budget) monthlyBudget = budget.monthlyLimit;
  }

  const recommendations = buildRuleBasedRecommendations(byCategory, monthlyTrend, monthlyBudget);
  const summary = await personalizeSummary(recommendations, byCategory);

  res.status(200).json({ summary, recommendations });
});