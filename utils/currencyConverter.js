/**
 * utils/currencyConverter.js
 *
 * Groups can each have their own currency (`Group.currency`), but nothing
 * ever converted between them — the dashboard summary and any other
 * cross-group total just added raw numbers together regardless of
 * currency, which silently produces a meaningless total the moment a
 * user has even one non-INR group.
 *
 * This gives every controller a single `convert(amount, from, to)` /
 * `convertMany(...)` helper, backed by daily exchange rates that are
 * fetched from a free, no-key API and cached in memory (so we don't
 * hit the network on every request), with a static fallback table so
 * currency math still works even if the API is unreachable.
 */

const FALLBACK_RATES_TO_USD = {
  // Approximate, only used if the live rate fetch fails — good enough to
  // keep totals roughly sane rather than wildly wrong, never shown as
  // "live" data anywhere in the UI.
  USD: 1,
  INR: 83.5,
  EUR: 0.92,
  GBP: 0.79,
  AED: 3.67,
  AUD: 1.52,
  CAD: 1.36,
  SGD: 1.34,
  JPY: 149.5,
};

const CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours — exchange rates don't need to be any fresher than that here
let cache = { base: null, rates: null, fetchedAt: 0 };

async function fetchLiveRates(base) {
  // Node 18+ has global fetch — no extra dependency needed.
  const res = await fetch(`https://api.frankfurter.dev/v1/latest?base=${encodeURIComponent(base)}`);
  if (!res.ok) throw new Error(`Rate API responded ${res.status}`);
  const data = await res.json();
  if (!data || !data.rates) throw new Error('Rate API returned no rates.');
  return { ...data.rates, [base]: 1 };
}

/** Returns a { CURRENCY: rateFromBase } map, using the cache when it's fresh. */
async function getRates(base = 'USD') {
  const now = Date.now();
  if (cache.base === base && cache.rates && now - cache.fetchedAt < CACHE_TTL_MS) {
    return cache.rates;
  }

  try {
    const rates = await fetchLiveRates(base);
    cache = { base, rates, fetchedAt: now };
    return rates;
  } catch (err) {
    console.warn('currencyConverter: live rate fetch failed, using fallback table:', err.message);
    const baseToUsd = FALLBACK_RATES_TO_USD[base] || 1;
    const fallback = {};
    Object.entries(FALLBACK_RATES_TO_USD).forEach(([code, toUsd]) => {
      fallback[code] = toUsd / baseToUsd;
    });
    
    // NAYA CODE: Fallback rates ko cache me store karein taaki bar-bar request na jaye
    cache = { base, rates: fallback, fetchedAt: now };
    
    return fallback;
  }
}

/** Converts a single amount between two ISO currency codes. */
async function convert(amount, from, to) {
  const fromCode = (from || 'INR').toUpperCase();
  const toCode = (to || 'INR').toUpperCase();
  if (fromCode === toCode) return Math.round(Number(amount) * 100) / 100;

  const rates = await getRates(fromCode);
  const rate = rates[toCode];
  if (!rate) return Math.round(Number(amount) * 100) / 100; // unknown currency — don't silently mangle the number

  return Math.round(Number(amount) * rate * 100) / 100;
}

/**
 * Converts a list of { amount, currency } items to a single target
 * currency and returns their sum — this is the function
 * controllers actually want when aggregating across groups/expenses
 * that may not all share one currency.
 */
async function sumConverted(items, targetCurrency) {
  let total = 0;
  for (const item of items) {
    total += await convert(item.amount, item.currency, targetCurrency);
  }
  return Math.round(total * 100) / 100;
}

module.exports = { convert, sumConverted, getRates, FALLBACK_RATES_TO_USD };