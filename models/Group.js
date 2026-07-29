const mongoose = require('mongoose');

const memberSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    role: { type: String, enum: ['admin', 'member'], default: 'member' },
    joinedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const groupSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Group name is required.'],
      trim: true,
      maxlength: [80, 'Group name must be under 80 characters.'],
    },
    type: {
      type: String,
      enum: ['Trip', 'Home / Flatmates', 'Family', 'Event', 'Other'],
      default: 'Other',
    },
    currency: {
      type: String,
      default: 'INR',
    },
    members: {
      type: [memberSchema],
      validate: {
        validator: (v) => Array.isArray(v) && v.length > 0,
        message: 'A group needs at least one member.',
      },
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    inviteCode: {
      // short code embedded in the QR-code join link (see groupController.getInviteLink)
      type: String,
      unique: true,
      sparse: true, // only groups that have generated a QR code have one
    },
  },
  { timestamps: true }
);

groupSchema.index({ 'members.user': 1 });

module.exports = mongoose.model('Group', groupSchema);
