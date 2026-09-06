/**
 * utils/pushSender.js
 * Sends a push notification to every browser/device a user has
 * subscribed on. Always best-effort — like email sending elsewhere in
 * this app, a failed push should never break the request that triggered
 * it (e.g. adding an expense shouldn't fail just because a teammate's
 * phone can't be reached right now).
 */
const PushSubscription = require('../models/PushSubscription');
const { webpush, isConfigured } = require('../config/webPush');

/**
 * @param {string} userId
 * @param {{title: string, body: string, icon?: string, url?: string}} payload
 *   `url` is where the browser should navigate to if the notification is clicked.
 */
async function sendPushToUser(userId, payload) {
  if (!isConfigured) return; // silently a no-op if VAPID keys aren't set — see config/webPush.js

  const subscriptions = await PushSubscription.find({ user: userId });
  if (!subscriptions.length) return;

  const notificationPayload = JSON.stringify({
    title: payload.title,
    body: payload.body,
    icon: payload.icon || '/icons/icon-192.png',
    url: payload.url || '/notifications.html',
  });

  await Promise.all(
    subscriptions.map(async (sub) => {
      try {
        await webpush.sendNotification(
          { endpoint: sub.endpoint, keys: { p256dh: sub.keys.p256dh, auth: sub.keys.auth } },
          notificationPayload
        );
      } catch (err) {
        // 404/410 means the browser has permanently unsubscribed (user
        // revoked permission, cleared site data, or reinstalled) — the
        // endpoint will never work again, so delete it instead of
        // retrying it on every future notification forever.
        if (err.statusCode === 404 || err.statusCode === 410) {
          await PushSubscription.deleteOne({ _id: sub._id }).catch(() => {});
        } else {
          console.warn(`[pushSender] Failed to send push to subscription ${sub._id}:`, err.message);
        }
      }
    })
  );
}

module.exports = { sendPushToUser };