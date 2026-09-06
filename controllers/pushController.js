const PushSubscription = require('../models/PushSubscription');
const { catchAsync, AppError } = require('../utils/helpers');
const { isConfigured, publicKey } = require('../config/webPush');

// GET /api/push/public-key — the frontend needs this to call
// PushManager.subscribe({ applicationServerKey: <this> })
exports.getPublicKey = catchAsync(async (req, res, next) => {
  if (!isConfigured) {
    return next(new AppError('Push notifications are not configured on this server yet.', 503));
  }
  res.status(200).json({ publicKey });
});

// POST /api/push/subscribe
// body: the PushSubscription object the browser's PushManager.subscribe() returned
exports.subscribe = catchAsync(async (req, res, next) => {
  const { endpoint, keys } = req.body;
  if (!endpoint || !keys || !keys.p256dh || !keys.auth) {
    return next(new AppError('A valid push subscription (endpoint + keys) is required.', 400));
  }

  // Upsert on endpoint: re-subscribing (e.g. after the browser silently
  // rotated the subscription) should update who it belongs to rather
  // than fail on a duplicate-key error or create a second stale row.
  await PushSubscription.findOneAndUpdate(
    { endpoint },
    {
      user: req.user.id,
      endpoint,
      keys: { p256dh: keys.p256dh, auth: keys.auth },
      userAgent: (req.get('user-agent') || '').slice(0, 300),
    },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );

  res.status(201).json({ message: 'Push notifications enabled on this device.' });
});

// POST /api/push/unsubscribe
// body: { endpoint }
exports.unsubscribe = catchAsync(async (req, res, next) => {
  const { endpoint } = req.body;
  if (!endpoint) return next(new AppError('endpoint is required.', 400));

  await PushSubscription.deleteOne({ endpoint, user: req.user.id });
  res.status(200).json({ message: 'Push notifications disabled on this device.' });
});