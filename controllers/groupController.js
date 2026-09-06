const crypto = require('crypto');
const Group = require('../models/Group');
const User = require('../models/User');
const Expense = require('../models/Expense');
const notificationController = require('./notificationController');
const { catchAsync, AppError, calculateGroupBalances, simplifyDebts } = require('../utils/helpers');
const { analyzeGroupSpending, generateGroupNarrative } = require('../utils/aiGroupAnalyzer');

// POST /api/groups
exports.createGroup = catchAsync(async (req, res, next) => {
  const { name, type, currency, members } = req.body;

  if (!name) return next(new AppError('Group name is required.', 400));

  const memberUsers = await User.find({ email: { $in: members || [] } }).select('_id');
  const memberIds = memberUsers.map((u) => ({ user: u._id, role: 'member' }));
  memberIds.unshift({ user: req.user.id, role: 'admin' });

  const group = await Group.create({
    name,
    type: type || 'Other',
    currency: currency || 'INR',
    members: memberIds,
    createdBy: req.user.id,
  });

  // let everyone added besides the creator know they've been added to a new group
  const notifyIds = memberIds.map((m) => m.user.toString()).filter((id) => id !== req.user.id);
  await Promise.all(
    notifyIds.map((id) =>
      notificationController.create({
        user: id,
        title: `Added to "${group.name}"`,
        subtitle: `${req.user.name} created this group and added you.`,
        iconText: 'G',
        color: '#1B4332',
      })
    )
  );

  res.status(201).json({ id: group._id, name: group.name });
});

// GET /api/groups
exports.getGroups = catchAsync(async (req, res) => {
  const groups = await Group.find({ 'members.user': req.user.id }).populate('members.user', 'name');

  const result = await Promise.all(
    groups.map(async (group) => {
      // settled expenses shouldn't count toward an outstanding balance
      const expenses = await Expense.find({ group: group._id, settled: { $ne: true } });
      const balances = calculateGroupBalances(expenses, group.members.map((m) => m.user));
      const mine = balances.find((b) => b.userId.toString() === req.user.id);

      return {
        id: group._id,
        name: group.name,
        type: group.type,
        memberCount: group.members.length,
        netBalance: mine ? mine.netAmount : 0,
      };
    })
  );

  res.status(200).json(result);
});

// GET /api/groups/:id
exports.getGroupById = catchAsync(async (req, res, next) => {
  const group = await Group.findOne({ _id: req.params.id, 'members.user': req.user.id })
    .populate('members.user', 'name email upiId');
  if (!group) return next(new AppError('Group not found.', 404));

  const expenses = await Expense.find({ group: group._id })
    .populate('paidBy', 'name')
    .sort({ date: -1 });

  // The expense list above is the full history (settling up doesn't erase
  // past transactions), but a settled expense should no longer count
  // toward anyone's outstanding balance — otherwise "Settle up" has no
  // visible effect and there's no way to tell it actually worked.
  const unsettledExpenses = expenses.filter((e) => !e.settled);
  const rawBalances = calculateGroupBalances(unsettledExpenses, group.members.map((m) => m.user._id));

  const balances = rawBalances
    .filter((b) => b.userId.toString() !== req.user.id)
    .map((b) => {
      const member = group.members.find((m) => m.user._id.toString() === b.userId.toString());
      return {
        userId: b.userId,
        name: member ? member.user.name : 'Member',
        upiId: member && member.user.upiId ? member.user.upiId : null,
        netAmount: b.netAmount,
      };
    });

  // A minimal set of actual payments that settles the whole group — not
  // just each member's overall net position (which, once there are 3+
  // members, doesn't by itself tell you who should pay whom). See
  // utils/helpers.simplifyDebts for the algorithm.
  const nameById = Object.fromEntries(
    group.members.map((m) => [m.user._id.toString(), m.user._id.toString() === req.user.id ? 'You' : m.user.name])
  );
  const settlementPlan = simplifyDebts(rawBalances).map((t) => ({
    from: t.from,
    fromName: nameById[t.from.toString()] || 'Member',
    to: t.to,
    toName: nameById[t.to.toString()] || 'Member',
    amount: t.amount,
  }));

  res.status(200).json({
    id: group._id,
    name: group.name,
    type: group.type,
    currency: group.currency,
    members: group.members.map((m) => ({
      id: m.user._id,
      name: m.user._id.toString() === req.user.id ? 'You' : m.user.name,
    })),
    expenses: expenses.map((exp) => ({
      id: exp._id,
      description: exp.description,
      paidBy: exp.paidBy && exp.paidBy._id.toString() === req.user.id ? 'you' : (exp.paidBy ? exp.paidBy.name : 'someone'),
      splitCount: exp.splits ? exp.splits.length : group.members.length,
      amount: exp.amount,
    })),
    balances,
    settlementPlan,
  });
});

// PUT /api/groups/:id
exports.updateGroup = catchAsync(async (req, res, next) => {
  const { name, type, currency } = req.body;

  const group = await Group.findOneAndUpdate(
    { _id: req.params.id, 'members.user': req.user.id },
    { name, type, currency },
    { new: true, runValidators: true, omitUndefined: true }
  );
  if (!group) return next(new AppError('Group not found.', 404));

  res.status(200).json({ id: group._id, name: group.name });
});

// DELETE /api/groups/:id
exports.deleteGroup = catchAsync(async (req, res, next) => {
  const group = await Group.findOne({ _id: req.params.id, createdBy: req.user.id });
  if (!group) return next(new AppError('Group not found, or you are not its creator.', 404));

  await Expense.deleteMany({ group: group._id });
  await group.deleteOne();

  res.status(200).json({ message: 'Group deleted.' });
});

// POST /api/groups/:id/members
exports.addMember = catchAsync(async (req, res, next) => {
  const { email } = req.body;
  const group = await Group.findOne({ _id: req.params.id, 'members.user': req.user.id });
  if (!group) return next(new AppError('Group not found.', 404));

  const user = await User.findOne({ email: (email || '').toLowerCase() });
  if (!user) return next(new AppError('No AI-Splitwise account found for that email.', 404));

  const alreadyMember = group.members.some((m) => m.user.toString() === user._id.toString());
  if (!alreadyMember) {
    group.members.push({ user: user._id, role: 'member' });
    await group.save();
  }

  res.status(200).json({ message: 'Member added.' });
});

// POST /api/groups/:id/settle  — marks every balance in the group as settled
exports.settleGroup = catchAsync(async (req, res, next) => {
  const group = await Group.findOne({ _id: req.params.id, 'members.user': req.user.id });
  if (!group) return next(new AppError('Group not found.', 404));

  await Expense.updateMany({ group: group._id }, { $set: { settled: true } });

  res.status(200).json({ message: 'All balances in this group are settled.' });
});

// POST /api/groups/settle-expense  — settle a single balance between two people
exports.settleExpenseBetweenUsers = catchAsync(async (req, res, next) => {
  const { withUser, amount } = req.body;
  if (!withUser) return next(new AppError('withUser is required.', 400));

  await Expense.updateMany(
    {
      $or: [
        { paidBy: req.user.id, 'splits.user': withUser },
        { paidBy: withUser, 'splits.user': req.user.id },
      ],
      settled: { $ne: true },
    },
    { $set: { settled: true } }
  );

  res.status(200).json({ message: `Settled ${amount ? `₹${amount}` : 'balance'} with the other member.` });
});

/**
 * GET /api/groups/:id/invite — admin-only. Returns (creating it on first
 * call) this group's invite code and the full join URL to embed in a QR
 * code. The QR itself is rendered client-side — this endpoint only ever
 * returns JSON, never an image, so there's no auth-header/img-tag pitfall.
 */
exports.getInviteLink = catchAsync(async (req, res, next) => {
  const group = await Group.findOne({ _id: req.params.id, 'members.user': req.user.id });
  if (!group) return next(new AppError('Group not found.', 404));

  if (!group.inviteCode) {
    group.inviteCode = crypto.randomBytes(5).toString('hex').toUpperCase();
    await group.save();
  }

  res.status(200).json({
    inviteCode: group.inviteCode,
    joinUrl: buildJoinUrl(req, group.inviteCode),
  });
});

// POST /api/groups/:id/invite/regenerate — invalidates the old QR/link and issues a new one
exports.regenerateInviteLink = catchAsync(async (req, res, next) => {
  const group = await Group.findOne({ _id: req.params.id, 'members.user': req.user.id });
  if (!group) return next(new AppError('Group not found.', 404));

  group.inviteCode = crypto.randomBytes(5).toString('hex').toUpperCase();
  await group.save();

  res.status(200).json({
    inviteCode: group.inviteCode,
    joinUrl: buildJoinUrl(req, group.inviteCode),
  });
});

// GET /api/groups/invite/:code — public lookup so the join page can show the group's
// name before the person commits to joining (no membership required to call this).
exports.previewInvite = catchAsync(async (req, res, next) => {
  const group = await Group.findOne({ inviteCode: (req.params.code || '').toUpperCase().trim() });
  if (!group) return next(new AppError('This invite link is invalid or has expired.', 404));

  res.status(200).json({ id: group._id, name: group.name, memberCount: group.members.length });
});

// POST /api/groups/join — body: { code } — the scanning/logged-in user joins this group
exports.joinGroupByInvite = catchAsync(async (req, res, next) => {
  const { code } = req.body;
  if (!code) return next(new AppError('An invite code is required.', 400));

  const group = await Group.findOne({ inviteCode: code.toUpperCase().trim() });
  if (!group) return next(new AppError('This invite link is invalid or has expired.', 404));

  const alreadyMember = group.members.some((m) => m.user.toString() === req.user.id);
  if (!alreadyMember) {
    group.members.push({ user: req.user.id, role: 'member' });
    await group.save();

    // let everyone already in the group know someone scanned the QR/invite and joined
    const notifyIds = group.members.map((m) => m.user.toString()).filter((id) => id !== req.user.id);
    await Promise.all(
      notifyIds.map((id) =>
        notificationController.create({
          user: id,
          title: `${req.user.name} joined "${group.name}"`,
          subtitle: 'Scanned the invite QR code to join the group.',
          iconText: initialsFromName(req.user.name),
          color: '#2D6A4F',
        })
      )
    );
  }

  res.status(200).json({ id: group._id, name: group.name, alreadyMember });
});

function initialsFromName(name) {
  if (!name) return 'U';
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join('');
}

function buildJoinUrl(req, code) {
  const base = process.env.APP_URL || `${req.protocol}://${req.get('host')}`;
  return `${base}/join-group.html?code=${code}`;
}
// GET /api/groups/:id/analyze
// AI Group Expense Analyzer — contribution fairness, category mix, and
// the fewest-transactions way to settle everyone up, plus a short AI narrative.
exports.analyzeGroup = catchAsync(async (req, res, next) => {
  const group = await Group.findOne({ _id: req.params.id, 'members.user': req.user.id })
    .populate('members.user', 'name');
  if (!group) return next(new AppError('Group not found.', 404));

  const expenses = await Expense.find({ group: group._id });
  const unsettledExpenses = expenses.filter((e) => !e.settled);

  const members = group.members.map((m) => ({ id: m.user._id, name: m.user.name }));
  const balances = calculateGroupBalances(unsettledExpenses, members.map((m) => m.id)).map((b) => ({
    ...b,
    name: members.find((m) => m.id.toString() === b.userId.toString())?.name || 'Member',
  }));

  const analysis = analyzeGroupSpending({ name: group.name, members }, expenses, balances);
  const narrative = await generateGroupNarrative(group.name, analysis);

  res.status(200).json({ narrative, ...analysis });
});