/**
 * config/multer.js
 * Disk-storage multer instance shared by middleware/uploadMiddleware.js.
 * Routes files into uploads/receipts or uploads/avatars based on the
 * form field name, validates mime type, and caps size at 10MB.
 * Requires the "multer" package: npm install multer
 */
const multer = require('multer');
const path = require('path');
const fs = require('fs');

const UPLOAD_ROOT = path.join(__dirname, '..', 'uploads');

const DESTINATIONS = {
  receipt: path.join(UPLOAD_ROOT, 'receipts'),
  receipts: path.join(UPLOAD_ROOT, 'receipts'), // batch-scan field, see uploadMiddleware.uploadMultipleReceipts
  avatar: path.join(UPLOAD_ROOT, 'avatars'),
  tripPhotos: path.join(UPLOAD_ROOT, 'trips'), // trip-planner gallery, see uploadMiddleware.uploadTripPhotos
};

Object.values(DESTINATIONS).forEach((dir) => {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
});

const ALLOWED_MIME_TYPES = {
  receipt: ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'],
  receipts: ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'],
  avatar: ['image/jpeg', 'image/png', 'image/webp'],
  tripPhotos: ['image/jpeg', 'image/png', 'image/webp'],
};

const storage = multer.diskStorage({
  destination(req, file, cb) {
    cb(null, DESTINATIONS[file.fieldname] || UPLOAD_ROOT);
  },
  filename(req, file, cb) {
    const unique = `${Date.now()}-${Math.round(Math.random() * 1e9)}`;
    cb(null, `${file.fieldname}-${unique}${path.extname(file.originalname)}`);
  },
});

function fileFilter(req, file, cb) {
  const allowed = ALLOWED_MIME_TYPES[file.fieldname];
  if (!allowed) return cb(new Error(`Unexpected upload field "${file.fieldname}".`));
  if (!allowed.includes(file.mimetype)) {
    return cb(new Error(`Unsupported file type: ${file.mimetype}. Allowed: ${allowed.join(', ')}`));
  }
  cb(null, true);
}

const upload = multer({
  storage,
  fileFilter,
  limits: { fileSize: 10 * 1024 * 1024 }, // 10MB
});

module.exports = upload;
