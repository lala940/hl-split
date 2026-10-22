const mongoose = require('mongoose');

/**
 * A personal income entry — salary, freelance payment, gift, refund, etc.
 * Unlike an Expense it is never split with a group; it belongs to one user.
 *
 *   total = quantity × price   (stored so lists/summaries don't recompute it)
 */
const INCOME_CATEGORIES = ['Salary', 'Freelance', 'Business', 'Investment', 'Gift', 'Refund', 'Other'];

const incomeSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    title: {
      type: String,
      required: [true, 'Title is required.'],
      trim: true,
      maxlength: [140, 'Title must be under 140 characters.'],
    },
    category: {
      type: String,
      enum: INCOME_CATEGORIES,
      default: 'Other',
    },
    quantity: {
      type: Number,
      required: [true, 'Quantity is required.'],
      min: [0.01, 'Quantity must be greater than zero.'],
      default: 1,
    },
    // Price of ONE unit.
    price: {
      type: Number,
      required: [true, 'Price is required.'],
      min: [0, 'Price cannot be negative.'],
    },
    // quantity × price, rounded to 2 decimals (set in the controller).
    total: {
      type: Number,
      required: true,
      min: 0,
    },
    // Date AND time the money was received.
    receivedAt: {
      type: Date,
      required: [true, 'Date and time are required.'],
      default: Date.now,
    },
  },
  { timestamps: true }
);

incomeSchema.index({ user: 1, receivedAt: -1 });

const Income = mongoose.model('Income', incomeSchema);
Income.CATEGORIES = INCOME_CATEGORIES;

module.exports = Income;