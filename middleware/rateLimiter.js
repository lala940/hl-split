/**
 * middleware/rateLimiter.js
 * Throttles request volume so a single client (or a scripted attack)
 * can't exhaust the event loop / DB connections and take the whole
 * app down for everyone else. Three tiers:
 *   - apiLimiter: generous, applied to all /api/* traffic
 *   - authLimiter: tight, applied to login/register/OTP to slow brute force
 *   - aiLimiter: tighter still, applied to Gemini-backed endpoints since
 *     those are the slowest/most expensive requests to serve
 */
const { rateLimit, ipKeyGenerator } = require('express-rate-limit');

const trustedProxyKeyGenerator = (req) => ipKeyGenerator(req.ip);

const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 500, // requests per IP per window — generous for normal use, blocks scripted abuse
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: trustedProxyKeyGenerator,
  message: { status: 'fail', message: 'Too many requests. Please slow down and try again shortly.' },
});

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20, // login/register/OTP attempts per IP per window — brute-force protection
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: trustedProxyKeyGenerator,
  skipSuccessfulRequests: true, // only failed attempts (wrong password etc.) count against the limit
  message: { status: 'fail', message: 'Too many attempts. Please wait a few minutes before trying again.' },
});

const aiLimiter = rateLimit({
  windowMs: 5 * 60 * 1000,
  max: 60, // AI-backed calls per IP per 5 minutes — protects the Gemini quota and slow-request budget
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: trustedProxyKeyGenerator,
  message: { status: 'fail', message: 'Too many AI requests right now. Please wait a moment and try again.' },
});

module.exports = { apiLimiter, authLimiter, aiLimiter };