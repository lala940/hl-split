const RecurringExpense = require('../models/RecurringExpense');
const Group = require('../models/Group');
const Expense = require('../models/Expense');
const notificationController = require('./notificationController');
const { catchAsync, AppError, buildEqualSplits, buildCustomSplits, round2 } = require('../utils/helpers');

/** Advances a date by one occurrence of the given frequency. */
function nextOccurrence(date, frequency) {
  const d = new Date(date);
  if (frequency === 'weekly') d.setDate(d.getDate() + 7);
  else if (frequency === 'yearly') d.setFullYear(d.getFullYear() + 1);
  else d.setMonth(d.getMonth() + 1); // monthly (default)
  return d;
}

// POST /api/recurring-expenses
exports.createRecurringExpense = catchAsync(async (req, res, next) => {
  const { description, amount, groupId, category, paidBy, splitType, splits, frequency, startDate, endDate } = req.body;

  if (!description || !amount || !groupId || !frequency) {
    return next(new AppError('Description, amount, group and frequency are required.', 400));
  }
  if (Number(amount) <= 0) {
    return next(new AppError('Amount must be greater than zero.', 400));
  }
  if (!['weekly', 'monthly', 'yearly'].includes(frequency)) {
    return next(new AppError('Frequency must be weekly, monthly or yearly.', 400));
  }

  const group = await Group.findOne({ _id: groupId, 'members.user': req.user.id });
  if (!group) return next(new AppError('Group not found.', 404));

  const resolvedSplitType = splitType || 'equally';
  const memberIds = group.members.map((m) => m.user);

  // Validate the split shape up-front (using today's members) so a typo'd
  // split doesn't sit silently broken until the scheduler tries — and fails
  // — to use it weeks from now.
  if (resolvedSplitType === 'equally') {
    buildEqualSplits(amount, memberIds);
  } else {
    buildCustomSplits(amount, resolvedSplitType, (splits || []).map((s) => ({ userId: s.userId, value: s.value })), memberIds);
  }

  const start = startDate ? new Date(startDate) : new Date();

  const recurring = await RecurringExpense.create({
    description,
    amount,
    group: groupId,
    category: category || 'Other',
    paidBy: paidBy && paidBy !== 'You' ? paidBy : req.user.id,
    splitType: resolvedSplitType,
    splitInputs: resolvedSplitType === 'equally' ? [] : (splits || []).map((s) => ({ user: s.userId, value: s.value })),
    frequency,
    startDate: start,
    endDate: endDate ? new Date(endDate) : null,
    nextRunAt: start,
    createdBy: req.user.id,
  });

  res.status(201).json(recurring);
});

// GET /api/recurring-expenses
exports.getRecurringExpenses = catchAsync(async (req, res) => {
  const groups = await Group.find({ 'members.user': req.user.id }).select('_id name currency');
  const groupIds = groups.map((g) => g._id);
  const groupById = Object.fromEntries(groups.map((g) => [g._id.toString(), g]));

  const items = await RecurringExpense.find({ group: { $in: groupIds } }).sort({ nextRunAt: 1 });

  res.status(200).json(
    items.map((r) => ({
      id: r._id,
      description: r.description,
      amount: r.amount,
      currency: groupById[r.group.toString()] ? groupById[r.group.toString()].currency : 'INR',
      groupId: r.group,
      groupName: groupById[r.group.toString()] ? groupById[r.group.toString()].name : 'Group',
      category: r.category,
      frequency: r.frequency,
      nextRunAt: r.nextRunAt,
      endDate: r.endDate,
      active: r.active,
      generatedCount: r.generatedCount,
    }))
  );
});

// PATCH /api/recurring-expenses/:id  — pause/resume, or edit amount/frequency/endDate
exports.updateRecurringExpense = catchAsync(async (req, res, next) => {
  const allowed = ['description', 'amount', 'category', 'frequency', 'endDate', 'active'];
  const updates = {};
  allowed.forEach((key) => { if (req.body[key] !== undefined) updates[key] = req.body[key]; });

  const recurring = await RecurringExpense.findOneAndUpdate(
    { _id: req.params.id, createdBy: req.user.id },
    updates,
    { new: true, runValidators: true }
  );
  if (!recurring) return next(new AppError('Recurring expense not found.', 404));

  res.status(200).json(recurring);
});

// DELETE /api/recurring-expenses/:id
exports.deleteRecurringExpense = catchAsync(async (req, res, next) => {
  const recurring = await RecurringExpense.findOneAndDelete({ _id: req.params.id, createdBy: req.user.id });
  if (!recurring) return next(new AppError('Recurring expense not found.', 404));

  res.status(204).json(null);
});

/**
 * Finds every active recurring template whose next occurrence is due,
 * generates a real Expense for it, advances nextRunAt, and deactivates
 * anything that's passed its endDate. Called by
 * utils/recurringExpenseScheduler.js on a daily cron tick — exported
 * separately (rather than only reachable via HTTP) so the scheduler and
 * any future manual/admin trigger can both call the exact same logic.
 */
async function runDueRecurringExpenses() {
  const due = await RecurringExpense.find({ active: true, nextRunAt: { $lte: new Date() } });
  let created = 0;

  for (const recurring of due) {
    try {
      const group = await Group.findById(recurring.group);
      if (!group) {
        recurring.active = false; // group was deleted — nothing left to bill
        await recurring.save();
        continue;
      }

      const memberIds = group.members.map((m) => m.user);
      const splits = recurring.splitType === 'equally'
        ? buildEqualSplits(recurring.amount, memberIds)
        : buildCustomSplits(
            recurring.amount,
            recurring.splitType,
            recurring.splitInputs.map((s) => ({ userId: s.user, value: s.value })),
            memberIds
          );

      await Expense.create({
        description: recurring.description,
        amount: recurring.amount,
        date: recurring.nextRunAt,
        group: recurring.group,
        category: recurring.category,
        paidBy: recurring.paidBy,
        splitType: recurring.splitType,
        splits,
        createdBy: recurring.createdBy,
      });

      created += 1;
      recurring.lastRunAt = new Date();
      recurring.generatedCount = (recurring.generatedCount || 0) + 1;
      recurring.nextRunAt = nextOccurrence(recurring.nextRunAt, recurring.frequency);
      if (recurring.endDate && recurring.nextRunAt > recurring.endDate) {
        recurring.active = false;
      }
      await recurring.save();

      // Best-effort — a notification failure shouldn't stop the expense
      // itself from having been recorded.
      try {
        await Promise.all(
          group.members.map((m) =>
            notificationController.create({
              user: m.user,
              title: `"${recurring.description}" was added automatically`,
              subtitle: `${group.name} · repeats ${recurring.frequency}`,
              iconText: 'R',
              color: '#8A6D00',
            })
          )
        );
      } catch (notifyErr) {
        console.warn('Recurring expense notification failed:', notifyErr.message);
      }
    } catch (err) {
      // One broken template (e.g. a member left and splits no longer
      // validate) shouldn't stop the rest of the batch from running.
      console.error(`Recurring expense ${recurring._id} failed to run:`, err.message);
    }
  }

  return created;
}

exports.runDueRecurringExpenses = runDueRecurringExpenses;