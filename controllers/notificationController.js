const Notification = require('../models/Notification');
const { catchAsync } = require('../utils/helpers');
const { sendPushToUser } = require('../utils/pushSender');

// GET /api/notifications
exports.getNotifications = catchAsync(async (req, res) => {
  const notifications = await Notification.find({ user: req.user.id })
    .sort({ createdAt: -1 })
    .limit(50);

  res.status(200).json(
    notifications.map((n) => ({
      id: n._id,
      title: n.title,
      subtitle: n.subtitle,
      iconText: n.iconText,
      color: n.color,
      unread: n.unread,
      createdAt: n.createdAt,
    }))
  );
});

// POST /api/notifications/read-all
exports.markAllRead = catchAsync(async (req, res) => {
  await Notification.updateMany({ user: req.user.id, unread: true }, { $set: { unread: false } });
  res.status(200).json({ message: 'All notifications marked as read.' });
});

// PATCH /api/notifications/:id/read
exports.markOneRead = catchAsync(async (req, res, next) => {
  const notification = await Notification.findOneAndUpdate(
    { _id: req.params.id, user: req.user.id },
    { unread: false },
    { new: true }
  );
  if (!notification) return res.status(404).json({ message: 'Notification not found.' });
  res.status(200).json({ message: 'Marked as read.' });
});

// GET /api/notifications/unread-count — powers the navbar bell dot
exports.getUnreadCount = catchAsync(async (req, res) => {
  const count = await Notification.countDocuments({ user: req.user.id, unread: true });
  res.status(200).json({ count });
});

/**
 * Internal helper (not a route) for other controllers to raise a
 * notification, e.g. notificationController.create({ user, title, ... })
 * from groupController after an invite, or reminderController after a
 * payment is received.
 *
 * Also fires a browser push notification to every device that user has
 * push enabled on — this is the single choke point every other
 * controller already calls to raise an in-app notification, so hooking
 * push in here means every existing notification trigger (new expense,
 * invite accepted, recurring bill generated, payment reminder, ...)
 * automatically also reaches the person's phone/desktop, with no changes
 * needed anywhere else in the codebase.
 */
exports.create = async ({ user, title, subtitle, iconText, color, url }) => {
  const notification = await Notification.create({
    user,
    title,
    subtitle,
    iconText: iconText || 'i',
    color: color || '#1B4332',
    unread: true,
  });

  // Best-effort and non-blocking: a slow/failed push should never delay
  // or fail whatever action triggered this notification in the first
  // place (e.g. saving a new expense). sendPushToUser already swallows
  // its own errors, but this catch is a last-resort safety net.
  sendPushToUser(user, { title, body: subtitle || '', url: url || '/notifications.html' })
    .catch((err) => console.warn('[notificationController] push send failed:', err.message));

  return notification;
};