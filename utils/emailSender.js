/**
 * utils/emailSender.js
 * Thin wrapper around the nodemailer transporter configured in
 * config/mailConfig.js. Used by authController (welcome/reset emails)
 * and reminderController (payment nudges).
 */
const transporter = require('../config/mailConfig');

/**
 * @param {Object} opts
 * @param {string} opts.to
 * @param {string} opts.subject
 * @param {string} [opts.html]
 * @param {string} [opts.text] defaults to a stripped-tag version of html
 */
async function sendMail({ to, subject, html, text }) {
  if (!to || !subject) {
    throw new Error('sendMail requires at least "to" and "subject".');
  }

  const info = await transporter.sendMail({
    from: process.env.MAIL_FROM || '"AI-Splitwise" <no-reply@aisplitwise.app>',
    to,
    subject,
    html,
    text: text || (html ? html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim() : undefined),
  });

  return { messageId: info.messageId };
}

module.exports = { sendMail };
