/**
 * utils/aiWhatsAppExpenseParser.js
 * Parses a WhatsApp message like "Add expense 500 rupees food" or
 * "350 for cab in Goa Trip" into an expense the bot can log, reusing the
 * same strict-JSON approach as aiVoiceExpenseParser.js. Also tries to pick
 * up a mentioned group name so the bot can log to the right group instead
 * of always guessing.
 */
const model = require('../config/gemini');

const CATEGORIES = ['Food & drink', 'Travel', 'Stay', 'Groceries', 'Utilities', 'Other'];
const GEMINI_TIMEOUT_MS = 8000;

function withTimeout(promise, ms) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error('Gemini request timed out')), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

/**
 * @param {string} text the raw WhatsApp message body
 * @param {string[]} groupNames the user's group names, so the model can match one if mentioned
 */
async function parseWhatsAppExpense(text, groupNames = []) {
  if (!text || !text.trim()) {
    throw new Error('Empty message.');
  }

  const prompt = `You are a WhatsApp bot that logs shared expenses. The user sent this message
(it may be in English, Hindi, or "Hinglish", and may or may not mention adding an expense):
"${text}"

Known group names for this user: ${groupNames.length ? groupNames.join(', ') : 'none'}.

If this message describes adding an expense, return STRICT JSON only, no commentary, no markdown fences:
{
  "isExpense": true,
  "description": string (short, e.g. "Dinner at beach shack"),
  "amount": number (just the number, no currency symbol),
  "category": one of ${JSON.stringify(CATEGORIES)},
  "groupName": string or null (only if one of the known group names above was clearly mentioned)
}

If the message is NOT an attempt to add an expense (e.g. a greeting, a question, unrelated chat), return:
{ "isExpense": false }`;

  let raw;
  try {
    const result = await withTimeout(model.generateContent(prompt), GEMINI_TIMEOUT_MS);
    raw = result.response.text();
  } catch (err) {
    throw new Error('Could not reach the AI assistant right now. Please try again in a moment.');
  }

  const cleaned = raw.trim().replace(/^```json\s*|```$/g, '').trim();

  let parsed;
  try {
    parsed = JSON.parse(cleaned);
  } catch (err) {
    throw new Error("Couldn't understand that message clearly.");
  }

  if (!parsed.isExpense) {
    return { isExpense: false };
  }

  const amount = Number(parsed.amount);
  if (!amount || amount <= 0) {
    throw new Error('No valid amount found in that message.');
  }

  return {
    isExpense: true,
    description: String(parsed.description || 'Expense').slice(0, 120),
    amount,
    category: CATEGORIES.includes(parsed.category) ? parsed.category : 'Other',
    groupName: parsed.groupName && groupNames.some((g) => g.toLowerCase() === String(parsed.groupName).toLowerCase())
      ? parsed.groupName
      : null,
  };
}

module.exports = { parseWhatsAppExpense, CATEGORIES };