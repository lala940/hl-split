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
const { AppError } = require('./helpers');
const openTripMap = require('./openTripMap');

const GEMINI_TIMEOUT_MS = 20000;

// ---------------------------------------------------------------------
// Response cache — a trip's destination/dates/budget rarely change
// between one click of "Get AI suggestions" and the next, but Gemini's
// free tier only allows a small number of requests per day (the quota
// error seen in testing: "limit: 20, model: gemini-3.5-flash"). Caching
// identical requests in memory means re-opening the same trip, or a
// teammate clicking the button again, doesn't burn another unit of that
// quota for a result that would come back basically the same anyway.
// ---------------------------------------------------------------------
const CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const cache = new Map(); // key -> { data, expiresAt }

function cacheKey({ destination, originCity, startDate, endDate, budget }) {
  return JSON.stringify({
    d: String(destination || '').trim().toLowerCase(),
    o: String(originCity || '').trim().toLowerCase(),
    s: startDate || '',
    e: endDate || '',
    b: budget || '',
  });
}

function getCached(key) {
  const entry = cache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    cache.delete(key);
    return null;
  }
  return entry.data;
}

function setCached(key, data) {
  cache.set(key, { data, expiresAt: Date.now() + CACHE_TTL_MS });
  // Simple unbounded-growth guard — this is an in-memory cache with no
  // persistence, so an occasional sweep of expired entries is enough;
  // it never needs to survive a restart.
  if (cache.size > 500) {
    const now = Date.now();
    for (const [k, v] of cache) {
      if (now > v.expiresAt) cache.delete(k);
    }
  }
}

function withTimeout(promise, ms) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error('Gemini request timed out')), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

/**
 * Pulls the JSON object out of Gemini's raw text response, regardless of
 * whatever the model wrapped around it — a ```json fence, a leading
 * "Here's the JSON:" preamble, or trailing commentary. Taking everything
 * between the first "{" and the last "}" is far more robust than trying
 * to strip specific fence patterns with a regex.
 */
function extractJsonObject(text) {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start === -1 || end === -1 || end < start) return text.trim();
  return text.slice(start, end + 1);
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
    throw new AppError('A destination is required.', 400);
  }

  const key = cacheKey(params);
  const cached = getCached(key);
  if (cached) {
    return { ...cached, cached: true };
  }

  const prompt = buildPrompt(params);

  let raw;
  try {
    // Trip suggestions ask for a lot of structured data in one go (up to
    // 6 hotels, 6 transport options, 8 places, 5 tips — each with several
    // fields), which regularly exceeds the shared 1024-token default in
    // config/gemini.js (that default is sized for simpler jobs like
    // receipt scanning). Overriding maxOutputTokens just for this call
    // avoids truncated, invalid JSON without loosening the limit for
    // every other AI feature that shares this model instance.
    const request = {
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: { maxOutputTokens: 2048 },
    };
    const result = await withTimeout(model.generateContent(request), GEMINI_TIMEOUT_MS);
    raw = result.response.text();
  } catch (err) {
    console.error('[aiTripSuggester] Gemini call failed:', err?.status || err?.code || '', err?.message || err);
    const msg = String(err?.message || '');
    if (msg === 'Gemini request timed out') {
      throw new AppError('The AI trip suggester is taking longer than usual. Please try again in a moment.', 503);
    }
    if (/API key not valid|API_KEY_INVALID|401|403/i.test(msg)) {
      throw new AppError('The Gemini API key is missing or invalid. Check GEMINI_API_KEY in your .env file.', 500);
    }
    if (/429|quota|rate/i.test(msg)) {
      // Free-tier daily quota is small (20 requests/day at time of writing) —
      // surface that explicitly rather than a generic rate-limit message,
      // since "try again in a moment" is misleading when the quota resets
      // once a day, not once a minute.
      throw new AppError('The AI trip suggester has hit its daily usage limit on the free Gemini tier. Please try again tomorrow, or upgrade the Gemini API plan.', 429);
    }
    throw new AppError('Could not reach the AI trip suggester right now. Please try again.', 503);
  }

  const cleaned = extractJsonObject(raw);

  let parsed;
  try {
    parsed = JSON.parse(cleaned);
  } catch (err) {
    // A truncated response (hit maxOutputTokens before finishing valid
    // JSON) and a genuinely malformed one both land here, but they need
    // different guidance — check whether raw looks cut off mid-object
    // (no closing brace at the very end) so the log makes the real cause
    // obvious instead of always blaming the destination text.
    const looksTruncated = !raw.trim().endsWith('}') && !raw.trim().endsWith('```');
    console.error(
      `[aiTripSuggester] Could not parse Gemini response as JSON${looksTruncated ? ' (response looks truncated — consider raising maxOutputTokens further)' : ''}. Raw response was:\n`,
      raw
    );
    throw new AppError('Could not generate suggestions for that destination. Try rephrasing it (e.g. "Manali, Himachal Pradesh").', 422);
  }

  const data = {
    destinationSummary: parsed.destinationSummary || '',
    hotels: Array.isArray(parsed.hotels) ? parsed.hotels.slice(0, 6) : [],
    transport: Array.isArray(parsed.transport) ? parsed.transport.slice(0, 6) : [],
    places: Array.isArray(parsed.places) ? parsed.places.slice(0, 8) : [],
    tips: Array.isArray(parsed.tips) ? parsed.tips.slice(0, 5) : [],
  };

  // Valid JSON with an empty hotels/transport/tips array is a different
  // failure mode than a parse error (nothing throws, so nothing else
  // would ever surface this) — log the raw response so it's possible to
  // tell whether Gemini genuinely had nothing to say for this
  // destination, or produced something the parsing above is silently
  // dropping.
  const emptyFields = ['hotels', 'transport', 'places', 'tips'].filter((f) => data[f].length === 0);
  if (emptyFields.length) {
    console.warn(
      `[aiTripSuggester] Gemini returned valid JSON but with empty [${emptyFields.join(', ')}] for "${params.destination}". Raw response was:\n`,
      raw
    );
  }

  // Swap the AI's guessed "places to visit" for real, verifiable ones
  // from OpenTripMap (real coordinates, a Wikipedia-sourced description,
  // and often a photo) whenever it's configured and actually finds
  // something for this destination. If OPENTRIPMAP_API_KEY isn't set, or
  // the lookup comes back empty (obscure destination, network hiccup),
  // this silently keeps the AI-generated "places" list from above instead
  // — the trip suggester never fails or shows less just because this
  // supplementary source didn't have data.
  try {
    const realPlaces = await openTripMap.getDestinationPlaces(params.destination, { limit: 6 });
    if (realPlaces.length) {
      data.places = realPlaces;
    }
  } catch (err) {
    // getDestinationPlaces already catches its own errors and returns [],
    // so this is just an extra safety net — it should never actually fire.
    console.warn('[aiTripSuggester] OpenTripMap enrichment skipped:', err.message);
  }

  setCached(key, data);
  return { ...data, cached: false };
}

module.exports = { suggestTripPlan };