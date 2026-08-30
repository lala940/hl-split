const Trip = require('../models/Trip');
const Group = require('../models/Group');
const { catchAsync, AppError } = require('../utils/helpers');
const { suggestTripPlan } = require('../utils/aiTripSuggester');

/** Trips are private to their owner, but if linked to a group, any group member may view them too. */
async function findAccessibleTrip(tripId, userId) {
  const trip = await Trip.findById(tripId);
  if (!trip) return null;

  if (trip.user.toString() === userId.toString()) return trip;

  if (trip.group) {
    const group = await Group.findOne({ _id: trip.group, 'members.user': userId });
    if (group) return trip;
  }
  return null;
}

function serializeTrip(trip) {
  return {
    id: trip._id,
    title: trip.title,
    destination: trip.destination,
    startDate: trip.startDate,
    endDate: trip.endDate,
    description: trip.description,
    budget: trip.budget,
    coverPhoto: trip.coverPhoto,
    status: trip.status,
    group: trip.group,
    hotels: trip.hotels,
    transports: trip.transports,
    photos: trip.photos,
    totalCost: trip.totalCost,
    aiSuggestions: trip.aiSuggestions || null,
    aiSuggestionsGeneratedAt: trip.aiSuggestionsGeneratedAt || null,
    createdAt: trip.createdAt,
  };
}

// POST /api/trips
// body: { title, destination, startDate, endDate, description?, budget?, groupId? }
exports.createTrip = catchAsync(async (req, res, next) => {
  const { title, destination, startDate, endDate, description, budget, groupId } = req.body;

  if (!title || !destination || !startDate || !endDate) {
    return next(new AppError('Title, destination, start date and end date are required.', 400));
  }
  if (new Date(endDate) < new Date(startDate)) {
    return next(new AppError('End date cannot be before start date.', 400));
  }

  if (groupId) {
    const group = await Group.findOne({ _id: groupId, 'members.user': req.user.id });
    if (!group) return next(new AppError('Group not found.', 404));
  }

  const trip = await Trip.create({
    user: req.user.id,
    group: groupId || null,
    title,
    destination,
    startDate,
    endDate,
    description: description || '',
    budget: budget || 0,
  });

  res.status(201).json(serializeTrip(trip));
});

// GET /api/trips?status=upcoming&groupId=...
exports.getTrips = catchAsync(async (req, res) => {
  const { status, groupId } = req.query;

  const orFilter = [{ user: req.user.id }];
  const myGroups = await Group.find({ 'members.user': req.user.id }).select('_id');
  if (myGroups.length) orFilter.push({ group: { $in: myGroups.map((g) => g._id) } });

  const filter = { $or: orFilter };
  if (status) filter.status = status;
  if (groupId) filter.group = groupId;

  const trips = await Trip.find(filter).sort({ startDate: -1 });
  res.status(200).json(trips.map(serializeTrip));
});

// GET /api/trips/:id
exports.getTripById = catchAsync(async (req, res, next) => {
  const trip = await findAccessibleTrip(req.params.id, req.user.id);
  if (!trip) return next(new AppError('Trip not found.', 404));
  res.status(200).json(serializeTrip(trip));
});

// PUT /api/trips/:id
exports.updateTrip = catchAsync(async (req, res, next) => {
  const { title, destination, startDate, endDate, description, budget, status } = req.body;

  const trip = await Trip.findOneAndUpdate(
    { _id: req.params.id, user: req.user.id }, // only the owner can edit trip-level details
    { title, destination, startDate, endDate, description, budget, status },
    { new: true, runValidators: true, omitUndefined: true }
  );
  if (!trip) return next(new AppError('Trip not found.', 404));

  res.status(200).json(serializeTrip(trip));
});

// DELETE /api/trips/:id
exports.deleteTrip = catchAsync(async (req, res, next) => {
  const trip = await Trip.findOneAndDelete({ _id: req.params.id, user: req.user.id });
  if (!trip) return next(new AppError('Trip not found.', 404));
  res.status(200).json({ message: 'Trip deleted.' });
});

/* ------------------------------ hotels ------------------------------ */

// POST /api/trips/:id/hotels
// body: { name, address?, checkIn?, checkOut?, bookingRef?, cost?, notes? }
exports.addHotel = catchAsync(async (req, res, next) => {
  const trip = await findAccessibleTrip(req.params.id, req.user.id);
  if (!trip) return next(new AppError('Trip not found.', 404));

  const { name } = req.body;
  if (!name) return next(new AppError('Hotel name is required.', 400));

  trip.hotels.push(req.body);
  await trip.save();
  res.status(201).json(serializeTrip(trip));
});

// PUT /api/trips/:id/hotels/:hotelId
exports.updateHotel = catchAsync(async (req, res, next) => {
  const trip = await findAccessibleTrip(req.params.id, req.user.id);
  if (!trip) return next(new AppError('Trip not found.', 404));

  const hotel = trip.hotels.id(req.params.hotelId);
  if (!hotel) return next(new AppError('Hotel entry not found.', 404));

  Object.assign(hotel, req.body);
  await trip.save();
  res.status(200).json(serializeTrip(trip));
});

// DELETE /api/trips/:id/hotels/:hotelId
exports.deleteHotel = catchAsync(async (req, res, next) => {
  const trip = await findAccessibleTrip(req.params.id, req.user.id);
  if (!trip) return next(new AppError('Trip not found.', 404));

  const hotel = trip.hotels.id(req.params.hotelId);
  if (!hotel) return next(new AppError('Hotel entry not found.', 404));

  hotel.deleteOne();
  await trip.save();
  res.status(200).json(serializeTrip(trip));
});

/* ------------------------------ transport (train / bus / flight) ------------------------------ */

// POST /api/trips/:id/transport
// body: { mode, operator?, from, to, departureAt?, arrivalAt?, bookingRef?, seat?, cost?, notes? }
exports.addTransport = catchAsync(async (req, res, next) => {
  const trip = await findAccessibleTrip(req.params.id, req.user.id);
  if (!trip) return next(new AppError('Trip not found.', 404));

  const { mode, from, to } = req.body;
  if (!mode || !from || !to) {
    return next(new AppError('Mode, "from" and "to" are required.', 400));
  }

  trip.transports.push(req.body);
  await trip.save();
  res.status(201).json(serializeTrip(trip));
});

// PUT /api/trips/:id/transport/:transportId
exports.updateTransport = catchAsync(async (req, res, next) => {
  const trip = await findAccessibleTrip(req.params.id, req.user.id);
  if (!trip) return next(new AppError('Trip not found.', 404));

  const leg = trip.transports.id(req.params.transportId);
  if (!leg) return next(new AppError('Transport entry not found.', 404));

  Object.assign(leg, req.body);
  await trip.save();
  res.status(200).json(serializeTrip(trip));
});

// DELETE /api/trips/:id/transport/:transportId
exports.deleteTransport = catchAsync(async (req, res, next) => {
  const trip = await findAccessibleTrip(req.params.id, req.user.id);
  if (!trip) return next(new AppError('Trip not found.', 404));

  const leg = trip.transports.id(req.params.transportId);
  if (!leg) return next(new AppError('Transport entry not found.', 404));

  leg.deleteOne();
  await trip.save();
  res.status(200).json(serializeTrip(trip));
});

/* ------------------------------ photos ------------------------------ */

// POST /api/trips/:id/photos  (multipart/form-data, field name: "tripPhotos", up to 10)
// optional body: { caption } — applied to every photo in this batch
exports.uploadPhotos = catchAsync(async (req, res, next) => {
  const trip = await findAccessibleTrip(req.params.id, req.user.id);
  if (!trip) return next(new AppError('Trip not found.', 404));

  if (!req.files || !req.files.length) {
    return next(new AppError('No photos were uploaded.', 400));
  }

  const caption = (req.body.caption || '').slice(0, 140);
  const newPhotos = req.files.map((file) => ({
    url: `/uploads/trips/${file.filename}`,
    caption,
    uploadedBy: req.user.id,
  }));

  trip.photos.push(...newPhotos);
  if (!trip.coverPhoto) trip.coverPhoto = newPhotos[0].url;
  await trip.save();

  res.status(201).json(serializeTrip(trip));
});

// DELETE /api/trips/:id/photos/:photoId
exports.deletePhoto = catchAsync(async (req, res, next) => {
  const trip = await findAccessibleTrip(req.params.id, req.user.id);
  if (!trip) return next(new AppError('Trip not found.', 404));

  const photo = trip.photos.id(req.params.photoId);
  if (!photo) return next(new AppError('Photo not found.', 404));

  if (trip.coverPhoto === photo.url) trip.coverPhoto = '';
  photo.deleteOne();
  await trip.save();
  res.status(200).json(serializeTrip(trip));
});

// PUT /api/trips/:id/cover-photo   body: { url }
exports.setCoverPhoto = catchAsync(async (req, res, next) => {
  const trip = await findAccessibleTrip(req.params.id, req.user.id);
  if (!trip) return next(new AppError('Trip not found.', 404));

  const { url } = req.body;
  if (!url || !trip.photos.some((p) => p.url === url)) {
    return next(new AppError('That photo does not belong to this trip.', 400));
  }
  trip.coverPhoto = url;
  await trip.save();
  res.status(200).json(serializeTrip(trip));
});

/* ------------------------------ AI suggestions ------------------------------ */

// GET /api/trips/:id/ai-suggestions?originCity=Ahmedabad&regenerate=true
// Gemini-backed: suggests hotel areas, how to get there, and places to visit
// for this trip's destination. General knowledge, not live prices/booking.
//
// Cached on the trip: the free Gemini tier is shared across the whole team
// and has a small daily request cap, so unless ?regenerate=true is passed
// (or the origin city changes), we serve the last generated result instead
// of calling Gemini again.
exports.getAISuggestions = catchAsync(async (req, res, next) => {
  const trip = await findAccessibleTrip(req.params.id, req.user.id);
  if (!trip) return next(new AppError('Trip not found.', 404));

  const originCity = req.query.originCity || '';
  const forceRegenerate = req.query.regenerate === 'true';
  const hasFreshCache = trip.aiSuggestions && trip.aiSuggestionsOriginCity === originCity;

  if (hasFreshCache && !forceRegenerate) {
    return res.status(200).json({
      ...trip.aiSuggestions,
      cached: true,
      generatedAt: trip.aiSuggestionsGeneratedAt,
    });
  }

  const suggestions = await suggestTripPlan({
    destination: trip.destination,
    originCity,
    startDate: trip.startDate,
    endDate: trip.endDate,
    budget: trip.budget,
  });

  trip.aiSuggestions = suggestions;
  trip.aiSuggestionsOriginCity = originCity;
  trip.aiSuggestionsGeneratedAt = new Date();
  await trip.save();

  res.status(200).json({ ...suggestions, cached: false, generatedAt: trip.aiSuggestionsGeneratedAt });
});