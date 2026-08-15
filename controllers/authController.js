const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');

const User = require('../models/User');
const { catchAsync, AppError } = require('../utils/helpers');
const { sendMail } = require('../utils/emailSender');
const { generateOTP } = require('../utils/otpGenerator');

const JWT_SECRET = process.env.JWT_SECRET;
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '7d';

if (!JWT_SECRET) {
  // Fails loudly at boot instead of silently signing tokens with a
  // guessable default — a leaked/predictable secret lets an attacker
  // forge auth tokens for any user.
  throw new Error('JWT_SECRET is not set. Add it to your .env before starting the server.');
}

function signToken(userId) {
  return jwt.sign({ id: userId }, JWT_SECRET, { expiresIn: JWT_EXPIRES_IN });
}

function toPublicUser(user) {
  return {
    id: user._id,
    name: user.name,
    email: user.email,
    phone: user.phone,
    upiId: user.upiId,
    avatarUrl: user.avatarUrl,
    settings: user.settings,
  };
}

// POST /api/auth/register
exports.register = catchAsync(async (req, res, next) => {
  const { name, email, phone, password } = req.body;

  if (!name || !email || !password) {
    return next(new AppError('Name, email and password are required.', 400));
  }
  if (password.length < 8) {
    return next(new AppError('Password must be at least 8 characters.', 400));
  }

  const existing = await User.findOne({ email: email.toLowerCase() });
  if (existing) {
    return next(new AppError('An account with this email already exists.', 409));
  }

  const hashed = await bcrypt.hash(password, 12);
  const user = await User.create({
    name,
    email: email.toLowerCase(),
    phone,
    password: hashed,
  });

  sendMail({
    to: user.email,
    subject: 'Welcome to AI-Splitwise',
    html: `<p>Hi ${user.name}, your ledger is ready. Start a group and split your first bill.</p>`,
  }).catch((err) => console.error(`❌  Welcome email to ${user.email} failed to send:`, err.message));

  const token = signToken(user._id);
  res.status(201).json({ token, user: toPublicUser(user) });
});

// POST /api/auth/login
exports.login = catchAsync(async (req, res, next) => {
  const { email, password } = req.body;

  if (!email || !password) {
    return next(new AppError('Email and password are required.', 400));
  }

  const user = await User.findOne({ email: email.toLowerCase() }).select('+password');
  if (!user || !(await bcrypt.compare(password, user.password))) {
    return next(new AppError('Incorrect email or password.', 401));
  }

  if (user.settings && user.settings.twoFactorEnabled) {
    const otp = generateOTP();
    user.twoFactorCode = otp;
    user.twoFactorCodeExpires = Date.now() + 10 * 60 * 1000; // 10 minutes
    await user.save({ validateBeforeSave: false });

    sendMail({
      to: user.email,
      subject: 'Your HL Split login code',
      html: `<p>Your login verification code is <strong>${otp}</strong>. It expires in 10 minutes.</p>
             <p>If this wasn't you, you can safely ignore this email — your account is still protected by your password.</p>`,
    }).catch((err) => {
      // This one matters more than the others: if this email silently fails,
      // the user is told "check your email for a code" and has no way to
      // log in at all, with nothing in the UI hinting at why.
      console.error(`❌  2FA login code to ${user.email} failed to send:`, err.message);
    });

    return res.status(200).json({ requiresTwoFactor: true, userId: user._id });
  }

  const token = signToken(user._id);
  res.status(200).json({ token, user: toPublicUser(user) });
});

// POST /api/auth/verify-2fa
exports.verifyTwoFactor = catchAsync(async (req, res, next) => {
  const { userId, otp } = req.body;

  if (!userId || !otp) {
    return next(new AppError('A verification code is required.', 400));
  }

  const user = await User.findOne({
    _id: userId,
    twoFactorCode: otp,
    twoFactorCodeExpires: { $gt: Date.now() },
  });

  if (!user) {
    return next(new AppError('That code is incorrect or has expired.', 401));
  }

  user.twoFactorCode = undefined;
  user.twoFactorCodeExpires = undefined;
  await user.save({ validateBeforeSave: false });

  const token = signToken(user._id);
  res.status(200).json({ token, user: toPublicUser(user) });
});

// POST /api/auth/forgot-password
exports.forgotPassword = catchAsync(async (req, res) => {
  const { email } = req.body;
  const genericResponse = { message: 'If that email exists, a reset link is on its way.' };

  if (!email) return res.status(200).json(genericResponse);

  const user = await User.findOne({ email: email.toLowerCase() });
  if (!user) return res.status(200).json(genericResponse); // don't reveal account existence

  const otp = generateOTP();
  const resetToken = crypto.randomBytes(32).toString('hex');

  user.passwordResetOTP = otp;
  user.passwordResetToken = crypto.createHash('sha256').update(resetToken).digest('hex');
  user.passwordResetExpires = Date.now() + 15 * 60 * 1000; // 15 minutes
  await user.save({ validateBeforeSave: false });

  const resetUrl = `${process.env.APP_URL || 'http://localhost:3000'}/reset-password.html?token=${resetToken}`;

  sendMail({
    to: user.email,
    subject: 'Reset your AI-Splitwise password',
    html: `<p>Your reset code is <strong>${otp}</strong>, valid for 15 minutes.</p><p>Or click <a href="${resetUrl}">here</a> to reset your password.</p>`,
  }).catch((err) => {
    // Never leak delivery failures to the caller (that would reveal whether
    // the email exists), but DO log it — otherwise a broken SMTP config
    // fails 100% of resets with zero visibility, which is exactly what
    // was happening here.
    console.error(`❌  Password reset email to ${user.email} failed to send:`, err.message);
  });

  res.status(200).json(genericResponse);
});

// POST /api/auth/reset-password
exports.resetPassword = catchAsync(async (req, res, next) => {
  const { token, otp, password } = req.body;

  if (!password || password.length < 8) {
    return next(new AppError('Password must be at least 8 characters.', 400));
  }
  if (!token && !otp) {
    return next(new AppError('A reset token or OTP is required.', 400));
  }

  const query = { passwordResetExpires: { $gt: Date.now() } };
  if (token) {
    query.passwordResetToken = crypto.createHash('sha256').update(token).digest('hex');
  } else {
    query.passwordResetOTP = otp;
  }

  const user = await User.findOne(query);
  if (!user) {
    return next(new AppError('This reset link or code is invalid or has expired.', 400));
  }

  user.password = await bcrypt.hash(password, 12);
  user.passwordResetOTP = undefined;
  user.passwordResetToken = undefined;
  user.passwordResetExpires = undefined;
  await user.save();

  const jwtToken = signToken(user._id);
  res.status(200).json({ token: jwtToken, user: toPublicUser(user) });
});

// POST /api/auth/logout
exports.logout = catchAsync(async (req, res) => {
  // Stateless JWTs: logout is handled client-side by discarding the token.
  // Kept as an endpoint for symmetry and for future token-blacklisting.
  res.status(200).json({ message: 'Logged out.' });
});