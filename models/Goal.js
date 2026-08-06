const mongoose = require('mongoose');

const contributionSchema = new mongoose.Schema(
  {
    amount: { type: Number, required: true, min: 0.01 },
    date: { type: Date, default: Date.now },
    note: { type: String, trim: true, maxlength: 140 },
  },
  { _id: false }
);

const goalSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    group: {
      // optional — a goal can be personal or tied to a shared group (e.g. "Goa trip fund")
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Group',
      default: null,
    },
    title: {
      type: String,
      required: [true, 'Goal title is required.'],
      trim: true,
      maxlength: [80, 'Goal title must be under 80 characters.'],
    },
    category: {
      type: String,
      enum: ['Trip', 'Emergency fund', 'Gadget', 'Event', 'Debt payoff', 'Other'],
      default: 'Other',
    },
    targetAmount: {
      type: Number,
      required: [true, 'Target amount is required.'],
      min: [1, 'Target amount must be greater than zero.'],
    },
    currentAmount: {
      type: Number,
      default: 0,
      min: 0,
    },
    targetDate: {
      type: Date,
      required: [true, 'Target date is required.'],
    },
    contributions: {
      type: [contributionSchema],
      default: [],
    },
    status: {
      type: String,
      enum: ['active', 'achieved', 'abandoned'],
      default: 'active',
    },
  },
  { timestamps: true }
);

goalSchema.index({ user: 1, status: 1 });

module.exports = mongoose.model('Goal', goalSchema);