/**
 * utils/weeklyDigestScheduler.js
 *
 * Settings.html has had a "Weekly AI spending digest" toggle for a
 * while (settings.weeklyDigest in the User schema), but nothing ever
 * actually sent one — the toggle just silently saved (or, until the
 * settings.js key-mapping fix, didn't even save correctly) and stopped
 * there. This runs weekly, and for every user with the digest enabled,
 * emails a short AI-generated summary of their last 7 days of group
 * spending, reusing the same aggregation + Gemini summary used by the
 * Spending Insights page.
 */
const User = require('../models/User');
const Group = require('../models/Group');
const { computeSpendingData, generateSummaryText } = require('./aiInsights');
const { sendMail } = require('./emailSender');

async function sendDigestFor(user) {
  const groups = await Group.find({ 'members.user': user._id }).select('_id');
  const groupIds = groups.map((g) => g._id);
  if (!groupIds.length) return false; // nothing to summarize yet

  const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
  const { byCategory, byPerson, expenseCount } = await computeSpendingData(user._id, groupIds, since);

  if (!expenseCount) return false; // don't email an empty digest

  const summary = await generateSummaryText({ byCategory, monthlyTrend: [] });
  const total = byCategory.reduce((sum, c) => sum + c.amount, 0);

  const categoryRows = byCategory
    .slice(0, 5)
    .map((c) => `<tr><td style="padding:4px 12px 4px 0;">${c.name}</td><td style="padding:4px 0; text-align:right;">₹${c.amount.toFixed(2)}</td></tr>`)
    .join('');
  const personRows = byPerson
    .slice(0, 5)
    .map((p) => `<tr><td style="padding:4px 12px 4px 0;">${p.name}</td><td style="padding:4px 0; text-align:right;">₹${p.amount.toFixed(2)}</td></tr>`)
    .join('');

  await sendMail({
    to: user.email,
    subject: `Your week in review: ₹${total.toFixed(2)} across ${expenseCount} expense${expenseCount === 1 ? '' : 's'}`,
    html: `
      <p>Hi ${user.name},</p>
      <p>${summary}</p>
      <p><strong>By category</strong></p>
      <table>${categoryRows}</table>
      <p><strong>By person</strong></p>
      <table>${personRows}</table>
      <p style="margin-top:16px; font-size:.85rem; color:#586158;">
        You're getting this because "Weekly AI spending digest" is turned on in
        your HL Split settings — turn it off any time from the Settings page.
      </p>
    `,
  });

  return true;
}

/**
 * Emails the weekly digest to every opted-in user. Safe to call
 * repeatedly — each run is independent, no state to get out of sync.
 */
async function runWeeklyDigestSweep() {
  const users = await User.find({ 'settings.weeklyDigest': true });

  let sent = 0;
  for (const user of users) {
    try {
      if (await sendDigestFor(user)) sent += 1;
    } catch (err) {
      console.error(`Weekly digest: failed for user ${user._id}:`, err.message);
    }
  }

  return { checked: users.length, sent };
}

/**
 * Starts the recurring weekly sweep. Call once from server.js on boot.
 * Defaults to Monday 08:00 server time — override with the
 * WEEKLY_DIGEST_CRON env var (standard 5-field cron syntax) if needed.
 */
function startWeeklyDigestScheduler() {
  let cron;
  try {
    cron = require('node-cron');
  } catch (err) {
    console.warn('⚠️  node-cron is not installed — the weekly spending digest is disabled.');
    console.warn('    Run "npm install node-cron" and restart the server to enable it.');
    return;
  }

  const schedule = process.env.WEEKLY_DIGEST_CRON || '0 8 * * 1'; // Monday 08:00

  cron.schedule(schedule, async () => {
    try {
      const { checked, sent } = await runWeeklyDigestSweep();
      console.log(`📊  Weekly digest sweep: checked ${checked}, sent ${sent}.`);
    } catch (err) {
      console.error('Weekly digest sweep failed:', err.message);
    }
  });

  console.log(`📊  Weekly digest scheduler started (cron: "${schedule}").`);
}

module.exports = { runWeeklyDigestSweep, startWeeklyDigestScheduler };