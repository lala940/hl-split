const Reminder = require('../models/Reminder');
const User = require('../models/User');
const notificationController = require('./notificationController');
const { catchAsync, AppError } = require('../utils/helpers');
const { generateReminderMessage } = require('../utils/aiReminderGenerator');
const { sendMail } = require('../utils/emailSender');
const { syncReminders } = require('../utils/reminderSync');

// GET /api/reminders — pending balances owed to/by the current user
exports.getReminders = catchAsync(async (req, res) => {
  // Keep Reminder documents in sync with real, current group balances —
  // nothing else in the app creates them, so without this the list would
  // always be empty even when money is actually owed.
  await syncReminders(req.user.id);

  const reminders = await Reminder.find({
    $or: [{ fromUser: req.user.id }, { toUser: req.user.id }],
    status: { $in: ['pending', 'overdue'] },
  })
    .populate('fromUser toUser', 'name')
    .populate('group', 'name members')
    .sort({ dueDate: 1 });

  const result = reminders
    .filter((r) => {
      // skip reminders left behind for a group that no longer exists,
      // or where either side isn't a *current* member of that group
      // (e.g. someone who has since left) — only people who actually
      // joined the group should ever show up here
      if (!r.group || !Array.isArray(r.group.members) || !r.fromUser || !r.toUser) return false;
      const memberIds = r.group.members.map((m) => m.user.toString());
      return memberIds.includes(r.fromUser._id.toString()) && memberIds.includes(r.toUser._id.toString());
    })
    .map((r) => {
      const iAmOwed = r.toUser._id.toString() === req.user.id; // someone owes ME
      const otherPerson = iAmOwed ? r.fromUser : r.toUser;
      const overdue = r.status === 'overdue' || (r.dueDate && r.dueDate < new Date());
      return {
        id: r._id,
        name: otherPerson.name,
        groupName: r.group.name,
        amount: r.amount,
        direction: iAmOwed ? 'owed' : 'owe',
        overdue,
        statusLabel: overdue
          ? `${Math.ceil((Date.now() - new Date(r.dueDate)) / 86400000)} days overdue`
          : `Due in ${Math.ceil((new Date(r.dueDate) - Date.now()) / 86400000)} days`,
      };
    });

  res.status(200).json(result);
});

// POST /api/reminders/send
// body: { reminderId? , message? } — if reminderId is omitted, the most
// urgent pending reminder for this user is used (matches the single-card
// preview on the Payment Reminders page).
exports.sendReminder = catchAsync(async (req, res, next) => {
  const { reminderId, message } = req.body;

  const query = reminderId
    ? { _id: reminderId }
    : { fromUser: req.user.id, status: { $in: ['pending', 'overdue'] } };

  const reminder = await Reminder.findOne(query)
    .sort({ dueDate: 1 })
    .populate('fromUser toUser', 'name email')
    .populate('group', 'name');

  if (!reminder) return next(new AppError('No pending reminder found to send.', 404));

  const finalMessage = message && message.trim()
    ? message.trim()
    : await generateReminderMessage({
      toUser: reminder.fromUser.name,
      amount: reminder.amount,
      groupName: reminder.group ? reminder.group.name : 'your group',
    });

  await sendMail({
    to: reminder.fromUser.email,
    subject: `Reminder: ₹${reminder.amount} for ${reminder.group ? reminder.group.name : 'shared expenses'}`,
    html: `<p>${finalMessage}</p>`,
  });

  reminder.lastSentAt = new Date();
  reminder.lastMessage = finalMessage;
  await reminder.save();

  // give the person being reminded an in-app notification too, not just the email
  await notificationController.create({
    user: reminder.fromUser._id,
    title: `Payment reminder — ₹${reminder.amount}`,
    subtitle: `${req.user.name} nudged you about ${reminder.group ? reminder.group.name : 'a shared expense'}.`,
    iconText: '₹',
    color: '#E3A008',
  });

  res.status(200).json({ message: 'Reminder sent.', sentMessage: finalMessage });
});

// PUT /api/reminders/settings
// body: { frequency } — applies to all of the current user's outgoing reminders
exports.updateReminderSettings = catchAsync(async (req, res, next) => {
  const { frequency } = req.body;
  const allowed = ['Every 3 days until paid', 'Weekly', 'Only when overdue', 'Never (I\'ll send manually)'];

  if (!allowed.includes(frequency)) {
    return next(new AppError('Unrecognised reminder frequency.', 400));
  }

  await User.findByIdAndUpdate(req.user.id, { 'settings.reminderFrequency': frequency });
  res.status(200).json({ frequency });
});