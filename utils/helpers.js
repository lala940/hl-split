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
  buildEqualSplits,
  paginate,
  round2,
  escapeRegex,
};