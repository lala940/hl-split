const express = require('express');
const router = express.Router();

const groupController = require('../controllers/groupController');
const { protect, restrictToGroupMember } = require('../middleware/authMiddleware');
const { validate, rules } = require('../middleware/validateMiddleware');

router.use(protect); // every route below requires a logged-in user

// POST /api/groups/settle-expense — settle a single balance between two people
// (registered before "/:id" routes so this literal path always wins)
router.post('/settle-expense', groupController.settleExpenseBetweenUsers);

// POST /api/groups/join — join a group by scanning its QR code / invite link
router.post('/join', groupController.joinGroupByInvite);

// GET /api/groups/invite/:code — public-ish preview of a group before joining
router.get('/invite/:code', groupController.previewInvite);

// POST /api/groups
router.post('/', validate(rules.createGroup), groupController.createGroup);

// GET /api/groups
router.get('/', groupController.getGroups);

// GET /api/groups/:id
router.get('/:id', restrictToGroupMember, groupController.getGroupById);

// GET /api/groups/:id/invite — get (or create) this group's QR/invite link
router.get('/:id/invite', restrictToGroupMember, groupController.getInviteLink);

// GET /api/groups/:id/analyze — AI spending/fairness/settlement analysis
router.get('/:id/analyze', restrictToGroupMember, groupController.analyzeGroup);

// POST /api/groups/:id/invite/regenerate — issue a new invite code, invalidating the old QR
router.post('/:id/invite/regenerate', restrictToGroupMember, groupController.regenerateInviteLink);

// PUT /api/groups/:id
router.put('/:id', restrictToGroupMember, groupController.updateGroup);

// DELETE /api/groups/:id
router.delete('/:id', groupController.deleteGroup);

// POST /api/groups/:id/members
router.post('/:id/members', restrictToGroupMember, groupController.addMember);

// POST /api/groups/:id/settle — marks every balance in the group as settled
router.post('/:id/settle', restrictToGroupMember, groupController.settleGroup);

module.exports = router;