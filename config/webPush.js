/**
 * config/webPush.js
 * Configures the "web-push" library with VAPID keys so the server can
 * send browser push notifications without any third-party paid service
 * (Firebase Cloud Messaging, OneSignal, etc.) — the Push API + VAPID is
 * a W3C standard supported natively by every major browser.
 *
 * Setup (one-time): generate a VAPID key pair and put them in .env:
 *   npx web-push generate-vapid-keys
 * Then add to .env:
 *   VAPID_PUBLIC_KEY=...
 *   VAPID_PRIVATE_KEY=...
 *   VAPID_SUBJECT=mailto:you@example.com   (or your site's https:// URL)
 *
 * Requires the "web-push" package: npm install web-push
 */
const webpush = require('web-push');

const { VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT } = process.env;

const isConfigured = !!(VAPID_PUBLIC_KEY && VAPID_PRIVATE_KEY);

if (isConfigured) {
  webpush.setVapidDetails(
    VAPID_SUBJECT || 'mailto:admin@example.com',
    VAPID_PUBLIC_KEY,
    VAPID_PRIVATE_KEY
  );
} else {
  console.warn('⚠️  Push notifications disabled — VAPID_PUBLIC_KEY/VAPID_PRIVATE_KEY not set in .env.');
  console.warn('    Run "npx web-push generate-vapid-keys" to generate a pair, then add them to .env.');
}

module.exports = { webpush, isConfigured, publicKey: VAPID_PUBLIC_KEY };