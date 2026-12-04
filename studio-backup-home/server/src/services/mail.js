const nodemailer = require('nodemailer');
const env = require('../config/env');

const enabled = Boolean(env.smtp.url && env.smtp.from);
const transport = enabled ? nodemailer.createTransport(env.smtp.url) : null;

// Returns true only when the mail server accepted the message. Never throws:
// a mail outage must not undo a booking or a reply.
async function sendMail({ to, subject, text }) {
  if (!enabled) return false;
  try {
    await transport.sendMail({ from: env.smtp.from, to, subject, text });
    return true;
  } catch (err) {
    console.error('Email failed:', err.message);
    return false;
  }
}

module.exports = { sendMail, enabled };
