/**
 * utils/aiBudgetPrediction.js
 * Forecasts next month's group spend from recent history, and asks
 * Gemini for a short human-readable trend note, for budgetController.
 */
const mongoose = require('mongoose');
const Expense = require('../models/Expense');
const model = require('../config/gemini');
const { round2 } = require('./helpers');

const GEMINI_TIMEOUT_MS = 8000;

function withTimeout(promise, ms) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error('Gemini request timed out')), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

/** @param {string} groupId */
async function predictBudget(groupId) {
  const monthlyTotals = await getLastNMonthsTotals(groupId, 4);
  const amount = forecastNextMonth(monthlyTotals);
  const trendNote = await describeTrend(monthlyTotals, amount);

  const nextMonth = new Date();
  nextMonth.setMonth(nextMonth.getMonth() + 1);

  return {
    month: nextMonth.toLocaleDateString('en-IN', { month: 'short', year: 'numeric' }),
    amount: round2(amount),
    trendNote,
  };
}

/** Shortcut used by the "AI suggests ₹X" hint on the set-budget form. */
async function suggestBudget(groupId) {
  const forecast = await predictBudget(groupId);
  return forecast.amount;
}

async function getLastNMonthsTotals(groupId, n) {
  const start = new Date();
  start.setMonth(start.getMonth() - (n - 1));
  start.setDate(1);
  start.setHours(0, 0, 0, 0);

  const rows = await Expense.aggregate([
    { $match: { group: new mongoose.Types.ObjectId(groupId), date: { $gte: start } } },
    { $group: { _id: { y: { $year: '$date' }, m: { $month: '$date' } }, total: { $sum: '$amount' } } },
    { $sort: { '_id.y': 1, '_id.m': 1 } },
  ]);

  return rows.map((r) => r.total);
}

/** Recency-weighted average — recent months count more than older ones. */
function forecastNextMonth(totals) {
  if (!totals.length) return 0;
  const weights = totals.map((_, i) => i + 1);
  const weightSum = weights.reduce((a, b) => a + b, 0);
  const weighted = totals.reduce((sum, val, i) => sum + val * weights[i], 0);
  return weighted / weightSum;
}

async function describeTrend(totals, predicted) {
  if (totals.length < 2) return 'Not enough history yet — this is a first estimate.';

  const last = totals[totals.length - 1];
  const pctChange = last ? Math.round(((predicted - last) / last) * 100) : 0;
  const fallback = pctChange === 0
    ? 'steady, no change expected'
    : `${pctChange > 0 ? '↑' : '↓'} ${Math.abs(pctChange)}% vs last month`;

  try {
    const prompt = `A group's shared spending was ₹${last.toFixed(0)} last month and is forecast at ` +
      `₹${predicted.toFixed(0)} next month (${pctChange >= 0 ? '+' : ''}${pctChange}%). Write ONE short ` +
      `trend note (max 10 words, lower case, no trailing punctuation) like "up 12%, driven by dining out". ` +
      `Be plausible and generic about the cause since you don't know the category breakdown.`;
    const result = await withTimeout(model.generateContent(prompt), GEMINI_TIMEOUT_MS);
    return result.response.text().trim() || fallback;
  } catch (err) {
    return fallback;
  }
}

module.exports = { predictBudget, suggestBudget };