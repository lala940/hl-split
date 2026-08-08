const crypto = require('crypto');
const User = require('../models/User');
const Group = require('../models/Group');
const Expense = require('../models/Expense');
const notificationController = require('./notificationController');
const { catchAsync, buildEqualSplits } = require('../utils/helpers');
const { parseWhatsAppExpense } = require('../utils/aiWhatsAppExpenseParser');
const { sendWhatsAppMessage } = require('../utils/whatsappSender');

/** Keeps only digits, then compares the last 10 (covers +91, 91, or bare 10-digit numbers). */
function normalizePhone(raw) {
  const digits = String(raw || '').replace(/\D/g, '');
  return digits.slice(-10);
}

// GET /api/whatsapp/webhook — Meta's one-time verification handshake.
// Meta calls this when you save the webhook URL in the developer console;
// echoing back hub.challenge (after checking the verify token) proves you
// control this endpoint.
exports.verifyWebhook = (req, res) => {
  const mode = req.query['hub.mode'];
  const token = req.query['hub.verify_token'];
  const challenge = req.query['hub.challenge'];

  if (mode === 'subscribe' && token === process.env.WHATSAPP_VERIFY_TOKEN) {
    return res.status(200).send(challenge);
  }
  res.sendStatus(403);
};

// POST /api/whatsapp/webhook — Meta forwards every inbound message here.
exports.receiveMessage = catchAsync(async (req, res) => {
  // Meta expects a fast 200 regardless of outcome, or it will retry
  // delivery repeatedly — do the real work, but always ack first-class.
  res.sendStatus(200);

  if (process.env.WHATSAPP_APP_SECRET && !verifySignature(req)) {
    console.warn('[whatsapp] Rejected webhook payload with invalid signature.');
    return;
  }

  const entry = req.body?.entry?.[0];
  const change = entry?.changes?.[0]?.value;
  const message = change?.messages?.[0];
  if (!message || message.type !== 'text') return; // ignore status updates, media, etc.

  const from = message.from; // sender's WhatsApp number, digits only, no "+"
  const text = message.text?.body || '';

  try {
    await handleIncomingExpenseMessage(from, text);
  } catch (err) {
    console.error('[whatsapp] Failed to handle incoming message:', err.message);
    await sendWhatsAppMessage(from, `⚠️ ${err.message}`).catch(() => {});
  }
});

async function handleIncomingExpenseMessage(from, text) {
  const phoneKey = normalizePhone(from);

  const user = await User.findOne({ phone: { $regex: `${phoneKey}$` } });
  if (!user) {
    await sendWhatsAppMessage(
      from,
      "I couldn't find an HL Split account with this WhatsApp number. Add this number under Profile → Phone number, then try again."
    );
    return;
  }

  const groups = await Group.find({ 'members.user': user._id }).populate('members.user', 'name');
  if (!groups.length) {
    await sendWhatsAppMessage(from, "You don't have any groups yet — create one in the app first, then you can add expenses from here.");
    return;
  }

  const parsed = await parseWhatsAppExpense(text, groups.map((g) => g.name));
  if (!parsed.isExpense) {
    await sendWhatsAppMessage(
      from,
      'Send me an expense like "Add expense 500 rupees food" and I\'ll log it for you. 🧾'
    );
    return;
  }

  // Pick the group: the one mentioned in the message, the only group they
  // have, or (with multiple groups and no mention) the most recently active
  // one — a reasonable default so the bot never needs a back-and-forth.
  let group;
  if (parsed.groupName) {
    group = groups.find((g) => g.name.toLowerCase() === parsed.groupName.toLowerCase());
  } else if (groups.length === 1) {
    group = groups[0];
  } else {
    const lastExpense = await Expense.findOne({ group: { $in: groups.map((g) => g._id) }, paidBy: user._id }).sort({ date: -1 });
    group = lastExpense ? groups.find((g) => g._id.toString() === lastExpense.group.toString()) : groups[0];
  }
  if (!group) group = groups[0];

  const splits = buildEqualSplits(parsed.amount, group.members.map((m) => m.user._id));

  const expense = await Expense.create({
    description: parsed.description,
    amount: parsed.amount,
    date: Date.now(),
    group: group._id,
    category: parsed.category,
    paidBy: user._id,
    splitType: 'equally',
    splits,
    createdBy: user._id,
  });

  const notifyIds = group.members.map((m) => m.user._id.toString()).filter((id) => id !== user._id.toString());
  await Promise.all(
    notifyIds.map((id) =>
      notificationController.create({
        user: id,
        title: `New expense in "${group.name}"`,
        subtitle: `${expense.description} — ₹${expense.amount.toFixed(0)} (via WhatsApp)`,
        iconText: '₹',
        color: '#2D6A4F',
      })
    )
  );

  const perPerson = (parsed.amount / group.members.length).toFixed(0);
  await sendWhatsAppMessage(
    from,
    `✅ Logged ₹${parsed.amount} for "${parsed.description}" (${parsed.category}) in *${group.name}*.\n` +
      `Split ${group.members.length} ways — ₹${perPerson} each.` +
      (parsed.groupName ? '' : `\n\n_(Defaulted to "${group.name}" — mention a group name to log elsewhere, e.g. "500 for cab in Goa Trip")_`)
  );
}

function verifySignature(req) {
  const signature = req.get('x-hub-signature-256');
  if (!signature || !req.rawBody) return false;
  const expected = 'sha256=' + crypto.createHmac('sha256', process.env.WHATSAPP_APP_SECRET).update(req.rawBody).digest('hex');
  try {
    return crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected));
  } catch (err) {
    return false; // length mismatch etc. — treat as invalid rather than throwing
  }
}