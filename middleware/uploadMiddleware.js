/**
 * middleware/uploadMiddleware.js
 * Wraps the multer instance configured in config/multer.js (storage
 * destination, file size limit, allowed mime types) into ready-to-use
 * route middlewares, and converts multer's errors into AppError so they
 * flow through the normal error-handling pipeline instead of crashing
 * the request.
 */
const multer = require('multer');
const upload = require('../config/multer'); // pre-configured multer() instance
const { AppError } = require('./errorMiddleware');

function mapMulterError(err) {
  const messages = {
    LIMIT_FILE_SIZE: 'File is too large. Max size is 10MB.',
    LIMIT_UNEXPECTED_FILE: 'Unexpected file field — check the upload field name.',
    LIMIT_FILE_COUNT: 'Too many files in a single upload.',
  };
  return messages[err.code] || `Upload error: ${err.message}`;
}

/** Wrap a multer middleware so its errors become AppError instances. */
function wrap(multerMiddleware) {
  return (req, res, next) => {
    multerMiddleware(req, res, (err) => {
      if (err instanceof multer.MulterError) {
        return next(new AppError(mapMulterError(err), 400));
      }
      if (err) {
        // Thrown from a custom fileFilter in config/multer.js, e.g. wrong file type
        return next(new AppError(err.message || 'This file could not be uploaded.', 400));
      }
      next();
    });
  };
}

// POST /api/receipts/scan — single receipt image/PDF, field name "receipt"
exports.uploadReceipt = wrap(upload.single('receipt'));

// POST /api/users/me/avatar — single profile photo, field name "avatar"
exports.uploadAvatar = wrap(upload.single('avatar'));

// Optional: batch-scan multiple receipts at once, field name "receipts" (max 5)
exports.uploadMultipleReceipts = wrap(upload.array('receipts', 5));

// POST /api/trips/:id/photos — trip-planner gallery, field name "tripPhotos" (max 10 per request)
exports.uploadTripPhotos = wrap(upload.array('tripPhotos', 10));

/** Require that a file actually made it through (use after an upload* middleware). */
exports.requireFile = (fieldLabel) => (req, res, next) => {
  if (!req.file && !(req.files && req.files.length)) {
    return next(new AppError(`Please attach ${fieldLabel || 'a file'}.`, 400));
  }
  next();
};
