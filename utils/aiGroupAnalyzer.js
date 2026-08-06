/**
 * utils/aiGroupAnalyzer.js
 * Deep-dive analysis of a single group's spending: contribution fairness,
 * category mix, the most efficient way to settle up (debt simplification),
 * and a short Gemini-written narrative tying it together (with a fallback).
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

/** How much each member actually paid vs. their "fair share" of the group's total spend. */
function computeContributionFairness(expenses, members) {
  const total = expenses.reduce((s, e) => s + e.amount, 0);
  const fairShare = total / (members.length || 1);

  const paidByMember = new Map(members.map((m) => [m.id.toString(), 0]));
  expenses.forEach((e) => {
    const payerId = e.paidBy ? e.paidBy.toString() : null;
    if (payerId && paidByMember.has(payerId)) {
      paidByMember.set(payerId, paidByMember.get(payerId) + e.amount);
    }
  });

  return members
    .map((m) => {
      const paid = paidByMember.get(m.id.toString()) || 0;
      return {
        userId: m.id,
        name: m.name,
        paid: round2(paid),
        fairShare: round2(fairShare),
        deviation: round2(paid - fairShare), // positive = paid more than their fair share
      };
    })
    .sort((a, b) => b.deviation - a.deviation);
}

/** Greedy minimum-transaction settlement: fewest payments to zero everyone out. */
function simplifyDebts(balances) {
  // balances: [{ userId, name, netAmount }] positive = owed to them, negative = they owe
  const creditors = balances.filter((b) => b.netAmount > 0.01).map((b) => ({ ...b })).sort((a, b) => b.netAmount - a.netAmount);
  const debtors = balances.filter((b) => b.netAmount < -0.01).map((b) => ({ ...b, netAmount: -b.netAmount })).sort((a, b) => b.netAmount - a.netAmount);

  const transactions = [];
  let i = 0;
  let j = 0;
  while (i < debtors.length && j < creditors.length) {
    const pay = Math.min(debtors[i].netAmount, creditors[j].netAmount);
    if (pay > 0.01) {
      transactions.push({ from: debtors[i].name, to: creditors[j].name, amount: round2(pay) });
    }
    debtors[i].netAmount = round2(debtors[i].netAmount - pay);
    creditors[j].netAmount = round2(creditors[j].netAmount - pay);
    if (debtors[i].netAmount <= 0.01) i++;
    if (creditors[j].netAmount <= 0.01) j++;
  }
  return transactions;
}

function categoryBreakdown(expenses) {
  const totals = new Map();
  expenses.forEach((e) => {
    const cat = e.category || 'Other';
    totals.set(cat, (totals.get(cat) || 0) + e.amount);
  });
  return Array.from(totals.entries())
    .map(([name, amount]) => ({ name, amount: round2(amount) }))
    .sort((a, b) => b.amount - a.amount);
}

/**
 * @param {Object} group { name, members: [{id, name}] }
 * @param {Array} expenses [{ amount, category, paidBy(ObjectId), date }]
 * @param {Array} balances [{ userId, name, netAmount }] — outstanding, unsettled balances
 */
function analyzeGroupSpending(group, expenses, balances) {
  const total = round2(expenses.reduce((s, e) => s + e.amount, 0));
  const fairness = computeContributionFairness(expenses, group.members);
  const settlementPlan = simplifyDebts(balances);
  const categories = categoryBreakdown(expenses);

  const mostFrequentPayerCounts = new Map();
  expenses.forEach((e) => {
    const id = e.paidBy ? e.paidBy.toString() : null;
    if (id) mostFrequentPayerCounts.set(id, (mostFrequentPayerCounts.get(id) || 0) + 1);
  });
  let mostFrequentPayer = null;
  let maxCount = 0;
  mostFrequentPayerCounts.forEach((count, id) => {
    if (count > maxCount) {
      maxCount = count;
      const member = group.members.find((m) => m.id.toString() === id);
      mostFrequentPayer = member ? member.name : null;
    }
  });

  return {
    totalSpend: total,
    expenseCount: expenses.length,
    avgPerExpense: expenses.length ? round2(total / expenses.length) : 0,
    topCategory: categories[0] || null,
    categories,
    contributionFairness: fairness,
    mostFrequentPayer,
    settlementPlan, // fewest-transactions way to zero out balances
  };
}

async function generateGroupNarrative(groupName, analysis) {
  const skewed = analysis.contributionFairness.filter((f) => Math.abs(f.deviation) > analysis.totalSpend * 0.1);
  const fallback = skewed.length
    ? `${skewed[0].name} has ${skewed[0].deviation > 0 ? 'paid more than' : 'paid less than'} their fair share in "${groupName}" — ` +
      `${analysis.settlementPlan.length} payment${analysis.settlementPlan.length === 1 ? '' : 's'} would settle everyone up.`
    : `Spending in "${groupName}" is fairly balanced across members — ${analysis.settlementPlan.length} payment${analysis.settlementPlan.length === 1 ? '' : 's'} left to settle up.`;

  try {
    const prompt = `Analyze this shared-expense group data and write ONE short, friendly sentence (max 35 words, plain text, no markdown) ` +
      `highlighting the most useful takeaway (fairness, a spending pattern, or the settlement plan): ` +
      `${JSON.stringify({ groupName, totalSpend: analysis.totalSpend, topCategory: analysis.topCategory, contributionFairness: analysis.contributionFairness, settlementPlan: analysis.settlementPlan })}`;
    const result = await withTimeout(model.generateContent(prompt), AI_TIMEOUT_MS);
    const text = result.response.text().trim();
    return text || fallback;
  } catch (err) {
    return fallback;
  }
}

module.exports = { analyzeGroupSpending, generateGroupNarrative, simplifyDebts };