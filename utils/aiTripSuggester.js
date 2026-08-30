/**
 * utils/aiTripSuggester.js
 * Powers the "AI trip suggestions" button on trip-details.html — given a
 * destination (plus optional dates/budget), asks Gemini for a structured
 * shortlist of hotel areas, how to get there (train/bus/flight), and
 * places worth visiting.
 *
 * IMPORTANT: Gemini has no live internet/booking access, so this returns
 * general knowledge — typical areas, price bands, well-known operators —
 * not live prices or availability. The controller/frontend label this
 * clearly as "AI suggestions, verify before booking".
 */
const model = require('../config/gemini');

const GEMINI_TIMEOUT_MS = 20000;

function withTimeout(promise, ms) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error('Gemini request timed out')), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

function buildPrompt({ destination, originCity, startDate, endDate, budget }) {
  const tripLength = startDate && endDate
    ? `Travel dates: ${new Date(startDate).toDateString()} to ${new Date(endDate).toDateString()}.`
    : '';
  const budgetLine = budget ? `Approximate total budget: ₹${budget}.` : '';
  const originLine = originCity ? `Traveling from: ${originCity}.` : '';

  return `You are a knowledgeable Indian travel-planning assistant inside a group-expense app
called HL Split. A user is planning a trip to "${destination}". ${originLine} ${tripLength} ${budgetLine}

Using your general travel knowledge (you do NOT have live internet or booking access, so never
invent exact prices, availability, or real-time schedules — give realistic typical ranges and
well-known options instead), return STRICT JSON only, no commentary, no markdown fences, in this
exact shape:
{
  "destinationSummary": string (1-2 sentences: what kind of trip this place is good for),
  "hotels": [
    { "area": string, "name": string, "priceRange": string (e.g. "₹2,500–4,500/night"), "whyStay": string }
  ],
  "transport": [
    { "mode": "Train"|"Bus"|"Flight"|"Cab", "summary": string (typical route/operators/duration from a major nearby city or ${originCity || 'a major Indian city'}), "tip": string }
  ],
  "places": [
    { "name": string, "area": string, "whyVisit": string }
  ],
  "tips": [ string ]
}
Give 3-4 items each for "hotels", "transport" and "places", and 2-4 short items for "tips"
(best time to visit, local transport, safety, budget-saving ideas). Keep every string concise —
one sentence max. Base "hotels" and "places" on real, well-known areas/landmarks of the destination.`;
}

/**
 * @param {{destination:string, originCity?:string, startDate?:string, endDate?:string, budget?:number}} params
 */
async function suggestTripPlan(params) {
  if (!params || !params.destination || !params.destination.trim()) {
    throw new Error('A destination is required.');
  }

  const prompt = buildPrompt(params);

  let raw;
  try {
    const result = await withTimeout(model.generateContent(prompt), GEMINI_TIMEOUT_MS);
    raw = result.response.text();
  } catch (err) {
    console.error('[aiTripSuggester] Gemini call failed:', err?.status || err?.code || '', err?.message || err);
    const msg = String(err?.message || '');
    if (msg === 'Gemini request timed out') {
      throw new Error('The AI trip suggester is taking longer than usual. Please try again in a moment.');
    }
    if (/API key not valid|API_KEY_INVALID|401|403/i.test(msg)) {
      throw new Error('The Gemini API key is missing or invalid. Check GEMINI_API_KEY in your .env file.');
    }
    if (/429|quota|rate/i.test(msg)) {
      const isDailyQuota = /PerDay/i.test(msg);
      if (isDailyQuota) {
        throw new Error('The shared Gemini free-tier daily limit has been used up for today by your team. Suggestions are cached per trip, so already-generated ones will still show — try generating new ones again tomorrow, or switch to a paid Gemini API key.');
      }
      throw new Error('The AI trip suggester is rate-limited right now. Please wait a minute and try again.');
    }
    throw new Error('Could not reach the AI trip suggester right now. Please try again.');
  }

  const cleaned = raw.trim().replace(/^```json\s*|```$/g, '').trim();

  let parsed;
  try {
    parsed = JSON.parse(cleaned);
  } catch (err) {
    throw new Error('Could not generate suggestions for that destination. Try rephrasing it (e.g. "Manali, Himachal Pradesh").');
  }

  return {
    destinationSummary: parsed.destinationSummary || '',
    hotels: Array.isArray(parsed.hotels) ? parsed.hotels.slice(0, 6) : [],
    transport: Array.isArray(parsed.transport) ? parsed.transport.slice(0, 6) : [],
    places: Array.isArray(parsed.places) ? parsed.places.slice(0, 8) : [],
    tips: Array.isArray(parsed.tips) ? parsed.tips.slice(0, 5) : [],
  };
}

module.exports = { suggestTripPlan };