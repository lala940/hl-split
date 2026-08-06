/**
 * utils/aiVoiceExpenseParser.js
 * Sends a transcribed sentence (from the browser's Web Speech API) to
 * Gemini and returns structured { description, amount, category }
 * fields to pre-fill the Add Expense form — mirrors the same
 * strict-JSON pattern used by aiReceiptScanner.js.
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

const PROMPT = `You are an expense-entry assistant. The user spoke a sentence describing an
expense (it may be in English, Hindi, or a mix of both — "Hinglish"). Extract the details
and return STRICT JSON only, no commentary, no markdown fences, in this exact shape:
{
  "description": string (short, e.g. "Dinner at beach shack"),
  "amount": number (just the number, no currency symbol),
  "category": one of ${JSON.stringify(CATEGORIES)}
}
If the amount isn't mentioned, use 0. If the category isn't clear, use "Other". Keep the
description under 8 words.`;

async function parseVoiceExpense(transcript) {
  if (!transcript || !transcript.trim()) {
    throw new Error('No speech was captured. Try again.');
  }

  let raw;
  try {
    const result = await withTimeout(model.generateContent([PROMPT, `Sentence: "${transcript}"`]), GEMINI_TIMEOUT_MS);
    raw = result.response.text();
  } catch (err) {
    console.error('[aiVoiceExpenseParser] Gemini call failed:', err?.status || err?.code || '', err?.message || err);
    const msg = String(err?.message || '');
    if (/API key not valid|API_KEY_INVALID|401|403/i.test(msg)) {
      throw new Error('The Gemini API key is missing or invalid. Check GEMINI_API_KEY in your .env file.');
    }
    if (/429|quota|rate/i.test(msg)) {
      throw new Error('The AI assistant is rate-limited right now. Please wait a moment and try again.');
    }
    throw new Error('Could not reach the AI assistant right now. Please try again or fill the form manually.');
  }

  const cleaned = raw.trim().replace(/^```json\s*|```$/g, '').trim();

  let parsed;
  try {
    parsed = JSON.parse(cleaned);
  } catch (err) {
    throw new Error("Couldn't understand that clearly. Try again, or fill the form manually.");
  }

  return {
    description: (parsed.description ? String(parsed.description) : '').slice(0, 80),
    amount: Number(parsed.amount) || 0,
    category: CATEGORIES.includes(parsed.category) ? parsed.category : 'Other',
  };
}

module.exports = { parseVoiceExpense };