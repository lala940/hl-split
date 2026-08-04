const mongoose = require('mongoose');

const settingsSchema = new mongoose.Schema(
  {
    emailNotifications: { type: Boolean, default: true },
    whatsappReminders: { type: Boolean, default: true },
    weeklyDigest: { type: Boolean, default: true },
    budgetAlerts: { type: Boolean, default: true },
    twoFactorEnabled: { type: Boolean, default: false },
    currency: { type: String, default: 'INR' },
    language: { type: String, default: 'English' },
    reminderFrequency: {
      type: String,
      enum: ['Every 3 days until paid', 'Weekly', 'Only when overdue', "Never (I'll send manually)"],
      default: 'Every 3 days until paid',
    },
  },
  { _id: false }
);

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Name is required.'],
      trim: true,
      maxlength: [80, 'Name must be under 80 characters.'],
    },
    email: {
      type: String,
      required: [true, 'Email is required.'],
      unique: true,
      lowercase: true,
      trim: true,
      match: [/^[^\s@]+@[^\s@]+\.[^\s@]+$/, 'Enter a valid email address.'],
    },
    phone: {
      type: String,
      trim: true,
    },
    password: {
      type: String,
      required: [true, 'Password is required.'],
      minlength: [8, 'Password must be at least 8 characters.'],
      select: false, // never returned by default — controllers use .select('+password') when needed
    },
    upiId: {
      type: String,
      trim: true,
    },
    avatarUrl: {
      type: String,
      default: null,
    },
    settings: {
      type: settingsSchema,
      default: () => ({}),
    },
    passwordResetOTP: { type: String, select: false },
    passwordResetToken: { type: String, select: false },
    passwordResetExpires: { type: Date, select: false },
    twoFactorCode: { type: String, select: false },
    twoFactorCodeExpires: { type: Date, select: false },
  },
  { timestamps: true }
);

module.exports = mongoose.model('User', userSchema);