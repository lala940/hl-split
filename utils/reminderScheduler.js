/**
 * utils/reminderScheduler.js
 *
 * `User.settings.reminderFrequency` ("Every 3 days until paid", "Weekly",
 * "Only when overdue", "Never (I'll send manually)") already existed and
 * was already saveable from the Settings page — but nothing ever actually
 * read it to send anything automatically. A reminder only ever went out
 * if someone opened the Payment Reminders page and clicked "Send" by hand.
 *
 * This runs on a schedule, re-syncs every user's reminders against real
 * balances, and auto-sends the ones that are due according to the
 * *creditor's* (the person who is owed money) chosen cadence.
 */
const User = require('../models/User');
const Reminder = require('../models/Reminder');
const notificationController = require('../controllers/notificationController');
const { generateReminderMessage } = require('./aiReminderGenerator');
const { sendMail } = require('./emailSender');
const { syncReminders } = require('./reminderSync');

const ONE_DAY_MS = 24 * 60 * 60 * 1000;

function isDue(reminder, frequency) {
  const now = Date.now();
  const lastSent = reminder.lastSentAt ? new Date(reminder.lastSentAt).getTime() : 0;
  const overdue = reminder.dueDate && new Date(reminder.dueDate).getTime() < now;

  switch (frequency) {
    case "Never (I'll send manually)":
      return false;
    case 'Only when overdue':
      // still only once a day even if overdue, so people aren't spammed
      return overdue && now - lastSent >= ONE_DAY_MS;
    case 'Weekly':
      return now - lastSent >= 7 * ONE_DAY_MS;
    case 'Every 3 days until paid':
    default:
      return now - lastSent >= 3 * ONE_DAY_MS;
  }
}

async function sendOne(reminder) {
  const message = await generateReminderMessage({
    toUser: reminder.fromUser.name,
    amount: reminder.amount,
    groupName: reminder.group ? reminder.group.name : 'your group',
  });

  await sendMail({
    to: reminder.fromUser.email,
    subject: `Reminder: ₹${reminder.amount} for ${reminder.group ? reminder.group.name : 'shared expenses'}`,
    html: `<p>${message}</p>`,
  });

  reminder.lastSentAt = new Date();
  reminder.lastMessage = message;
  if (reminder.dueDate && reminder.dueDate < new Date()) reminder.status = 'overdue';
  await reminder.save();

  await notificationController.create({
    user: reminder.fromUser._id,
    title: `Payment reminder — ₹${reminder.amount}`,
    subtitle: `Auto-reminder about ${reminder.group ? reminder.group.name : 'a shared expense'}.`,
    iconText: '₹',
    color: '#E3A008',
  });
}

/**
 * Re-syncs balances into reminders for every user, then sends whichever
 * pending/overdue reminders are due under their creditor's frequency
 * setting. Safe to call repeatedly — every step here is idempotent.
 */
async function runReminderSweep() {
  const users = await User.find().select('_id');
  for (const u of users) {
    try {
      await syncReminders(u._id);
    } catch (err) {
      console.error(`Reminder sweep: sync failed for user ${u._id}:`, err.message);
    }
  }

  const pending = await Reminder.find({ status: { $in: ['pending', 'overdue'] } })
    .populate('fromUser', 'name email')
    .populate('toUser', 'name settings')
    .populate('group', 'name');

  let sent = 0;
  for (const reminder of pending) {
    if (!reminder.fromUser || !reminder.toUser) continue;
    const frequency = (reminder.toUser.settings && reminder.toUser.settings.reminderFrequency)
      || 'Every 3 days until paid';

    if (!isDue(reminder, frequency)) continue;

    try {
      await sendOne(reminder);
      sent += 1;
    } catch (err) {
      console.error(`Reminder sweep: failed to send reminder ${reminder._id}:`, err.message);
    }
  }

  return { checked: pending.length, sent };
}

/**
 * Starts the recurring sweep. Call once from server.js on boot.
 * Runs daily at 09:00 server time by default — override with the
 * REMINDER_SWEEP_CRON env var (standard 5-field cron syntax) if needed.
 */
function startReminderScheduler() {
  let cron;
  try {
    cron = require('node-cron');
  } catch (err) {
    console.warn('⚠️  node-cron is not installed — automatic reminder emails are disabled.');
    console.warn('    Run "npm install node-cron" and restart the server to enable them.');
    return;
  }

  const schedule = process.env.REMINDER_SWEEP_CRON || '0 9 * * *';

  cron.schedule(schedule, async () => {
    try {
      const { checked, sent } = await runReminderSweep();
      console.log(`⏰  Reminder sweep: checked ${checked}, sent ${sent}.`);
    } catch (err) {
      console.error('Reminder sweep failed:', err.message);
    }
  });

  console.log(`⏰  Reminder scheduler started (cron: "${schedule}").`);
}

module.exports = { runReminderSweep, startReminderScheduler };