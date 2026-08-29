const express = require('express');
const router = express.Router();

const tripController = require('../controllers/tripController');
const { protect } = require('../middleware/authMiddleware');
const { uploadTripPhotos } = require('../middleware/uploadMiddleware');
const { aiLimiter } = require('../middleware/rateLimiter');

router.use(protect); // every route below requires a logged-in user

// POST /api/trips
router.post('/', tripController.createTrip);

// GET /api/trips?status=upcoming&groupId=...
router.get('/', tripController.getTrips);

// GET /api/trips/:id
router.get('/:id', tripController.getTripById);

// PUT /api/trips/:id
router.put('/:id', tripController.updateTrip);

// DELETE /api/trips/:id
router.delete('/:id', tripController.deleteTrip);

// Hotels
router.post('/:id/hotels', tripController.addHotel);
router.put('/:id/hotels/:hotelId', tripController.updateHotel);
router.delete('/:id/hotels/:hotelId', tripController.deleteHotel);

// Transport (train / bus / flight / cab)
router.post('/:id/transport', tripController.addTransport);
router.put('/:id/transport/:transportId', tripController.updateTransport);
router.delete('/:id/transport/:transportId', tripController.deleteTransport);

// Photos
router.post('/:id/photos', uploadTripPhotos, tripController.uploadPhotos);
router.delete('/:id/photos/:photoId', tripController.deletePhoto);
router.put('/:id/cover-photo', tripController.setCoverPhoto);

// AI suggestions — Gemini-backed, tighter rate limit like /insights and /advisor
router.get('/:id/ai-suggestions', aiLimiter, tripController.getAISuggestions);

module.exports = router;