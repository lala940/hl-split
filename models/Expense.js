const mongoose = require('mongoose');

const splitSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    amount: { type: Number, required: true, min: 0 },
  },
  { _id: false }
);

const expenseSchema = new mongoose.Schema(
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
    date: {
      type: Date,
      default: Date.now,
    },
    group: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Group',
      required: function () {
        // Personal expenses (isPersonal: true) have no group at all.
        return !this.isPersonal;
      },
      default: null,
    },
    isPersonal: {
      type: Boolean,
      default: false,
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
    splits: {
      type: [splitSchema],
      default: [],
    },
    receiptUrl: {
      type: String,
      default: null,
    },
    settled: {
      type: Boolean,
      default: false,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
  },
  { timestamps: true }
);

expenseSchema.index({ group: 1, date: -1 });
expenseSchema.index({ group: 1, category: 1 });
expenseSchema.index({ description: 'text' });
expenseSchema.index({ isPersonal: 1, createdBy: 1, date: -1 });

module.exports = mongoose.model('Expense', expenseSchema);