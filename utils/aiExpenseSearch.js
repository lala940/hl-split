/**
 * utils/aiExpenseSearch.js
 * Turns a free-text query ("food expenses over 500 last month paid by Rahul")
 * into a structured filter Mongo can use. Tries Gemini first for the fuzzy
 * stuff (dates, amounts, intent), then falls back to a small regex-based
 * parser if Gemini is unavailable/slow/mis-parses, so search never breaks.
 */
const model = require('../config/gemini');

const SEARCH_TIMEOUT_MS = 6000;
const CATEGORIES = ['Food & drink', 'Travel', 'Stay', 'Groceries', 'Utilities', 'Other'];

function withTimeout(promise, ms) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error('Gemini request timed out')), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

function startOfDay(d) {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

/** Small deterministic parser used as a fallback and to sanity-check Gemini's output. */
function heuristicParse(query, memberNames) {
  const q = query.toLowerCase();
  const filter = {};
  const now = new Date();

  // amounts: "over 500", "above 1000", "under 200", "less than 300", "between 100 and 500"
  const between = q.match(/between\s+(\d+(?:\.\d+)?)\s+and\s+(\d+(?:\.\d+)?)/);
  const over = q.match(/(?:over|above|more than|greater than)\s*(?:rs\.?|₹|inr)?\s*(\d+(?:\.\d+)?)/);
  const under = q.match(/(?:under|below|less than)\s*(?:rs\.?|₹|inr)?\s*(\d+(?:\.\d+)?)/);
  if (between) {
    filter.minAmount = Number(between[1]);
    filter.maxAmount = Number(between[2]);
  } else {
    if (over) filter.minAmount = Number(over[1]);
    if (under) filter.maxAmount = Number(under[1]);
  }

  // dates
  if (/\btoday\b/.test(q)) {
    filter.from = startOfDay(now);
  } else if (/\byesterday\b/.test(q)) {
    const y = new Date(now);
    y.setDate(y.getDate() - 1);
    filter.from = startOfDay(y);
    filter.to = startOfDay(now);
  } else if (/\bthis week\b/.test(q)) {
    const d = new Date(now);
    d.setDate(d.getDate() - d.getDay());
    filter.from = startOfDay(d);
  } else if (/\blast week\b/.test(q)) {
    const d = new Date(now);
    d.setDate(d.getDate() - d.getDay() - 7);
    filter.from = startOfDay(d);
    const e = new Date(d);
    e.setDate(e.getDate() + 7);
    filter.to = e;
  } else if (/\bthis month\b/.test(q)) {
    filter.from = new Date(now.getFullYear(), now.getMonth(), 1);
  } else if (/\blast month\b/.test(q)) {
    filter.from = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    filter.to = new Date(now.getFullYear(), now.getMonth(), 1);
  }

  // category — match any known category name (or a couple of common synonyms)
  const categorySynonyms = {
    'food & drink': ['food', 'drink', 'restaurant', 'dining', 'eating out'],
    travel: ['travel', 'trip', 'flight', 'cab', 'taxi', 'uber'],
    stay: ['stay', 'hotel', 'accommodation', 'lodging'],
    groceries: ['groceries', 'grocery', 'supermarket'],
    utilities: ['utilities', 'utility', 'electricity', 'wifi', 'internet', 'rent'],
  };
  for (const cat of CATEGORIES) {
    const synonyms = categorySynonyms[cat.toLowerCase()] || [cat.toLowerCase()];
    if (synonyms.some((s) => q.includes(s))) {
      filter.category = cat;
      break;
    }
  }

  // person — match against known member first names/full names
  if (Array.isArray(memberNames)) {
    const found = memberNames.find((name) => name && q.includes(name.toLowerCase()));
    if (found) filter.personName = found;
  }

  // whatever's left over becomes a loose keyword match against the description
  let keyword = query
    .replace(/(?:over|above|more than|greater than|under|below|less than|between)\s*(?:rs\.?|₹|inr)?\s*\d+(?:\.\d+)?(?:\s+and\s+\d+(?:\.\d+)?)?/gi, '')
    .replace(/\b(today|yesterday|this week|last week|this month|last month|paid by|expenses?|show me|find|search)\b/gi, '')
    .trim();
  if (filter.personName) keyword = keyword.replace(new RegExp(filter.personName, 'i'), '').trim();
  if (filter.category) keyword = keyword.replace(new RegExp(filter.category, 'i'), '').trim();
  if (keyword) filter.keyword = keyword;

  return filter;
}

/**
 * @param {string} query natural-language search text from the user
 * @param {string[]} memberNames names available to match against "paid by X"
 * @returns {Promise<object>} { category, minAmount, maxAmount, from, to, personName, keyword }
 */
async function parseSearchQuery(query, memberNames = []) {
  const fallback = heuristicParse(query, memberNames);

  try {
    const prompt = `You convert a natural-language expense search into strict JSON filters.
Known categories: ${CATEGORIES.join(', ')}.
Known people: ${memberNames.join(', ') || 'none'}.
Today's date: ${new Date().toISOString().slice(0, 10)}.
Query: "${query}"

Return ONLY a JSON object (no markdown, no explanation) with any of these keys that apply — omit keys that don't apply:
{"category": one of the known categories, "minAmount": number, "maxAmount": number, "from": "YYYY-MM-DD", "to": "YYYY-MM-DD", "personName": one of the known people, "keyword": short leftover free-text to match in the description}`;

    const result = await withTimeout(model.generateContent(prompt), SEARCH_TIMEOUT_MS);
    const text = result.response.text().trim().replace(/^```json\s*|```$/g, '');
    const parsed = JSON.parse(text);

    const clean = {};
    if (parsed.category && CATEGORIES.includes(parsed.category)) clean.category = parsed.category;
    if (typeof parsed.minAmount === 'number') clean.minAmount = parsed.minAmount;
    if (typeof parsed.maxAmount === 'number') clean.maxAmount = parsed.maxAmount;
    if (parsed.from && !isNaN(Date.parse(parsed.from))) clean.from = new Date(parsed.from);
    if (parsed.to && !isNaN(Date.parse(parsed.to))) clean.to = new Date(parsed.to);
    if (parsed.personName && memberNames.some((n) => n.toLowerCase() === String(parsed.personName).toLowerCase())) {
      clean.personName = parsed.personName;
    }
    if (parsed.keyword && String(parsed.keyword).trim()) clean.keyword = String(parsed.keyword).trim();

    // If Gemini returned essentially nothing useful, prefer the heuristic parse instead.
    return Object.keys(clean).length ? clean : fallback;
  } catch (err) {
    return fallback;
  }
}

module.exports = { parseSearchQuery, heuristicParse, CATEGORIES };