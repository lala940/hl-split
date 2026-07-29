/**
 * config/mailConfig.js
 * Nodemailer transporter shared by utils/emailSender.js. Works with any
 * SMTP provider (Gmail, SendGrid, Mailgun, etc.) via the env vars below.
 * Requires the "nodemailer" package: npm install nodemailer
 */
const nodemailer = require('nodemailer');

const transporter = nodemailer.createTransport({
  host: process.env.SMTP_HOST || 'smtp.gmail.com',
  port: Number(process.env.SMTP_PORT) || 587,
  secure: process.env.SMTP_SECURE === 'true', // true for port 465, false for 587/25
  auth: {
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASS,
  },
});

if (process.env.NODE_ENV !== 'production') {
  transporter.verify((err) => {
    if (err) {
      console.warn('⚠️  Email transporter not ready:', err.message);
    } else {
      console.log('📧  Email transporter ready.');
    }
  });
}

module.exports = transporter;
