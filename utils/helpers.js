/**
 * utils/helpers.js
 * Small stateless helpers shared by every controller. Re-exports
 * AppError from middleware/errorMiddleware.js so controllers only need
 * one import: const { catchAsync, AppError } = require('../utils/helpers');
 */
const { AppError } = require('../middleware/errorMiddleware');

/** Wraps an async route handler so rejected promises reach errorMiddleware. */
function catchAsync(fn) {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

function idOf(refOrDoc) {
  if (!refOrDoc) return null;
  return (refOrDoc._id ? refOrDoc._id : refOrDoc).toString();
}

/**
 * Net amount the given user is owed (positive) or owes (negative) for a
 * single populated expense (expense.paidBy and expense.splits[].user may
 * be raw ObjectIds or populated documents — both are handled).
 */
function calculateNetBalance(expense, userId) {
  const uid = userId.toString();
  const paidById = idOf(expense.paidBy);
  const splits = expense.splits || [];
  const mySplit = splits.find((s) => idOf(s.user) === uid);
  const myShare = mySplit ? mySplit.amount : 0;

  if (paidById === uid) {
    // I paid — I'm owed back everyone else's share of this expense
    const othersShare = splits.reduce((sum, s) => (idOf(s.user) === uid ? sum : sum + s.amount), 0);
    return round2(othersShare);
  }
  // Someone else paid — I owe my own share (0 if I'm not in the split)
  return round2(-myShare);
}

/**
 * Aggregates net balances across many expenses for every member of a
 * group. Returns [{ userId, netAmount }], positive = owed to them.
 */
function calculateGroupBalances(expenses, memberIds) {
  const totals = new Map(memberIds.map((id) => [idOf(id), 0]));

  expenses.forEach((expense) => {
    const paidById = idOf(expense.paidBy);
    (expense.splits || []).forEach((split) => {
      const uid = idOf(split.user);
      if (uid === paidById) return; // the payer doesn't owe themselves
      totals.set(uid, round2((totals.get(uid) || 0) - split.amount));
      totals.set(paidById, round2((totals.get(paidById) || 0) + split.amount));
    });
  });

  return Array.from(totals.entries()).map(([userId, netAmount]) => ({ userId, netAmount }));
}

/**
 * Turns a group's per-member net balances into the smallest practical set
 * of actual payments that settles everyone up.
 *
 * Without this, a group only ever sees each member's overall net position
 * (e.g. "Aisha: -1180, Rohan: +520, You: +660") — which, with 3+ members,
 * does NOT tell you who should actually pay whom. Showing Aisha's -1180
 * next to your own balance as if it were a debt owed directly to you (the
 * old per-pair display in groupController.getGroupById) is misleading
 * the moment there's a third member in the mix, since Aisha's -1180 is
 * split across everyone she owes, not just you.
 *
 * Algorithm: greedily match the largest creditor with the largest debtor,
 * settle as much of that pair as possible, repeat. This isn't guaranteed
 * to find the mathematically fewest possible transactions in every case
 * (that's an NP-hard partition problem), but it's the standard, simple,
 * "good enough" approach used by real splitting apps and is provably at
 * most (n-1) transactions for n members, vs. up to n*(n-1)/2 pairwise
 * debts without any simplification.
 *
 * @param {Array<{userId, netAmount}>} balances - netAmount > 0 means owed money, < 0 means owes money
 * @returns {Array<{from, to, amount}>} - `from` owes `to` exactly `amount`
 */
function simplifyDebts(balances) {
  // Work on a mutable copy so repeated calls (e.g. in tests) don't mutate the caller's array.
  const creditors = [];
  const debtors = [];

  balances.forEach(({ userId, netAmount }) => {
    const amt = round2(netAmount);
    if (amt > 0.005) creditors.push({ userId, amount: amt });
    else if (amt < -0.005) debtors.push({ userId, amount: -amt }); // store as a positive "owes this much"
  });

  // Largest first — pairing the biggest debtor with the biggest creditor
  // first is what keeps the transaction count low.
  creditors.sort((a, b) => b.amount - a.amount);
  debtors.sort((a, b) => b.amount - a.amount);

  const transactions = [];
  let ci = 0;
  let di = 0;

  while (ci < creditors.length && di < debtors.length) {
    const creditor = creditors[ci];
    const debtor = debtors[di];
    const settled = round2(Math.min(creditor.amount, debtor.amount));

    if (settled > 0) {
      transactions.push({ from: debtor.userId, to: creditor.userId, amount: settled });
      creditor.amount = round2(creditor.amount - settled);
      debtor.amount = round2(debtor.amount - settled);
    }

    // A near-zero leftover here is float noise, not a real remaining
    // balance — advance past it rather than looping on a 0.00 vs 0.01
    // mismatch forever.
    if (creditor.amount <= 0.005) ci += 1;
    if (debtor.amount <= 0.005) di += 1;
  }

  return transactions;
}

/**
 * Splits an amount equally among member ids. The last share absorbs any
 * rounding remainder so the splits always sum exactly to `amount`.
 */
function buildEqualSplits(amount, memberIds) {
  const total = Number(amount);
  const count = memberIds.length || 1;
  const share = Math.floor((total / count) * 100) / 100;

  const splits = memberIds.map((id) => ({ user: id, amount: share }));
  const remainder = round2(total - share * count);
  if (remainder !== 0 && splits.length) {
    splits[splits.length - 1].amount = round2(splits[splits.length - 1].amount + remainder);
  }
  return splits;
}

function round2(n) {
  return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
}

/**
 * Escapes regex metacharacters so user-supplied search text can be used
 * safely inside a MongoDB $regex filter (e.g. expense search). Without
 * this, a crafted input like "(a+)+$" can trigger catastrophic
 * backtracking (ReDoS) and hang the request — or worse, the whole
 * event loop, since Node's regex engine runs synchronously.
 */
function escapeRegex(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function paginate(query, { page = 1, limit = 20 } = {}) {
  const skip = (Math.max(1, Number(page)) - 1) * Number(limit);
  return query.skip(skip).limit(Number(limit));
}

module.exports = {
  AppError,
  catchAsync,
  calculateNetBalance,
  calculateGroupBalances,
  simplifyDebts,
  buildEqualSplits,
  paginate,
  round2,
  escapeRegex,
};