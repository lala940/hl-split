const express = require('express');
const router = express.Router();

const whatsappController = require('../controllers/whatsappController');

// GET /api/whatsapp/webhook — Meta's one-time verification handshake
router.get('/webhook', whatsappController.verifyWebhook);

// POST /api/whatsapp/webhook — incoming WhatsApp messages
// No auth middleware here — Meta calls this directly, not a logged-in
// browser session. Instead it's protected by (a) the verify-token
// handshake above, and (b) the X-Hub-Signature-256 check in the controller.
router.post('/webhook', whatsappController.receiveMessage);

module.exports = router;