const express = require('express');
const router = express.Router();

const advisorController = require('../controllers/advisorController');
const { protect } = require('../middleware/authMiddleware');

router.use(protect);

router.post('/chat', advisorController.chat);

module.exports = router;