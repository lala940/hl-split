const mongoose = require('mongoose');

const receiptItemSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    price: { type: Number, required: true, min: 0 },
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