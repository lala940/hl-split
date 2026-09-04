/**
 * utils/openTripMap.js
 *
 * Free, no-billing-required source of real "places to visit" data —
 * genuine attractions with coordinates, a short description, and (where
 * available) a photo — to back up the AI trip suggester's guesses with
 * something verifiable. Unlike Gemini's "places" list (which is drawn
 * from the model's general knowledge and can occasionally invent or
 * mislocate a landmark), every place returned here comes from
 * OpenStreetMap/Wikidata/Wikipedia via OpenTripMap's public API.
 *
 * Setup: sign up free at https://opentripmap.io/product (no card needed)
 * and put the key in .env as OPENTRIPMAP_API_KEY. If that key is missing
 * or a request fails, every function here degrades gracefully — it
 * returns an empty array rather than throwing, so a hiccup on this
 * (optional, supplementary) data source never breaks the AI trip
 * suggester's main response.
 */

const BASE_URL = 'https://api.opentripmap.com/0.1/en/places';
const REQUEST_TIMEOUT_MS = 8000;

// Same idea as the Gemini response cache in aiTripSuggester.js — a
// destination's geocoded coordinates and its list of well-known
// attractions don't change day to day, and OpenTripMap's own free tier
// has its own rate limit, so avoid re-fetching the same destination
// repeatedly.
const CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days — real-world geography is stable
const cache = new Map();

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
  if (cache.size > 500) {
    const now = Date.now();
    for (const [k, v] of cache) {
      if (now > v.expiresAt) cache.delete(k);
    }
  }
}

async function fetchWithTimeout(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) throw new Error(`OpenTripMap responded ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

function isConfigured() {
  return !!process.env.OPENTRIPMAP_API_KEY;
}

/** Turns a place name ("Manali", "Goa, India") into { lat, lon }, or null if it can't be found. */
async function geocodePlace(name, opts = {}) {
  if (!isConfigured() || !name || !name.trim()) return null;

  // Default to biasing toward India: this app is built around Indian
  // travel (INR pricing, IRCTC-style transport tips), and OpenTripMap's
  // /geoname endpoint returns its single best (population-ranked) match
  // for a bare name — which can pick the wrong place entirely when a
  // name is reused within the country, e.g. "Manali" resolving to the
  // Chennai industrial suburb (an actual, previously observed bug)
  // instead of the well-known Himachal Pradesh hill station. Callers can
  // still pass `country: null` to search globally if ever needed.
  const country = opts.country === undefined ? 'IN' : opts.country;

  const cacheKey = `geo:${name.trim().toLowerCase()}:${country || 'global'}`;
  const cached = getCached(cacheKey);
  if (cached !== null) return cached;

  try {
    let url = `${BASE_URL}/geoname?name=${encodeURIComponent(name.trim())}&apikey=${process.env.OPENTRIPMAP_API_KEY}`;
    if (country) url += `&country=${encodeURIComponent(country)}`;
    const data = await fetchWithTimeout(url);
    if (!data || typeof data.lat !== 'number' || typeof data.lon !== 'number') {
      setCached(cacheKey, null);
      return null;
    }
    const result = { lat: data.lat, lon: data.lon, resolvedName: data.name || name };
    setCached(cacheKey, result);
    // Visibility for exactly the kind of mismatch that caused a prior bug —
    // OpenTripMap picking Chennai's "Manali" locality over the Himachal
    // Pradesh hill station of the same name. Logging what it actually
    // resolved to makes that kind of wrong-place match obvious in the
    // server console instead of only being discoverable by reading
    // through the returned places' descriptions in the UI.
    console.log(`[openTripMap] "${name}" resolved to "${result.resolvedName}" (${result.lat}, ${result.lon})`);
    return result;
  } catch (err) {
    console.warn('[openTripMap] geocodePlace failed:', err.message);
    return null;
  }
}

/**
 * Fetches up to `limit` well-known, well-rated attractions near a point,
 * each already resolved to its name, category, coordinates, and (when
 * available) a short description and a photo URL.
 */
async function getPlaceDetails(xid) {
  try {
    const url = `${BASE_URL}/xid/${encodeURIComponent(xid)}?apikey=${process.env.OPENTRIPMAP_API_KEY}`;
    const data = await fetchWithTimeout(url);
    return {
      name: data.name || '',
      kinds: data.kinds || '',
      description: (data.wikipedia_extracts && data.wikipedia_extracts.text) || (data.info && data.info.descr) || '',
      photoUrl: (data.preview && data.preview.source) || (data.image) || null,
      wikipediaUrl: data.wikipedia || null,
      lat: data.point ? data.point.lat : undefined,
      lon: data.point ? data.point.lon : undefined,
    };
  } catch (err) {
    console.warn(`[openTripMap] getPlaceDetails(${xid}) failed:`, err.message);
    return null;
  }
}

/**
 * Main entry point: given a destination name, returns real, verifiable
 * places to visit there (name, short description, photo where available).
 * Returns [] — never throws — if OpenTripMap isn't configured or the
 * lookup fails, so callers can always safely fall back to AI-only
 * suggestions.
 *
 * @param {string} destination
 * @param {{limit?: number, radiusMeters?: number}} [opts]
 */
async function getDestinationPlaces(destination, opts = {}) {
  if (!isConfigured()) return [];

  const limit = opts.limit || 6;
  const radius = opts.radiusMeters || 15000; // 15km — enough to cover a small city/hill-station's main sights

  const cacheKey = `places:${destination.trim().toLowerCase()}:${limit}:${radius}`;
  const cached = getCached(cacheKey);
  if (cached !== null) return cached;

  const geo = await geocodePlace(destination);
  if (!geo) return [];

  let candidates;
  try {
    const url = `${BASE_URL}/radius?radius=${radius}&lon=${geo.lon}&lat=${geo.lat}` +
      `&kinds=interesting_places,museums,natural,architecture&rate=2&format=json&limit=${limit}` +
      `&apikey=${process.env.OPENTRIPMAP_API_KEY}`;
    candidates = await fetchWithTimeout(url);
  } catch (err) {
    console.warn('[openTripMap] radius search failed:', err.message);
    return [];
  }

  if (!Array.isArray(candidates) || !candidates.length) {
    setCached(cacheKey, []);
    return [];
  }

  // Fetch details (description + photo) for each candidate in parallel —
  // a handful of small requests, well within the timeout budget.
  const detailed = await Promise.all(candidates.map((c) => getPlaceDetails(c.xid)));

  const places = detailed
    .filter((p) => p && p.name)
    .map((p) => ({
      name: p.name,
      area: geo.resolvedName,
      whyVisit: p.description ? truncate(p.description, 160) : humanizeKinds(p.kinds),
      photoUrl: p.photoUrl,
      wikipediaUrl: p.wikipediaUrl,
      lat: p.lat,
      lon: p.lon,
      source: 'opentripmap',
    }));

  setCached(cacheKey, places);
  return places;
}

function truncate(text, maxLen) {
  const clean = String(text).replace(/\s+/g, ' ').trim();
  return clean.length > maxLen ? clean.slice(0, maxLen - 1).trim() + '…' : clean;
}

function humanizeKinds(kinds) {
  const first = String(kinds || '').split(',')[0] || '';
  return first ? `A notable ${first.replace(/_/g, ' ')} spot.` : 'A notable local landmark.';
}

module.exports = { isConfigured, geocodePlace, getDestinationPlaces };