const mongoose = require('mongoose');

const reminderSchema = new mongoose.Schema(
  {
    fromUser: {
      // the person who owes the money
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    toUser: {
      // the person who is owed the money
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    group: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Group',
      required: true,
    },
    amount: {
      type: Number,
      required: true,
      min: [0.01, 'Amount must be greater than zero.'],
    },
    status: {
      type: String,
      enum: ['pending', 'overdue', 'sent', 'settled'],
      default: 'pending',
    },
    dueDate: {
      type: Date,
      required: true,
    },
    lastSentAt: {
      type: Date,
      default: null,
    },
    lastMessage: {
      type: String,
      default: null,
    },
  },
  { timestamps: true }
);

reminderSchema.index({ fromUser: 1, status: 1 });
reminderSchema.index({ toUser: 1, status: 1 });
reminderSchema.index({ dueDate: 1 });

module.exports = mongoose.model('Reminder', reminderSchema);
