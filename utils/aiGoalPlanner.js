/**
 * utils/aiGoalPlanner.js
 * Given a savings goal and the user's real recent spending, works out how
 * much they need to save per month to hit it on time, whether that's
 * realistic against their current spend, and a couple of concrete tips.
 * The math is deterministic; Gemini only writes the encouraging one-liner.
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

function monthsBetween(now, target) {
  const months = (target.getFullYear() - now.getFullYear()) * 12 + (target.getMonth() - now.getMonth());
  // partial current month still counts as a month of runway, and a goal due "this month" needs at least 1
  return Math.max(1, months + (target.getDate() >= now.getDate() ? 1 : 0));
}

/**
 * @param {Object} goal { title, targetAmount, currentAmount, targetDate }
 * @param {number} avgMonthlySpend the user's recent average monthly spend across their groups (for feasibility context)
 */
function computeGoalPlan(goal, avgMonthlySpend) {
  const now = new Date();
  const target = new Date(goal.targetDate);
  const remaining = Math.max(0, goal.targetAmount - goal.currentAmount);
  const monthsLeft = monthsBetween(now, target);
  const requiredMonthly = round2(remaining / monthsLeft);
  const progressPercent = goal.targetAmount > 0 ? round2((goal.currentAmount / goal.targetAmount) * 100) : 0;

  // feasibility: compare the required monthly saving against a rough affordability line —
  // if it's a large multiple of what they already spend in a month, it's a stretch.
  let feasibility = 'comfortable';
  if (avgMonthlySpend > 0) {
    const ratio = requiredMonthly / avgMonthlySpend;
    if (ratio > 0.5) feasibility = 'ambitious';
    if (ratio > 1) feasibility = 'stretch';
  }

  const tips = [];
  if (remaining <= 0) {
    tips.push('This goal is already fully funded — consider marking it achieved.');
  } else {
    tips.push(`Setting aside ₹${requiredMonthly}/month keeps you exactly on track for ${target.toLocaleDateString('en-IN', { month: 'short', year: 'numeric' })}.`);
    if (feasibility === 'stretch') {
      tips.push('That\'s more than your typical monthly spend — consider pushing the target date out or increasing your starting amount.');
    } else if (feasibility === 'ambitious') {
      tips.push('That\'s a meaningful chunk of your usual spending — a small cut in your top category would make this easier.');
    }
    if (monthsLeft > 6) {
      tips.push('You have a long runway — a small automatic transfer each payday makes this nearly effortless.');
    }
  }

  return {
    remaining: round2(remaining),
    monthsLeft,
    requiredMonthly,
    progressPercent,
    feasibility,
    tips,
  };
}

async function generateEncouragement(goal, plan) {
  const fallback = plan.remaining <= 0
    ? `"${goal.title}" is fully funded — nice work!`
    : `Save ₹${plan.requiredMonthly}/month and "${goal.title}" is on track for ${new Date(goal.targetDate).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' })}.`;

  try {
    const prompt = `A user has a savings goal: "${goal.title}", target ₹${goal.targetAmount}, currently saved ₹${goal.currentAmount}, ` +
      `due ${new Date(goal.targetDate).toDateString()}. Plan: needs ₹${plan.requiredMonthly}/month, feasibility is "${plan.feasibility}", ` +
      `${plan.progressPercent}% funded already. Write ONE short, warm, motivating sentence (max 30 words, plain text, no markdown).`;
    const result = await withTimeout(model.generateContent(prompt), AI_TIMEOUT_MS);
    const text = result.response.text().trim();
    return text || fallback;
  } catch (err) {
    return fallback;
  }
}

module.exports = { computeGoalPlan, generateEncouragement };