/**
 * utils/otpGenerator.js
 * Random codes for password-reset flows (used by authController).
 */
const crypto = require('crypto');

/** Numeric OTP, e.g. "482913" — sent by email alongside the reset link. */
function generateOTP(length = 6) {
  const digits = '0123456789';
  let otp = '';
  for (let i = 0; i < length; i++) {
    otp += digits[crypto.randomInt(0, digits.length)];
  }
  return otp;
}

/** URL-safe random token for the reset-password link itself. */
function generateToken(bytes = 32) {
  return crypto.randomBytes(bytes).toString('hex');
}

module.exports = { generateOTP, generateToken };
