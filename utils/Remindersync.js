/**
 * utils/reminderSync.js
 *
 * Nothing in the app ever calls `Reminder.create()` — the Reminder
 * collection is only ever read from (see reminderController.getReminders /
 * sendReminder), never written to. That meant the Payment Reminders page
 * showed "No pending reminders" forever, even with large outstanding
 * balances, because the underlying data simply never existed.
 *
 * This syncs Reminder documents from each of the user's groups' *actual*
 * current balances (the same calculateGroupBalances used by the group
 * details Balances panel), so the reminders list always reflects reality:
 *  - a still-outstanding balance gets its Reminder created or refreshed
 *  - a balance that's now settled gets its Reminder marked 'settled'
 */
const Group = require('../models/Group');
const Expense = require('../models/Expense');
const Reminder = require('../models/Reminder');
const { calculateGroupBalances, round2 } = require('./helpers');

const DEFAULT_DUE_DAYS = 5;

async function syncReminders(userId) {
  const groups = await Group.find({ 'members.user': userId }).populate('members.user', 'name');

  for (const group of groups) {
    // settled expenses shouldn't keep generating "you owe" reminders
    const expenses = await Expense.find({ group: group._id, settled: { $ne: true } });
    const memberIds = group.members.map((m) => m.user._id);
    const balances = calculateGroupBalances(expenses, memberIds);

    const others = balances.filter((b) => b.userId.toString() !== userId.toString());

    for (const b of others) {
      const amount = round2(Math.abs(b.netAmount));
      const pairFilter = {
        group: group._id,
        $or: [
          { fromUser: userId, toUser: b.userId },
          { fromUser: b.userId, toUser: userId },
        ],
      };

      if (amount <= 0) {
        // settled up — clear out any stale pending/overdue reminder for this pair
        await Reminder.updateMany(
          { ...pairFilter, status: { $in: ['pending', 'overdue', 'sent'] } },
          { $set: { status: 'settled' } }
        );
        continue;
      }

      // b.netAmount > 0 → the other member is owed overall → the current user owes them.
      // b.netAmount < 0 → the other member owes overall → the current user is owed.
      const fromUser = b.netAmount > 0 ? userId : b.userId;
      const toUser = b.netAmount > 0 ? b.userId : userId;

      const existing = await Reminder.findOne(pairFilter).sort({ updatedAt: -1 });

      if (existing) {
        existing.amount = amount;
        existing.fromUser = fromUser;
        existing.toUser = toUser;
        if (existing.status === 'settled') {
          existing.status = 'pending';
          existing.dueDate = new Date(Date.now() + DEFAULT_DUE_DAYS * 86400000);
        }
        await existing.save();
      } else {
        await Reminder.create({
          fromUser,
          toUser,
          group: group._id,
          amount,
          status: 'pending',
          dueDate: new Date(Date.now() + DEFAULT_DUE_DAYS * 86400000),
        });
      }
    }
  }
}

module.exports = { syncReminders };