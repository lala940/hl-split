/**
 * models/Trip.js
 * "Tour Plan" feature — lets a user (optionally tied to a group) plan a
 * trip end-to-end: hotel bookings, train/bus/flight tickets, and a photo
 * gallery of the trip. Kept as sub-documents on one Trip doc since all of
 * this is always read/written together on the trip-details page.
 */
const mongoose = require('mongoose');

const hotelSchema = new mongoose.Schema(
  {
    name: { type: String, required: [true, 'Hotel name is required.'], trim: true, maxlength: 120 },
    address: { type: String, trim: true, maxlength: 200, default: '' },
    checkIn: { type: Date },
    checkOut: { type: Date },
    bookingRef: { type: String, trim: true, maxlength: 60, default: '' }, // PNR / confirmation number
    cost: { type: Number, min: 0, default: 0 },
    notes: { type: String, trim: true, maxlength: 300, default: '' },
  },
  { timestamps: true }
);

const transportSchema = new mongoose.Schema(
  {
    mode: {
      type: String,
      enum: ['Train', 'Bus', 'Flight', 'Cab', 'Other'],
      required: [true, 'Transport mode is required.'],
    },
    operator: { type: String, trim: true, maxlength: 80, default: '' }, // IRCTC/train no., airline, bus operator...
    from: { type: String, required: [true, 'Departure place is required.'], trim: true, maxlength: 120 },
    to: { type: String, required: [true, 'Destination place is required.'], trim: true, maxlength: 120 },
    departureAt: { type: Date },
    arrivalAt: { type: Date },
    bookingRef: { type: String, trim: true, maxlength: 60, default: '' }, // PNR / ticket number
    seat: { type: String, trim: true, maxlength: 40, default: '' },
    cost: { type: Number, min: 0, default: 0 },
    notes: { type: String, trim: true, maxlength: 300, default: '' },
  },
  { timestamps: true }
);

const photoSchema = new mongoose.Schema(
  {
    url: { type: String, required: true },
    caption: { type: String, trim: true, maxlength: 140, default: '' },
    uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    uploadedAt: { type: Date, default: Date.now },
  },
  { _id: true }
);

const tripSchema = new mongoose.Schema(
  {
    user: {
      // trip creator / owner
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    group: {
      // optional — a trip can be personal or linked to an existing expense-splitting group
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Group',
      default: null,
    },
    title: {
      type: String,
      required: [true, 'Trip title is required.'],
      trim: true,
      maxlength: [100, 'Trip title must be under 100 characters.'],
    },
    destination: {
      type: String,
      required: [true, 'Destination is required.'],
      trim: true,
      maxlength: 120,
    },
    startDate: { type: Date, required: [true, 'Start date is required.'] },
    endDate: { type: Date, required: [true, 'End date is required.'] },
    description: { type: String, trim: true, maxlength: 1000, default: '' },
    budget: { type: Number, min: 0, default: 0 },
    coverPhoto: { type: String, default: '' }, // convenience pointer to one of photos[].url
    status: {
      type: String,
      enum: ['planning', 'upcoming', 'ongoing', 'completed', 'cancelled'],
      default: 'planning',
    },
    hotels: { type: [hotelSchema], default: [] },
    transports: { type: [transportSchema], default: [] },
    photos: { type: [photoSchema], default: [] },

    // Cache of the last AI ("Get AI suggestions") result for this trip, so we
    // don't re-hit the (shared, quota-limited) Gemini key on every page visit.
    aiSuggestions: { type: mongoose.Schema.Types.Mixed, default: null },
    aiSuggestionsOriginCity: { type: String, default: '' },
    aiSuggestionsGeneratedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

tripSchema.pre('validate', function (next) {
  if (this.startDate && this.endDate && this.endDate < this.startDate) {
    return next(new Error('End date cannot be before start date.'));
  }
  next();
});

// Total estimated cost across hotels + transport, handy for a trip summary card.
tripSchema.virtual('totalCost').get(function () {
  const hotelTotal = (this.hotels || []).reduce((sum, h) => sum + (h.cost || 0), 0);
  const transportTotal = (this.transports || []).reduce((sum, t) => sum + (t.cost || 0), 0);
  return Math.round((hotelTotal + transportTotal) * 100) / 100;
});
tripSchema.set('toJSON', { virtuals: true });
tripSchema.set('toObject', { virtuals: true });

tripSchema.index({ user: 1, startDate: -1 });
tripSchema.index({ group: 1 });

module.exports = mongoose.model('Trip', tripSchema);