/**
 * utils/aiSavingsRecommendations.js
 * Turns real category/trend spending data into concrete, personalised
 * savings tips. Rule-based candidates are generated first (fast, always
 * available); Gemini is used only to write friendlier copy for the top
 * candidates and add a short personalised note, with a safe fallback.
 */
const model = require('../config/gemini');
const { round2 } = require('./helpers');

const AI_TIMEOUT_MS = 6000;

function withTimeout(promise, ms) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error('Gemini request timed out')), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

const CATEGORY_TIPS = {
  'Food & drink': 'Cooking a few more meals at home instead of ordering in usually gives the biggest quick win here.',
  Travel: 'Booking cabs/rides in advance or sharing rides with the group can trim this category noticeably.',
  Stay: 'Comparing 2–3 stay options and booking earlier tends to unlock better rates.',
  Groceries: 'A simple weekly list (and sticking to it) usually cuts impulse grocery spend by a good margin.',
  Utilities: 'Splitting fixed bills evenly and reviewing subscriptions in this bucket can reduce silent overspend.',
  Other: 'Tagging these expenses more specifically next month will make it easier to find savings here.',
};

/**
 * @param {Array} byCategory [{ name, amount }] sorted desc, from computeSpendingData
 * @param {Array} monthlyTrend [{ label, amount }]
 * @param {number|null} monthlyBudget optional budget limit for the group/user
 */
function buildRuleBasedRecommendations(byCategory, monthlyTrend, monthlyBudget) {
  const total = byCategory.reduce((s, c) => s + c.amount, 0);
  const recs = [];

  // top 3 categories by spend — the highest-leverage places to cut
  byCategory.slice(0, 3).forEach((cat) => {
    if (cat.amount <= 0) return;
    const share = total > 0 ? cat.amount / total : 0;
    const potentialSaving = round2(cat.amount * 0.15); // a conservative, generic 15% trim estimate
    recs.push({
      category: cat.name,
      currentSpend: round2(cat.amount),
      shareOfTotal: round2(share * 100),
      potentialMonthlySaving: potentialSaving,
      tip: CATEGORY_TIPS[cat.name] || CATEGORY_TIPS.Other,
    });
  });

  // trend-based flag: is recent spend climbing?
  if (monthlyTrend.length >= 3) {
    const recent = monthlyTrend.slice(-3);
    const rising = recent[2].amount > recent[1].amount && recent[1].amount > recent[0].amount;
    if (rising) {
      recs.push({
        category: 'Overall trend',
        currentSpend: round2(recent[2].amount),
        shareOfTotal: null,
        potentialMonthlySaving: round2(recent[2].amount - recent[0].amount),
        tip: `Spending has risen for 3 months straight (${recent.map((m) => m.label).join(' → ')}) — worth checking what's driving it before it becomes the new normal.`,
      });
    }
  }

  // budget-based flag
  if (monthlyBudget && total > 0) {
    const latestMonth = monthlyTrend[monthlyTrend.length - 1];
    if (latestMonth && latestMonth.amount > monthlyBudget) {
      recs.push({
        category: 'Budget',
        currentSpend: round2(latestMonth.amount),
        shareOfTotal: null,
        potentialMonthlySaving: round2(latestMonth.amount - monthlyBudget),
        tip: `This month's spend (₹${round2(latestMonth.amount)}) is already past your ₹${monthlyBudget} monthly limit.`,
      });
    }
  }

  return recs;
}

async function personalizeSummary(recs, byCategory) {
  const fallback = recs.length
    ? `Focus on ${recs[0].category} first — small, consistent changes there add up the fastest.`
    : 'Not enough spending history yet for personalised tips — log a few more expenses first.';

  if (!recs.length) return fallback;

  try {
    const prompt = `A user's top spending categories are: ${JSON.stringify(byCategory.slice(0, 5))}. ` +
      `Candidate savings recommendations: ${JSON.stringify(recs)}. ` +
      `Write ONE short, encouraging, personalised sentence (max 30 words) telling them the single best place to start saving. Plain text, no markdown.`;
    const result = await withTimeout(model.generateContent(prompt), AI_TIMEOUT_MS);
    const text = result.response.text().trim();
    return text || fallback;
  } catch (err) {
    return fallback;
  }
}

module.exports = { buildRuleBasedRecommendations, personalizeSummary };