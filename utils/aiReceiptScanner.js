/**
 * utils/aiReceiptScanner.js
 * Sends a receipt image to Gemini (config/gemini.js) and returns a
 * structured { merchant, date, items, total } object for receiptController.
 */
const fs = require('fs');
const model = require('../config/gemini');

const CATEGORIES = ['Food & drink', 'Travel', 'Stay', 'Groceries', 'Utilities', 'Other'];
const GEMINI_TIMEOUT_MS = 12000; // images take longer than plain-text prompts

function withTimeout(promise, ms) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error('Gemini request timed out')), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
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
      throw new Error('The Gemini API key is missing or invalid. Check GEMINI_API_KEY in your .env file.');
    }
    if (/404|not found/i.test(msg)) {
      throw new Error(`Gemini model "${process.env.GEMINI_MODEL || 'gemini-1.5-flash'}" was not found. Check GEMINI_MODEL in your .env file.`);
    }
    if (/429|quota|rate/i.test(msg)) {
      throw new Error('The AI scanner is rate-limited right now. Please wait a moment and try again.');
    }
    throw new Error('Could not reach the AI scanner right now. Please try again.');
  }

  const cleaned = raw.trim().replace(/^```json\s*|```$/g, '').trim();

  let parsed;
  try {
    parsed = JSON.parse(cleaned);
  } catch (err) {
    throw new Error('Could not read that receipt clearly. Try a sharper, well-lit photo.');
  }

  if (!parsed || !Array.isArray(parsed.items) || !parsed.items.length || !parsed.total) {
    throw new Error('Could not find any line items on this receipt.');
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