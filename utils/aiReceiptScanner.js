/**
 * utils/aiReceiptScanner.js
 * Sends a receipt image to Gemini (config/gemini.js) and returns a
 * structured { merchant, date, items, total } object for receiptController.
 */
const fs = require('fs');
const model = require('../config/gemini');
const { AppError } = require('./helpers');

const CATEGORIES = ['Food & drink', 'Travel', 'Stay', 'Groceries', 'Utilities', 'Other'];
// Images take noticeably longer than plain-text prompts to process, and
// from a hosted server (e.g. Render) the round-trip to Gemini can easily
// run past 12s under normal network conditions — that was cutting off
// otherwise-successful scans early and surfacing them as a hard failure.
// Configurable via env so it can be tuned per-deployment without a code change.
const GEMINI_TIMEOUT_MS = Number(process.env.GEMINI_RECEIPT_TIMEOUT_MS) || 30000;

function withTimeout(promise, ms) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error('Gemini request timed out')), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

/**
 * Pulls the JSON object out of Gemini's raw text response, regardless of
 * whatever the model wrapped around it — a ```json fence (with or without
 * a trailing newline our old regex missed), a leading "Here's the JSON:"
 * preamble, or trailing commentary. Much more robust than trying to strip
 * specific fence patterns, since it just takes everything between the
 * first "{" and the last "}".
 */
function extractJsonObject(text) {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start === -1 || end === -1 || end < start) return text.trim();
  return text.slice(start, end + 1);
}

const PROMPT = `You are a receipt-scanning assistant. Read the attached receipt image and
return STRICT JSON only, no commentary, no markdown fences, in this exact shape:
{
  "merchant": string,
  "date": string (ISO 8601, use today's date if unreadable),
  "items": [{ "name": string, "price": number }],
  "total": number,
  "category": one of ${JSON.stringify(CATEGORIES)}
}
Infer "category" from the merchant and items (e.g. a restaurant/cafe/food delivery receipt
is "Food & drink", a supermarket/kirana receipt is "Groceries", a hotel bill is "Stay", a
flight/cab/train/fuel receipt is "Travel", an electricity/water/phone/internet bill is
"Utilities", anything else is "Other").
If tax, GST or a service charge appears as its own line, include it as an
item named "GST" or "Service charge". Amounts must be plain numbers (no
currency symbols).`;

/**
 * @param {Buffer|string} imageInput file buffer, or a path to read from disk
 * @param {string} mimeType e.g. "image/jpeg"
 */
async function scanReceipt(imageInput, mimeType) {
  const base64 = Buffer.isBuffer(imageInput)
    ? imageInput.toString('base64')
    : fs.readFileSync(imageInput).toString('base64');

  const imagePart = {
    inlineData: { data: base64, mimeType: mimeType || 'image/jpeg' },
  };

  let raw;
  try {
    const result = await withTimeout(model.generateContent([PROMPT, imagePart]), GEMINI_TIMEOUT_MS);
    raw = result.response.text();
  } catch (err) {
    // Log the REAL cause to the server console. Previously this was
    // swallowed entirely, so every failure just showed a generic 500
    // with no way to tell what actually went wrong.
    console.error('[aiReceiptScanner] Gemini call failed:', err?.status || err?.code || '', err?.message || err);

    const msg = String(err?.message || '');
    if (/API key not valid|API_KEY_INVALID|401|403/i.test(msg)) {
      throw new AppError('The Gemini API key is missing or invalid. Check GEMINI_API_KEY in your .env file.', 500);
    }
    if (/404|not found/i.test(msg)) {
      throw new AppError(`Gemini model "${process.env.GEMINI_MODEL || 'gemini-1.5-flash'}" was not found. Check GEMINI_MODEL in your .env file.`, 500);
    }
    if (/429|quota|rate/i.test(msg)) {
      throw new AppError('The AI scanner is rate-limited right now. Please wait a moment and try again.', 429);
    }
    if (/timed out/i.test(msg)) {
      // 503: this is Gemini/the network being slow, not a bug in our code —
      // an operational, retry-worthy failure rather than a server error.
      throw new AppError('The AI scanner is taking longer than usual. Please try again — a smaller or clearer photo can also help.', 503);
    }
    throw new AppError('Could not reach the AI scanner right now. Please try again.', 503);
  }

  const cleaned = extractJsonObject(raw);

  let parsed;
  try {
    parsed = JSON.parse(cleaned);
  } catch (err) {
    // Log what Gemini actually sent back — without this, every parse
    // failure was a black box with no way to tell whether the receipt
    // was genuinely unreadable or the model just wrapped valid JSON in
    // something our cleanup didn't anticipate.
    console.error('[aiReceiptScanner] Could not parse Gemini response as JSON. Raw response was:\n', raw);
    throw new AppError('Could not read that receipt clearly. Try a sharper, well-lit photo.', 422);
  }

  if (!parsed || !Array.isArray(parsed.items) || !parsed.items.length || !parsed.total) {
    throw new AppError('Could not find any line items on this receipt.', 422);
  }

  return {
    merchant: parsed.merchant || 'Unknown merchant',
    date: parsed.date && !isNaN(new Date(parsed.date).getTime()) ? new Date(parsed.date) : new Date(),
    items: parsed.items
      .filter((i) => i && i.name)
      .map((i) => ({ name: String(i.name).slice(0, 80), price: Number(i.price) || 0 })),
    total: Number(parsed.total),
    category: CATEGORIES.includes(parsed.category) ? parsed.category : 'Other',
  };
}

module.exports = { scanReceipt };