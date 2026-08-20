const Group = require('../models/Group');
const Expense = require('../models/Expense');
const { catchAsync, AppError } = require('../utils/helpers');
const { computeSpendingData, generateSummaryText, fallbackSummaryText } = require('../utils/aiInsights');
const { detectStatisticalAndDuplicateAnomalies, summarizeAnomalies } = require('../utils/aiAnomalyDetection');

async function resolveGroupIds(req) {
  const { group: groupId } = req.query;
  if (groupId) {
    // Without this check, any logged-in user could pass any group's id in
    // the query string and pull that group's full spending breakdown —
    // by category, by person, month-by-month — without being a member of
    // it. Same for the anomaly/duplicate-detection endpoint below.
    const group = await Group.findOne({ _id: groupId, 'members.user': req.user.id });
    if (!group) throw new AppError('Group not found.', 404);
    return [groupId];
  }
  return (await Group.find({ 'members.user': req.user.id }).select('_id')).map((g) => g._id);
}

// GET /api/insights
// GET /api/insights?group=<id>  — scope to a single group instead of all of them
// Returns the category/person/trend numbers immediately, plus a quick
// non-AI fallback summary — this never waits on the Gemini network call,
// which is what was making the page feel slow to load.
exports.getInsights = catchAsync(async (req, res) => {
  const groupIds = await resolveGroupIds(req);
  const { byCategory, byPerson, monthlyTrend } = await computeSpendingData(req.user.id, groupIds);

  res.status(200).json({
    summary: fallbackSummaryText(byCategory), // instant placeholder, upgraded by /insights/summary
    byCategory,
    byPerson,
    monthlyTrend,
  });
});

// GET /api/insights/summary
// GET /api/insights/summary?group=<id>
// Slower, AI-generated one-liner — fetched separately by the frontend
// after the main insights have already rendered, so a slow/rate-limited
// Gemini call never blocks the rest of the page.
exports.getInsightsSummary = catchAsync(async (req, res) => {
  const groupIds = await resolveGroupIds(req);
  const { byCategory, monthlyTrend } = await computeSpendingData(req.user.id, groupIds);
  const summary = await generateSummaryText({ byCategory, monthlyTrend });

  res.status(200).json({ summary });
});
// GET /api/insights/anomalies
// GET /api/insights/anomalies?group=<id>
// Anomaly / fraud detection — flags statistically unusual amounts and
// likely-duplicate entries across the user's (or one) group's expenses.
exports.getAnomalies = catchAsync(async (req, res) => {
  const groupIds = await resolveGroupIds(req);

  const since = new Date();
  since.setMonth(since.getMonth() - 3); // look at the last ~3 months of activity

  const expenses = await Expense.find({ group: { $in: groupIds }, date: { $gte: since } })
    .populate('paidBy', 'name')
    .sort({ date: 1 });

  const anomalies = detectStatisticalAndDuplicateAnomalies(expenses);
  const summary = await summarizeAnomalies(anomalies);

  res.status(200).json({ summary, count: anomalies.length, anomalies });
});