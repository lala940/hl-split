/**
 * utils/aiInsights.js
 * Aggregates real spending data (fast, DB-only), and separately asks
 * Gemini for a one-line natural-language summary for insightController.
 *
 * These two are intentionally split: the category/person/trend numbers
 * never need to wait on the Gemini network call, which can be slow
 * (or, under shared-API-key rate limiting, very slow). The controller
 * returns the numbers immediately and fetches the AI summary separately.
 */
const Expense = require('../models/Expense');
const model = require('../config/gemini');
const { round2 } = require('./helpers');

const AI_SUMMARY_TIMEOUT_MS = 6000; // never let a slow/rate-limited Gemini call hang the page

/**
 * @param {string} userId (currently unused directly — reserved for
 *   future per-user personalisation, e.g. "your" vs "the group's" spend)
 * @param {Array} groupIds group ids to include
 * @param {Date} [since] start of the range (defaults to 6 months ago, used by the Spending Insights page)
 */
async function computeSpendingData(userId, groupIds, since) {
  const now = new Date();
  const rangeStart = since || new Date(now.getFullYear(), now.getMonth() - 5, 1); // last 6 months by default

  const expenses = await Expense.find({ group: { $in: groupIds }, date: { $gte: rangeStart } })
    .populate('paidBy', 'name')
    .sort({ date: 1 });

  const byCategory = aggregateBy(expenses, (e) => e.category || 'Other');
  const byPerson = aggregateBy(expenses, (e) => (e.paidBy ? e.paidBy.name : 'Unknown'));
  const monthlyTrend = buildMonthlyTrend(expenses, rangeStart, now);

  return { byCategory, byPerson, monthlyTrend, expenseCount: expenses.length };
}

function aggregateBy(expenses, keyFn) {
  const totals = new Map();
  expenses.forEach((e) => {
    const key = keyFn(e) || 'Other';
    totals.set(key, (totals.get(key) || 0) + e.amount);
  });
  return Array.from(totals.entries())
    .map(([name, amount]) => ({ name, amount: round2(amount) }))
    .sort((a, b) => b.amount - a.amount);
}

function buildMonthlyTrend(expenses, start, end) {
  const months = [];
  const cursor = new Date(start.getFullYear(), start.getMonth(), 1);
  while (cursor <= end) {
    months.push({
      year: cursor.getFullYear(),
      month: cursor.getMonth(),
      label: cursor.toLocaleDateString('en-IN', { month: 'short' }),
      amount: 0,
    });
    cursor.setMonth(cursor.getMonth() + 1);
  }
  expenses.forEach((e) => {
    const d = new Date(e.date);
    const bucket = months.find((m) => m.year === d.getFullYear() && m.month === d.getMonth());
    if (bucket) bucket.amount += e.amount;
  });
  return months.map((m) => ({ label: m.label, amount: round2(m.amount) }));
}

function withTimeout(promise, ms) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error('Gemini request timed out')), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

function fallbackSummaryText(byCategory) {
  const fallbackTop = byCategory[0];
  return fallbackTop
    ? `${fallbackTop.name} is your biggest shared expense category over the last few months.`
    : 'Not enough data yet for an insight — log a few more expenses first.';
}

async function generateSummaryText({ byCategory, monthlyTrend }) {
  const fallback = fallbackSummaryText(byCategory);

  try {
    const prompt = `Given this group spending data — category totals: ${JSON.stringify(byCategory)}; ` +
      `monthly totals: ${JSON.stringify(monthlyTrend)} — write ONE short, friendly sentence ` +
      `(max 30 words) highlighting the most notable change or pattern. Plain text only, no markdown.`;
    const result = await withTimeout(model.generateContent(prompt), AI_SUMMARY_TIMEOUT_MS);
    const text = result.response.text().trim();
    return text || fallback;
  } catch (err) {
    return fallback;
  }
}

module.exports = { computeSpendingData, generateSummaryText, fallbackSummaryText };