const express = require('express');
const router = express.Router();

const receiptController = require('../controllers/receiptController');
const { protect } = require('../middleware/authMiddleware');
const { uploadReceipt, requireFile } = require('../middleware/uploadMiddleware');

router.use(protect); // every route below requires a logged-in user

// POST /api/receipts/scan  (multipart/form-data, field name: "receipt")
router.post('/scan', uploadReceipt, requireFile('a receipt image'), receiptController.scanReceipt);

// GET /api/receipts
router.get('/', receiptController.getReceipts);

// GET /api/receipts/:id
router.get('/:id', receiptController.getReceiptById);

// DELETE /api/receipts/:id
router.delete('/:id', receiptController.deleteReceipt);

module.exports = router;
