const mongoose = require('mongoose');

const notificationSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    title: {
      type: String,
      required: [true, 'Notification title is required.'],
      trim: true,
    },
    subtitle: {
      type: String,
      trim: true,
      default: '',
    },
    iconText: {
      // short glyph shown in the avatar-style badge, e.g. "AI", initials, "!"
      type: String,
      default: 'i',
      maxlength: 3,
    },
    color: {
      type: String,
      default: '#1B4332',
    },
    unread: {
      type: Boolean,
      default: true,
    },
  },
  { timestamps: true }
);

notificationSchema.index({ user: 1, unread: 1 });
notificationSchema.index({ user: 1, createdAt: -1 });

module.exports = mongoose.model('Notification', notificationSchema);
