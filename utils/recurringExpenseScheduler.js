const { runDueRecurringExpenses } = require('../controllers/recurringExpenseController');

/**
 * Runs once a day (03:15 server time — quiet hours, same idea as
 * reminderScheduler's own daily slot but offset so the two jobs don't
 * compete for the same DB connections at the exact same second) and turns
 * any due recurring-expense templates into real expenses.
 */
function startRecurringExpenseScheduler() {
  let cron;
  try {
    cron = require('node-cron');
  } catch (err) {
    console.warn('⚠️  node-cron is not installed — recurring expenses will not auto-generate.');
    console.warn('    Run "npm install node-cron" and restart the server to enable them.');
    return;
  }

  const schedule = process.env.RECURRING_EXPENSE_SWEEP_CRON || '15 3 * * *';

  cron.schedule(schedule, async () => {
    try {
      const created = await runDueRecurringExpenses();
      if (created > 0) {
        console.log(`recurringExpenseScheduler: generated ${created} expense(s) from recurring templates.`);
      }
    } catch (err) {
      console.error('recurringExpenseScheduler failed:', err.message);
    }
  });

  console.log(`🔁  Recurring expense scheduler started (cron: "${schedule}").`);
}

module.exports = { startRecurringExpenseScheduler };