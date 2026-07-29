/**
 * utils/aiReminderGenerator.js
 * Drafts a short, friendly payment-reminder message via Gemini, for
 * reminderController. Always falls back to a template if the AI call
 * fails, so sending a reminder never breaks.
 */
const model = require('../config/gemini');

const AI_MESSAGE_TIMEOUT_MS = 6000;

function withTimeout(promise, ms) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error('Gemini request timed out')), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

/**
 * @param {Object} opts
 * @param {string} opts.toUser   name of the person being reminded
 * @param {number} opts.amount   amount they owe
 * @param {string} opts.groupName
 */
async function generateReminderMessage({ toUser, amount, groupName }) {
  const fallback = `Hey ${toUser}! Just a friendly reminder — you're at ₹${Number(amount).toFixed(0)} ` +
    `for ${groupName}. No rush, whenever works for you. 😊`;

  try {
    const prompt = `Write a short, warm, casual payment-reminder message (max 35 words, may include ` +
      `one emoji) from one friend to another. The recipient's name is "${toUser}", they owe ₹${amount} ` +
      `for the group "${groupName}". Keep it low-pressure and friendly. Return only the message text, ` +
      `no quotes, no markdown.`;
    const result = await withTimeout(model.generateContent(prompt), AI_MESSAGE_TIMEOUT_MS);
    const text = result.response.text().trim();
    return text || fallback;
  } catch (err) {
    return fallback;
  }
}

module.exports = { generateReminderMessage };