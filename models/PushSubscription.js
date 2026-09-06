const mongoose = require('mongoose');

/**
 * One document per browser/device a user has enabled push notifications
 * on — a user can have several (phone + laptop), so this is not embedded
 * on the User model. `endpoint` is unique per browser install and is
 * what the Push API gives the frontend to hand to us; `keys` are the
 * encryption material required to send an encrypted push payload to it.
 */
const pushSubscriptionSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    endpoint: {
      type: String,
      required: true,
      unique: true,
    },
    keys: {
      p256dh: { type: String, required: true },
      auth: { type: String, required: true },
    },
    userAgent: { type: String, trim: true, maxlength: 300, default: '' },
  },
  { timestamps: true }
);

pushSubscriptionSchema.index({ user: 1 });

module.exports = mongoose.model('PushSubscription', pushSubscriptionSchema);