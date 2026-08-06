/**
 * utils/aiFinancialAdvisor.js
 * Powers the "AI Financial Advisor" chat — gathers the user's real
 * group-expense data (spending by category/person, current balances,
 * budget status) and feeds it to Gemini alongside the conversation so
 * far, so answers are grounded in their actual numbers instead of
 * generic advice.
 */
const Group = require('../models/Group');
const Expense = require('../models/Expense');
const Budget = require('../models/Budget');
const { calculateGroupBalances, round2 } = require('./helpers');
const { computeSpendingData } = require('./aiInsights');
const model = require('../config/gemini');

const GEMINI_TIMEOUT_MS = 10000;
const MAX_HISTORY_TURNS = 8; // keep the prompt small and fast

function withTimeout(promise, ms) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error('Gemini request timed out')), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

/** Pulls together a compact snapshot of the user's real finances across all their groups. */
async function buildFinancialSnapshot(userId) {
  const groups = await Group.find({ 'members.user': userId }).populate('members.user', 'name');
  const groupIds = groups.map((g) => g._id);

  if (!groupIds.length) {
    return { hasData: false, summary: 'This user has no groups or expenses yet.' };
  }

  const since = new Date();
  since.setMonth(since.getMonth() - 2); // last ~3 months, keeps the prompt light
  const { byCategory, byPerson, expenseCount } = await computeSpendingData(userId, groupIds, since);

  const budgets = await Budget.find({ group: { $in: groupIds } });
  const budgetByGroup = Object.fromEntries(budgets.map((b) => [b.group.toString(), b]));

  const startOfMonth = new Date();
  startOfMonth.setDate(1);
  startOfMonth.setHours(0, 0, 0, 0);

  const groupSummaries = await Promise.all(
    groups.map(async (group) => {
      const expenses = await Expense.find({ group: group._id });
      const balances = calculateGroupBalances(expenses, group.members.map((m) => m.user._id))
        .filter((b) => b.userId.toString() !== userId.toString())
        .map((b) => ({
          with: group.members.find((m) => m.user._id.toString() === b.userId.toString())?.user.name || 'someone',
          netAmount: round2(b.netAmount), // positive = they're owed / you owe them, per the app's existing convention
        }));

      const budget = budgetByGroup[group._id.toString()];
      let budgetStatus = null;
      if (budget) {
        const spentAgg = await Expense.aggregate([
          { $match: { group: group._id, date: { $gte: startOfMonth } } },
          { $group: { _id: null, total: { $sum: '$amount' } } },
        ]);
        const spent = spentAgg[0] ? round2(spentAgg[0].total) : 0;
        budgetStatus = { monthlyLimit: budget.monthlyLimit, spentThisMonth: spent };
      }

      return { groupName: group.name, balances, budgetStatus };
    })
  );

  return {
    hasData: expenseCount > 0,
    summary: {
      last3MonthsByCategory: byCategory,
      last3MonthsByPerson: byPerson,
      groups: groupSummaries,
    },
  };
}

/**
 * @param {string} userId
 * @param {string} message  the user's latest chat message
 * @param {Array<{role:'user'|'assistant', content:string}>} [history]
 */
async function askFinancialAdvisor(userId, message, history = []) {
  const snapshot = await buildFinancialSnapshot(userId);

  if (!snapshot.hasData) {
    return "You don't have any logged expenses yet, so I don't have anything to analyze. " +
      'Add a few expenses to a group first, then come back and ask me things like ' +
      '"where is most of my money going?" or "how can I cut my monthly spend?".';
  }

  const trimmedHistory = history.slice(-MAX_HISTORY_TURNS);
  const historyText = trimmedHistory
    .map((turn) => `${turn.role === 'user' ? 'User' : 'Advisor'}: ${turn.content}`)
    .join('\n');

  const prompt = `You are a friendly, practical financial advisor inside a group-expense-splitting
app called HL Split. Answer the user's question using ONLY the financial data below — don't
invent numbers. You can offer practical, general budgeting suggestions (e.g. "consider capping
dining out"), but keep them grounded in what the data actually shows. If the data can't answer
the question, say so plainly instead of guessing. Keep answers conversational and under 120 words
unless the user clearly wants more detail. Do not use markdown headers or bullet-heavy formatting —
write like a person talking, short paragraphs are fine.

FINANCIAL DATA (JSON):
${JSON.stringify(snapshot.summary)}

${historyText ? `CONVERSATION SO FAR:\n${historyText}\n` : ''}
User: ${message}
Advisor:`;

  try {
    const result = await withTimeout(model.generateContent(prompt), GEMINI_TIMEOUT_MS);
    const text = result.response.text().trim();
    return text || "Sorry, I couldn't come up with an answer for that — try rephrasing your question.";
  } catch (err) {
    console.error('[aiFinancialAdvisor] Gemini call failed:', err?.status || err?.code || '', err?.message || err);
    const msg = String(err?.message || '');
    if (/API key not valid|API_KEY_INVALID|401|403/i.test(msg)) {
      throw new Error('The Gemini API key is missing or invalid. Check GEMINI_API_KEY in your .env file.');
    }
    if (/429|quota|rate/i.test(msg)) {
      throw new Error("I'm getting rate-limited right now. Give it a moment and try again.");
    }
    throw new Error("Couldn't reach the AI advisor right now. Please try again in a moment.");
  }
}

module.exports = { askFinancialAdvisor };