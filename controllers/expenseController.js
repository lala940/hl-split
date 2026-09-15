const Expense = require('../models/Expense');
const Group = require('../models/Group');
const Budget = require('../models/Budget');
const notificationController = require('./notificationController');
const { catchAsync, AppError, buildEqualSplits, buildCustomSplits, escapeRegex } = require('../utils/helpers');
const { parseVoiceExpense } = require('../utils/aiVoiceExpenseParser');
const { parseSearchQuery } = require('../utils/aiExpenseSearch');
const { sendMail } = require('../utils/emailSender');

// POST /api/expenses/parse-voice
exports.parseVoiceExpense = catchAsync(async (req, res, next) => {
  const { transcript } = req.body;
  if (!transcript || !transcript.trim()) {
    return next(new AppError('No speech text was provided.', 400));
  }

  const parsed = await parseVoiceExpense(transcript);
  res.status(200).json(parsed);
});

// GET /api/expenses/search?q=<natural language query>&group=<optional id>
// Natural Language Expense Search — turns a free-text query like
// "food expenses over 500 last month paid by Rahul" into structured
// filters, then runs the same query the regular expense list uses.
exports.searchExpenses = catchAsync(async (req, res, next) => {
  const { q, group } = req.query;
  if (!q || !q.trim()) {
    return next(new AppError('A search query is required.', 400));
  }

  const userGroups = await Group.find({ 'members.user': req.user.id }).populate('members.user', 'name');
  const groupIds = userGroups.map((g) => g._id.toString());
  const groupNameById = Object.fromEntries(userGroups.map((g) => [g._id.toString(), g.name]));
  const groupCurrencyById = Object.fromEntries(userGroups.map((g) => [g._id.toString(), g.currency || 'INR']));

  // If a specific group was requested, it must be one the user is actually
  // in — otherwise `group` could be any group id at all and this would
  // return that group's full expense list (amounts, descriptions, who
  // paid) to someone who was never a member of it.
  if (group && !groupIds.includes(group)) {
    return next(new AppError('Group not found.', 404));
  }

  const scopedGroups = group ? userGroups.filter((g) => g._id.toString() === group) : userGroups;
  const memberNames = Array.from(
    new Set(scopedGroups.flatMap((g) => g.members.map((m) => m.user.name).filter(Boolean)))
  );

  const parsed = await parseSearchQuery(q.trim(), memberNames);

  const filter = { group: { $in: group ? [group] : groupIds } };
  if (parsed.category) filter.category = parsed.category;
  if (parsed.minAmount != null || parsed.maxAmount != null) {
    filter.amount = {};
    if (parsed.minAmount != null) filter.amount.$gte = parsed.minAmount;
    if (parsed.maxAmount != null) filter.amount.$lte = parsed.maxAmount;
  }
  if (parsed.from || parsed.to) {
    filter.date = {};
    if (parsed.from) filter.date.$gte = parsed.from;
    if (parsed.to) filter.date.$lte = parsed.to;
  }
  if (parsed.keyword) filter.description = { $regex: escapeRegex(parsed.keyword), $options: 'i' };

  let expenses = await Expense.find(filter).populate('paidBy', 'name').sort({ date: -1 }).limit(200);

  if (parsed.personName) {
    expenses = expenses.filter((e) => e.paidBy && e.paidBy.name.toLowerCase() === parsed.personName.toLowerCase());
  }

  res.status(200).json({
    query: q,
    interpretedAs: parsed,
    results: expenses.map((exp) => ({
      id: exp._id,
      date: exp.date,
      description: exp.description,
      groupName: groupNameById[exp.group.toString()] || 'Group',
      paidBy: exp.paidBy && exp.paidBy._id.toString() === req.user.id ? 'You' : (exp.paidBy ? exp.paidBy.name : 'Someone'),
      amount: exp.amount,
      currency: groupCurrencyById[exp.group.toString()] || 'INR',
      category: exp.category,
    })),
  });
});

// POST /api/expenses
// body.splits (only when splitType isn't 'equally'): [{ userId, value }, ...]
// where `value` means an exact amount, a percentage, or a share weight
// depending on splitType — see utils/helpers.buildCustomSplits.
exports.addExpense = catchAsync(async (req, res, next) => {
  const { description, amount, date, groupId, category, paidBy, splitType, splits: splitInputs } = req.body;
  const isPersonal = req.body.isPersonal === true || req.body.isPersonal === 'true';

  if (!description || !amount) {
    return next(new AppError('Description and amount are required.', 400));
  }
  if (Number(amount) <= 0) {
    return next(new AppError('Amount must be greater than zero.', 400));
  }

  // Personal expenses aren't tied to any group — just you, no split, no
  // group-mates to notify and no group budget to check against.
  if (isPersonal) {
    const expense = await Expense.create({
      description,
      amount,
      date: date || Date.now(),
      group: null,
      isPersonal: true,
      category: category || 'Other',
      paidBy: req.user.id,
      splitType: 'equally',
      splits: [{ user: req.user.id, amount: Number(amount) }],
      createdBy: req.user.id,
    });

    return res.status(201).json(expense);
  }

  if (!groupId) {
    return next(new AppError('Description, amount and group are required.', 400));
  }

  const group = await Group.findOne({ _id: groupId, 'members.user': req.user.id });
  if (!group) return next(new AppError('Group not found.', 404));

  const paidByUserId = paidBy && paidBy !== 'You' ? paidBy : req.user.id;
  const resolvedSplitType = splitType || 'equally';

  const splits = resolvedSplitType === 'equally'
    ? buildEqualSplits(amount, group.members.map((m) => m.user))
    : buildCustomSplits(amount, resolvedSplitType, splitInputs, group.members.map((m) => m.user));

  const expense = await Expense.create({
    description,
    amount,
    date: date || Date.now(),
    group: groupId,
    category: category || 'Other',
    paidBy: paidByUserId,
    splitType: resolvedSplitType,
    splits,
    createdBy: req.user.id,
  });

  // let the rest of the group know a new expense was added
  const notifyIds = group.members.map((m) => m.user.toString()).filter((id) => id !== req.user.id);
  await Promise.all(
    notifyIds.map((id) =>
      notificationController.create({
        user: id,
        title: `New expense in "${group.name}"`,
        subtitle: `${description} — ₹${Number(amount).toFixed(0)}`,
        iconText: '₹',
        color: '#2D6A4F',
      })
    )
  );

  // check whether this expense just pushed the group over its monthly budget
  const budget = await Budget.findOne({ group: groupId });
  if (budget) {
    const startOfMonth = new Date();
    startOfMonth.setDate(1);
    startOfMonth.setHours(0, 0, 0, 0);

    const spentAgg = await Expense.aggregate([
      { $match: { group: group._id, date: { $gte: startOfMonth } } },
      { $group: { _id: null, total: { $sum: '$amount' } } },
    ]);
    const totalSpent = spentAgg[0] ? spentAgg[0].total : 0;
    const spentBeforeThis = totalSpent - Number(amount);
    const limit = budget.monthlyLimit;

    const justCrossedLimit = totalSpent > limit && spentBeforeThis <= limit;
    const justCrossed80 = budget.alertAt80Percent && !justCrossedLimit
      && totalSpent >= limit * 0.8 && spentBeforeThis < limit * 0.8;

    if (justCrossedLimit || justCrossed80) {
      const allMemberIds = group.members.map((m) => m.user.toString());
      await Promise.all(
        allMemberIds.map((id) =>
          notificationController.create({
            user: id,
            title: justCrossedLimit ? `Over budget in "${group.name}"` : `Nearing budget limit in "${group.name}"`,
            subtitle: justCrossedLimit
              ? `Spending has hit ₹${totalSpent.toFixed(0)}, past the ₹${limit} monthly limit.`
              : `Spending has reached ₹${totalSpent.toFixed(0)} — 80% of the ₹${limit} monthly limit.`,
            iconText: '!',
            color: justCrossedLimit ? '#C1440E' : '#E3A008',
          })
        )
      );

      // Email too — but only members who still want email notifications.
      const emailSubject = justCrossedLimit
        ? `⚠️ "${group.name}" has gone over budget`
        : `⚠️ "${group.name}" is nearing its budget`;
      const emailBody = justCrossedLimit
        ? `<p>Heads up — group spending in <strong>${group.name}</strong> just hit ₹${totalSpent.toFixed(0)}, ` +
          `past the ₹${limit} monthly limit you set.</p>`
        : `<p>Just a heads up — group spending in <strong>${group.name}</strong> has reached ₹${totalSpent.toFixed(0)}, ` +
          `about 80% of the ₹${limit} monthly limit.</p>`;

      Group.findById(groupId)
        .populate('members.user', 'name email settings')
        .then((populatedGroup) => {
          if (!populatedGroup) return;
          populatedGroup.members
            .filter((m) => m.user && m.user.email && m.user.settings?.emailNotifications !== false)
            .forEach((m) => {
              sendMail({ to: m.user.email, subject: emailSubject, html: emailBody }).catch((err) => {
                console.error(`❌  Budget alert email to ${m.user.email} failed to send:`, err.message);
              });
            });
        })
        .catch((err) => console.error('❌  Budget alert: could not load group members to notify:', err.message));
    }
  }

  res.status(201).json(expense);
});

// GET /api/expenses?group=&personal=&category=&from=&to=&q=
// `personal=true` returns only the caller's own personal (no-group) expenses.
// With no `group`/`personal` filter, group expenses and personal expenses
// are both returned together.
exports.getExpenses = catchAsync(async (req, res, next) => {
  const { group, personal, category, from, to, q } = req.query;
  const personalOnly = personal === 'true' || personal === true;

  const userGroups = await Group.find({ 'members.user': req.user.id }).select('_id name currency');
  const groupIds = userGroups.map((g) => g._id.toString());
  const groupNameById = Object.fromEntries(userGroups.map((g) => [g._id.toString(), g.name]));
  const groupCurrencyById = Object.fromEntries(userGroups.map((g) => [g._id.toString(), g.currency || 'INR']));

  // Same access-control gap as searchExpenses above: without this check
  // `group` could be any group id, not just one of the caller's own, and
  // would return that group's expenses to a non-member.
  if (group && !groupIds.includes(group)) {
    return next(new AppError('Group not found.', 404));
  }

  let filter;
  if (personalOnly) {
    filter = { isPersonal: true, createdBy: req.user.id };
  } else if (group) {
    filter = { group, isPersonal: { $ne: true } };
  } else {
    filter = { $or: [{ group: { $in: groupIds } }, { isPersonal: true, createdBy: req.user.id }] };
  }

  if (category) filter.category = category;
  if (from || to) {
    filter.date = {};
    if (from) filter.date.$gte = new Date(from);
    if (to) filter.date.$lte = new Date(to);
  }
  if (q) filter.description = { $regex: escapeRegex(q), $options: 'i' };

  const expenses = await Expense.find(filter).populate('paidBy', 'name').sort({ date: -1 }).limit(200);

  res.status(200).json(
    expenses.map((exp) => ({
      id: exp._id,
      date: exp.date,
      description: exp.description,
      groupName: exp.isPersonal ? 'Personal' : (groupNameById[exp.group ? exp.group.toString() : ''] || 'Group'),
      isPersonal: !!exp.isPersonal,
      paidBy: exp.paidBy && exp.paidBy._id.toString() === req.user.id ? 'You' : (exp.paidBy ? exp.paidBy.name : 'Someone'),
      amount: exp.amount,
      currency: exp.isPersonal ? 'INR' : (groupCurrencyById[exp.group ? exp.group.toString() : ''] || 'INR'),
      category: exp.category,
    }))
  );
});

// GET /api/expenses/:id
exports.getExpenseById = catchAsync(async (req, res, next) => {
  const expense = await Expense.findById(req.params.id).populate('paidBy', 'name');
  if (!expense) return next(new AppError('Expense not found.', 404));

  // Personal expenses are private — only the person who logged it can view it.
  if (expense.isPersonal && expense.createdBy.toString() !== req.user.id) {
    return next(new AppError('Expense not found.', 404));
  }

  res.status(200).json({
    id: expense._id,
    description: expense.description,
    amount: expense.amount,
    date: expense.date,
    groupId: expense.group,
    isPersonal: !!expense.isPersonal,
    category: expense.category,
    paidBy: expense.paidBy ? expense.paidBy._id : null,
    splitType: expense.splitType,
    splits: (expense.splits || []).map((s) => ({ userId: s.user, amount: s.amount })),
  });
});

// PUT /api/expenses/:id
// body.splits (only when splitType isn't 'equally'): [{ userId, value }, ...] —
// see utils/helpers.buildCustomSplits for what `value` means per split type.
exports.updateExpense = catchAsync(async (req, res, next) => {
  const { description, amount, date, groupId, category, paidBy, splitType, splits: splitInputs } = req.body;

  if (amount != null && Number(amount) <= 0) {
    return next(new AppError('Amount must be greater than zero.', 400));
  }

  const existing = await Expense.findById(req.params.id);
  if (!existing) return next(new AppError('Expense not found.', 404));

  if (existing.isPersonal) {
    // Personal expenses have no group to re-check membership against —
    // just make sure the caller is the one who owns it.
    if (existing.createdBy.toString() !== req.user.id) {
      return next(new AppError('Expense not found.', 404));
    }
    const updated = await Expense.findByIdAndUpdate(
      req.params.id,
      {
        description,
        amount,
        date,
        category,
        splits: amount != null ? [{ user: req.user.id, amount: Number(amount) }] : undefined,
      },
      { new: true, runValidators: true, omitUndefined: true }
    );
    return res.status(200).json(updated);
  }

  const effectiveGroupId = groupId || existing.group;
  const effectiveAmount = amount != null ? amount : existing.amount;
  const effectiveSplitType = splitType || existing.splitType || 'equally';

  const group = await Group.findOne({ _id: effectiveGroupId, 'members.user': req.user.id });
  if (!group) return next(new AppError('Group not found.', 404));

  // Recompute splits whenever the amount, split type, or the group changed —
  // otherwise stale splits from before the edit would silently stick around
  // and no longer add up to the (new) expense amount.
  const splitsChanged = amount != null || splitType != null || groupId != null;
  const splits = splitsChanged
    ? (effectiveSplitType === 'equally'
        ? buildEqualSplits(effectiveAmount, group.members.map((m) => m.user))
        : buildCustomSplits(effectiveAmount, effectiveSplitType, splitInputs, group.members.map((m) => m.user)))
    : undefined;

  const expense = await Expense.findByIdAndUpdate(
    req.params.id,
    { description, amount, date, group: groupId, category, paidBy, splitType: effectiveSplitType, splits },
    { new: true, runValidators: true, omitUndefined: true }
  );
  if (!expense) return next(new AppError('Expense not found.', 404));

  res.status(200).json(expense);
});

// DELETE /api/expenses/:id
exports.deleteExpense = catchAsync(async (req, res, next) => {
  const existing = await Expense.findById(req.params.id);
  if (!existing) return next(new AppError('Expense not found.', 404));

  // Personal expenses aren't scoped by a group's membership, so enforce
  // ownership directly here instead.
  if (existing.isPersonal && existing.createdBy.toString() !== req.user.id) {
    return next(new AppError('Expense not found.', 404));
  }

  await existing.deleteOne();

  res.status(200).json({ message: 'Expense deleted.' });
});