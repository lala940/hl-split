const Receipt = require('../models/Receipt');
const { catchAsync, AppError } = require('../utils/helpers');
const { scanReceipt } = require('../utils/aiReceiptScanner');

// POST /api/receipts/scan  (multipart/form-data, field name: "receipt")
exports.scanReceipt = catchAsync(async (req, res, next) => {
  if (!req.file) return next(new AppError('No receipt image was uploaded.', 400));

  const parsed = await scanReceipt(req.file.buffer || req.file.path, req.file.mimetype);
  if (!parsed || !Array.isArray(parsed.items) || !parsed.items.length) {
    return next(new AppError('Could not read any line items from this receipt. Try a clearer photo.', 422));
  }

  const receipt = await Receipt.create({
    user: req.user.id,
    imageUrl: `/uploads/receipts/${req.file.filename}`,
    merchant: parsed.merchant,
    date: parsed.date || Date.now(),
    items: parsed.items,
    total: parsed.total,
    category: parsed.category,
  });

  res.status(200).json({
    id: receipt._id,
    merchant: receipt.merchant,
    date: receipt.date,
    items: receipt.items,
    total: receipt.total,
    category: receipt.category,
  });
});

// GET /api/receipts
exports.getReceipts = catchAsync(async (req, res) => {
  const receipts = await Receipt.find({ user: req.user.id }).sort({ createdAt: -1 }).limit(50);
  res.status(200).json(receipts);
});

// GET /api/receipts/:id
exports.getReceiptById = catchAsync(async (req, res, next) => {
  const receipt = await Receipt.findOne({ _id: req.params.id, user: req.user.id });
  if (!receipt) return next(new AppError('Receipt not found.', 404));
  res.status(200).json(receipt);
});

// DELETE /api/receipts/:id
exports.deleteReceipt = catchAsync(async (req, res, next) => {
  const receipt = await Receipt.findOneAndDelete({ _id: req.params.id, user: req.user.id });
  if (!receipt) return next(new AppError('Receipt not found.', 404));
  res.status(200).json({ message: 'Receipt deleted.' });
});