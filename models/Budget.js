const mongoose = require('mongoose');

const budgetSchema = new mongoose.Schema(
  {
    group: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Group',
      required: true,
      unique: true, // one active monthly budget per group
    },
    monthlyLimit: {
      type: Number,
      required: [true, 'Monthly limit is required.'],
      min: [0.01, 'Monthly limit must be greater than zero.'],
    },
    alertAt80Percent: {
      type: Boolean,
      default: true,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Budget', budgetSchema);
