const mongoose = require('mongoose');

const receiptItemSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    // No min:0 here — a line item can legitimately be negative
    // (e.g. "Discount (TUITION FEES): -1950" on a fee receipt).
    // Only the receipt's overall total is required to be non-negative.
    price: { type: Number, required: true },
  },
  { _id: false }
);

const receiptSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    imageUrl: {
      type: String,
      required: [true, 'Receipt image is required.'],
    },
    merchant: {
      type: String,
      trim: true,
      default: 'Unknown merchant',
    },
    date: {
      type: Date,
      default: Date.now,
    },
    items: {
      type: [receiptItemSchema],
      default: [],
    },
    total: {
      type: Number,
      required: true,
      min: 0,
    },
    category: {
      type: String,
      enum: ['Food & drink', 'Travel', 'Stay', 'Groceries', 'Utilities', 'Other'],
      default: 'Other',
    },
    linkedExpense: {
      // set once this scan is turned into an actual Expense via addExpense
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Expense',
      default: null,
    },
  },
  { timestamps: true }
);

receiptSchema.index({ user: 1, createdAt: -1 });

module.exports = mongoose.model('Receipt', receiptSchema);