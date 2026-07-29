const Group = require('../models/Group');
const { catchAsync } = require('../utils/helpers');
const { computeSpendingData, generateSummaryText, fallbackSummaryText } = require('../utils/aiInsights');

async function resolveGroupIds(req) {
  const { group: groupId } = req.query;
  return groupId
    ? [groupId]
    : (await Group.find({ 'members.user': req.user.id }).select('_id')).map((g) => g._id);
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