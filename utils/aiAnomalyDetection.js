/**
 * utils/aiAnomalyDetection.js
 * Flags expenses that look unusual for a group — statistically (far outside
 * the normal range for their category) or structurally (near-duplicate
 * entries, which is the most common real-world "double charge" mistake/fraud
 * pattern). The stats are computed locally (fast, deterministic); Gemini is
 * only used to phrase a short human-readable reason, with a safe fallback.
 */
const model = require('../config/gemini');
const { round2 } = require('./helpers');

const AI_TIMEOUT_MS = 6000;
const MIN_SAMPLES_FOR_STATS = 4; // need a handful of expenses in a category before "unusual" means anything

function withTimeout(promise, ms) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error('Gemini request timed out')), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

function mean(nums) {
  return nums.reduce((s, n) => s + n, 0) / (nums.length || 1);
}

function stddev(nums, avg) {
  if (nums.length < 2) return 0;
  const variance = nums.reduce((s, n) => s + (n - avg) ** 2, 0) / (nums.length - 1);
  return Math.sqrt(variance);
}

/**
 * @param {Array} expenses populated Expense docs (needs description, amount, category, date, paidBy.name)
 * @returns {Array} flagged anomalies, richest-signal first
 */
function detectStatisticalAndDuplicateAnomalies(expenses) {
  const flags = [];

  // --- 1. category outliers (z-score) ---
  const byCategory = new Map();
  expenses.forEach((e) => {
    const cat = e.category || 'Other';
    if (!byCategory.has(cat)) byCategory.set(cat, []);
    byCategory.get(cat).push(e);
  });

  byCategory.forEach((catExpenses) => {
    if (catExpenses.length < MIN_SAMPLES_FOR_STATS) return;
    const amounts = catExpenses.map((e) => e.amount);
    const avg = mean(amounts);
    const sd = stddev(amounts, avg);
    if (sd === 0) return;

    catExpenses.forEach((e) => {
      const z = (e.amount - avg) / sd;
      if (z >= 2.5) {
        flags.push({
          expenseId: e._id,
          description: e.description,
          amount: e.amount,
          category: e.category,
          date: e.date,
          paidBy: e.paidBy ? e.paidBy.name : 'Someone',
          reasonCode: 'unusually_high',
          severity: z >= 4 ? 'high' : 'medium',
          detail: `₹${round2(e.amount)} is far above the typical ₹${round2(avg)} for "${e.category}" in this group.`,
        });
      }
    });
  });

  // --- 2. likely duplicates: same amount + same payer within 48 hours ---
  const sorted = [...expenses].sort((a, b) => new Date(a.date) - new Date(b.date));
  for (let i = 0; i < sorted.length; i++) {
    for (let j = i + 1; j < sorted.length; j++) {
      const a = sorted[i];
      const b = sorted[j];
      const hoursApart = Math.abs(new Date(b.date) - new Date(a.date)) / 36e5;
      if (hoursApart > 48) break; // sorted by date, nothing further will be closer
      const samePayer = (a.paidBy ? a.paidBy._id?.toString() : null) === (b.paidBy ? b.paidBy._id?.toString() : null);
      if (samePayer && a.amount === b.amount && a.description.trim().toLowerCase() === b.description.trim().toLowerCase()) {
        flags.push({
          expenseId: b._id,
          description: b.description,
          amount: b.amount,
          category: b.category,
          date: b.date,
          paidBy: b.paidBy ? b.paidBy.name : 'Someone',
          reasonCode: 'possible_duplicate',
          severity: 'high',
          detail: `Looks like a repeat of "${a.description}" (₹${round2(a.amount)}) logged ${Math.round(hoursApart)}h earlier by the same person.`,
        });
      }
    }
  }

  // de-dupe by expenseId, keep highest severity, cap the list
  const bySeverity = { high: 3, medium: 2, low: 1 };
  const merged = new Map();
  flags.forEach((f) => {
    const existing = merged.get(f.expenseId.toString());
    if (!existing || bySeverity[f.severity] > bySeverity[existing.severity]) {
      merged.set(f.expenseId.toString(), f);
    }
  });

  return Array.from(merged.values()).sort((a, b) => bySeverity[b.severity] - bySeverity[a.severity]).slice(0, 25);
}

/** Adds one short Gemini-written headline summarising the flagged items; falls back to a plain sentence. */
async function summarizeAnomalies(flags) {
  if (!flags.length) return 'Nothing unusual — recent expenses all look consistent with this group\'s normal spending.';

  const fallback = `${flags.length} expense${flags.length > 1 ? 's look' : ' looks'} worth a second look — ` +
    `${flags.filter((f) => f.reasonCode === 'possible_duplicate').length} possible duplicate(s) and ` +
    `${flags.filter((f) => f.reasonCode === 'unusually_high').length} unusually large amount(s).`;

  try {
    const prompt = `Given these flagged expense anomalies for a shared-expense group: ${JSON.stringify(
      flags.slice(0, 10).map((f) => ({ description: f.description, amount: f.amount, category: f.category, reason: f.reasonCode }))
    )} — write ONE short, plain-English sentence (max 30 words) summarising what a user should check first. No markdown.`;
    const result = await withTimeout(model.generateContent(prompt), AI_TIMEOUT_MS);
    const text = result.response.text().trim();
    return text || fallback;
  } catch (err) {
    return fallback;
  }
}

module.exports = { detectStatisticalAndDuplicateAnomalies, summarizeAnomalies };