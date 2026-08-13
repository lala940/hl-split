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
 * Builds splits for a custom split type ('by amount', 'by percentage', or
 * 'by shares'), given the raw per-member inputs the client submitted.
 *
 * `inputs` is an array of { userId, value } where `value` means:
 *   - 'by amount'     → the exact rupee (etc.) amount that member owes
 *   - 'by percentage' → a percentage 0-100
 *   - 'by shares'      → a relative weight, e.g. 2:1:1 (need not sum to
 *                          anything in particular — shares are proportional)
 *
 * Throws AppError (400) on anything that doesn't add up, so the caller
 * can just let it propagate to catchAsync/errorHandler.
 *
 * The last computed share absorbs any rounding remainder (same approach
 * as buildEqualSplits) so splits always sum exactly to `amount`.
 */
function buildCustomSplits(amount, splitType, inputs, memberIds) {
  const total = Number(amount);
  const validMemberIds = new Set(memberIds.map((id) => idOf(id)));

  if (!Array.isArray(inputs) || !inputs.length) {
    throw new AppError(`Provide a split amount for each member when splitting "${splitType}".`, 400);
  }

  const cleaned = inputs
    .map((i) => ({ userId: idOf(i.userId ?? i.user), value: Number(i.value) }))
    .filter((i) => i.userId && !Number.isNaN(i.value) && i.value >= 0);

  const unknownMember = cleaned.find((i) => !validMemberIds.has(i.userId));
  if (unknownMember) {
    throw new AppError('One of the split entries is not a member of this group.', 400);
  }
  if (!cleaned.length) {
    throw new AppError('At least one valid split entry is required.', 400);
  }

  if (splitType === 'by amount') {
    const sum = round2(cleaned.reduce((s, i) => s + i.value, 0));
    if (Math.abs(sum - total) > 0.01) {
      throw new AppError(`Split amounts (${sum}) must add up to the total (${total}).`, 400);
    }
    // Force an exact match on the final entry so floating-point noise never
    // leaves the group's ledger a paisa off from the actual expense total.
    const splits = cleaned.map((i) => ({ user: i.userId, amount: round2(i.value) }));
    const drift = round2(total - splits.reduce((s, i) => s + i.amount, 0));
    if (drift !== 0 && splits.length) splits[splits.length - 1].amount = round2(splits[splits.length - 1].amount + drift);
    return splits;
  }

  if (splitType === 'by percentage') {
    const sum = round2(cleaned.reduce((s, i) => s + i.value, 0));
    if (Math.abs(sum - 100) > 0.5) {
      throw new AppError(`Split percentages (${sum}%) must add up to 100%.`, 400);
    }
    const splits = cleaned.map((i) => ({ user: i.userId, amount: round2((total * i.value) / 100) }));
    const drift = round2(total - splits.reduce((s, i) => s + i.amount, 0));
    if (drift !== 0 && splits.length) splits[splits.length - 1].amount = round2(splits[splits.length - 1].amount + drift);
    return splits;
  }

  if (splitType === 'by shares') {
    const totalShares = cleaned.reduce((s, i) => s + i.value, 0);
    if (totalShares <= 0) {
      throw new AppError('At least one member needs a positive number of shares.', 400);
    }
    const splits = cleaned.map((i) => ({ user: i.userId, amount: round2((total * i.value) / totalShares) }));
    const drift = round2(total - splits.reduce((s, i) => s + i.amount, 0));
    if (drift !== 0 && splits.length) splits[splits.length - 1].amount = round2(splits[splits.length - 1].amount + drift);
    return splits;
  }

  throw new AppError(`Unknown split type "${splitType}".`, 400);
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
  buildCustomSplits,
  paginate,
  round2,
  escapeRegex,
};