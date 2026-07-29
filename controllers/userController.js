const User = require('../models/User');
const Group = require('../models/Group');
const Expense = require('../models/Expense');
const { catchAsync, AppError, calculateNetBalance } = require('../utils/helpers');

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
exports.getSummary = catchAsync(async (req, res) => {
  const userId = req.user.id;

  const groups = await Group.find({ 'members.user': userId });
  const groupIds = groups.map((g) => g._id);

  const expenses = await Expense.find({ group: { $in: groupIds } })
    .populate('paidBy', 'name')
    .populate('group', 'name')
    .sort({ date: -1 })
    .limit(200);

  let youAreOwed = 0;
  let youOwe = 0;
  let totalGroupSpend = 0;

  expenses.forEach((exp) => {
    totalGroupSpend += exp.amount;
    const net = calculateNetBalance(exp, userId);
    if (net > 0) youAreOwed += net;
    if (net < 0) youOwe += Math.abs(net);
  });

  const recentActivity = expenses.slice(0, 6).map((exp) => {
    const net = calculateNetBalance(exp, userId);
    return {
      description: exp.description,
      groupName: exp.group ? exp.group.name : 'Group',
      paidBy: exp.paidBy && exp.paidBy._id.toString() === userId ? 'you' : (exp.paidBy ? exp.paidBy.name : 'someone'),
      amount: Math.abs(net),
      direction: net >= 0 ? 'owed' : 'owe',
    };
  });

  res.status(200).json({
    youAreOwed: Math.round(youAreOwed * 100) / 100,
    youOwe: Math.round(youOwe * 100) / 100,
    totalGroupSpend: Math.round(totalGroupSpend * 100) / 100,
    recentActivity,
    aiInsight: null, // populated by insightController.getInsights for the full breakdown
  });
});
