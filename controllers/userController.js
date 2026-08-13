const User = require('../models/User');
const Group = require('../models/Group');
const Expense = require('../models/Expense');
const { catchAsync, AppError, calculateNetBalance } = require('../utils/helpers');
const { convert } = require('../utils/currencyConverter');

function toPublicUser(user) {
  return {
    id: user._id,
    name: user.name,
    email: user.email,
    phone: user.phone,
    upiId: user.upiId,
    avatarUrl: user.avatarUrl,
    settings: user.settings,
  };
}

// GET /api/users/me
exports.getMe = catchAsync(async (req, res, next) => {
  const user = await User.findById(req.user.id);
  if (!user) return next(new AppError('User not found.', 404));
  res.status(200).json(toPublicUser(user));
});

// PUT /api/users/me
exports.updateMe = catchAsync(async (req, res, next) => {
  const { name, email, phone, upiId } = req.body;

  if (email) {
    const clash = await User.findOne({ email: email.toLowerCase(), _id: { $ne: req.user.id } });
    if (clash) return next(new AppError('That email is already in use.', 409));
  }

  const user = await User.findByIdAndUpdate(
    req.user.id,
    { name, email: email ? email.toLowerCase() : undefined, phone, upiId },
    { new: true, runValidators: true, omitUndefined: true }
  );
  if (!user) return next(new AppError('User not found.', 404));

  res.status(200).json(toPublicUser(user));
});

// PATCH /api/users/me/settings
// Accepts any subset of settings keys, e.g. { email_notifications: true, currency: 'INR' }
exports.updateSettings = catchAsync(async (req, res, next) => {
  const user = await User.findById(req.user.id);
  if (!user) return next(new AppError('User not found.', 404));

  user.settings = { ...(user.settings ? user.settings.toObject() : {}), ...req.body };
  await user.save({ validateBeforeSave: false });

  res.status(200).json({ settings: user.settings });
});

// POST /api/users/me/avatar  (multipart/form-data, field name: "avatar")
exports.uploadAvatar = catchAsync(async (req, res, next) => {
  if (!req.file) return next(new AppError('No image file uploaded.', 400));

  const avatarUrl = `/uploads/avatars/${req.file.filename}`;
  const user = await User.findByIdAndUpdate(req.user.id, { avatarUrl }, { new: true });

  res.status(200).json({ avatarUrl: user.avatarUrl });
});

// DELETE /api/users/me
exports.deleteMe = catchAsync(async (req, res, next) => {
  const user = await User.findById(req.user.id);
  if (!user) return next(new AppError('User not found.', 404));

  await User.findByIdAndDelete(req.user.id);
  res.status(200).json({ message: 'Account deleted.' });
});

// GET /api/users/me/summary  — powers the dashboard cards
//
// A user's groups can each have their own currency (Group.currency), so
// every amount is converted to the user's preferred display currency
// (User.settings.currency, default INR) before being summed — otherwise
// "Total group spend" would just add raw numbers across currencies and
// mean nothing the moment one group isn't in the same currency as another.
exports.getSummary = catchAsync(async (req, res) => {
  const userId = req.user.id;

  const user = await User.findById(userId).select('settings');
  const displayCurrency = (user && user.settings && user.settings.currency) || 'INR';

  const groups = await Group.find({ 'members.user': userId }).select('_id currency');
  const currencyByGroupId = new Map(groups.map((g) => [g._id.toString(), g.currency || 'INR']));
  const groupIds = groups.map((g) => g._id);

  const expenses = await Expense.find({ group: { $in: groupIds } })
    .populate('paidBy', 'name')
    .populate('group', 'name')
    .sort({ date: -1 })
    .limit(200);

  let youAreOwed = 0;
  let youOwe = 0;
  let totalGroupSpend = 0;

  for (const exp of expenses) {
    const expenseCurrency = currencyByGroupId.get(exp.group ? exp.group._id.toString() : '') || 'INR';
    const amountInDisplayCurrency = await convert(exp.amount, expenseCurrency, displayCurrency);
    totalGroupSpend += amountInDisplayCurrency;

    const net = calculateNetBalance(exp, userId);
    const netInDisplayCurrency = await convert(net, expenseCurrency, displayCurrency);
    if (netInDisplayCurrency > 0) youAreOwed += netInDisplayCurrency;
    if (netInDisplayCurrency < 0) youOwe += Math.abs(netInDisplayCurrency);
  }

  const recentActivity = expenses.slice(0, 6).map((exp) => {
    const net = calculateNetBalance(exp, userId);
    const expenseCurrency = currencyByGroupId.get(exp.group ? exp.group._id.toString() : '') || 'INR';
    return {
      description: exp.description,
      groupName: exp.group ? exp.group.name : 'Group',
      paidBy: exp.paidBy && exp.paidBy._id.toString() === userId ? 'you' : (exp.paidBy ? exp.paidBy.name : 'someone'),
      amount: Math.abs(net),
      currency: expenseCurrency, // recent activity shows each expense in its own group's currency, not converted
      direction: net >= 0 ? 'owed' : 'owe',
    };
  });

  res.status(200).json({
    youAreOwed: Math.round(youAreOwed * 100) / 100,
    youOwe: Math.round(youOwe * 100) / 100,
    totalGroupSpend: Math.round(totalGroupSpend * 100) / 100,
    currency: displayCurrency,
    recentActivity,
    aiInsight: null, // populated by insightController.getInsights for the full breakdown
  });
});