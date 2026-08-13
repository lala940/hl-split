const mongoose = require('mongoose');
const { splitInputSchema } = require('./sharedSchemas');

/**
 * A recurring expense is a template: "every month, add a ₹1,200 wifi bill
 * to Flatmates 2B, paid by Priya, split equally." A daily scheduler
 * (utils/recurringExpenseScheduler.js) finds templates whose `nextRunAt`
 * has passed and creates a real Expense from each one, then advances
 * `nextRunAt` to the following occurrence.
 */
const recurringExpenseSchema = new mongoose.Schema(
  {
    description: {
      type: String,
      required: [true, 'Description is required.'],
      trim: true,
      maxlength: [140, 'Description must be under 140 characters.'],
    },
    amount: {
      type: Number,
      required: [true, 'Amount is required.'],
      min: [0.01, 'Amount must be greater than zero.'],
    },
    group: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Group',
      required: true,
    },
    category: {
      type: String,
      enum: ['Food & drink', 'Travel', 'Stay', 'Groceries', 'Utilities', 'Other'],
      default: 'Other',
    },
    paidBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    splitType: {
      type: String,
      enum: ['equally', 'by amount', 'by percentage', 'by shares'],
      default: 'equally',
    },
    // Only used when splitType isn't 'equally' — same {user, value} shape
    // the one-off expense endpoints accept, re-applied on every occurrence
    // (so if the group's members change, splits are recomputed against the
    // current member list rather than silently going stale).
    splitInputs: {
      type: [splitInputSchema],
      default: [],
    },
    frequency: {
      type: String,
      enum: ['weekly', 'monthly', 'yearly'],
      required: true,
    },
    startDate: {
      type: Date,
      required: true,
      default: Date.now,
    },
    endDate: {
      type: Date,
      default: null, // null = repeats indefinitely until paused/deleted
    },
    nextRunAt: {
      type: Date,
      required: true,
    },
    active: {
      type: Boolean,
      default: true,
    },
    lastRunAt: {
      type: Date,
      default: null,
    },
    // Every real Expense this template has generated, newest first — capped
    // client-side to a reasonable preview; kept mainly for "last created" info.
    generatedCount: {
      type: Number,
      default: 0,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
  },
  { timestamps: true }
);

recurringExpenseSchema.index({ active: 1, nextRunAt: 1 });
recurringExpenseSchema.index({ group: 1 });

module.exports = mongoose.model('RecurringExpense', recurringExpenseSchema);