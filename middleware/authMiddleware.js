/**
 * middleware/authMiddleware.js
 * JWT-based route protection. Apply `protect` to any router that needs
 * a logged-in user (it sets req.user = { id, name, email }).
 */
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const Group = require('../models/Group');
const { AppError } = require('./errorMiddleware');

const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET) {
  throw new Error('JWT_SECRET is not set. Add it to your .env before starting the server.');
}

/** Require a valid Bearer token. Rejects with 401 if missing/invalid. */
exports.protect = async (req, res, next) => {
  try {
    let token;
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      token = authHeader.split(' ')[1];
    }
    if (!token) {
      return next(new AppError('You are not logged in. Please log in to continue.', 401));
    }

    const decoded = jwt.verify(token, JWT_SECRET);

    const user = await User.findById(decoded.id);
    if (!user) {
      return next(new AppError('The user for this token no longer exists.', 401));
    }

    req.user = { id: user._id.toString(), name: user.name, email: user.email };
    next();
  } catch (err) {
    next(err); // JsonWebTokenError / TokenExpiredError are mapped by errorMiddleware
  }
};

/**
 * Attaches req.user if a valid token is present, but never blocks the
 * request — useful for pages that render differently when logged in
 * without requiring auth (e.g. index.html-style API endpoints).
 */
exports.optionalAuth = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) return next();

    const decoded = jwt.verify(authHeader.split(' ')[1], JWT_SECRET);
    const user = await User.findById(decoded.id);
    if (user) req.user = { id: user._id.toString(), name: user.name, email: user.email };
    next();
  } catch (err) {
    next(); // invalid/expired token on an optional route — just proceed unauthenticated
  }
};

/**
 * Route guard for :id-based group routes — confirms the logged-in user
 * is actually a member of the group before the controller runs.
 * Usage: router.get('/groups/:id', protect, restrictToGroupMember, groupController.getGroupById)
 */
exports.restrictToGroupMember = async (req, res, next) => {
  try {
    const groupId = req.params.id || req.params.groupId || req.body.groupId;
    if (!groupId) return next(new AppError('A group id is required.', 400));

    const group = await Group.findOne({ _id: groupId, 'members.user': req.user.id });
    if (!group) {
      return next(new AppError('Group not found, or you are not a member.', 404));
    }

    req.group = group;
    next();
  } catch (err) {
    next(err);
  }
};