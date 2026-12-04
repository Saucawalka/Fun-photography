const crypto = require('crypto');
const env = require('../config/env');
const { HttpError } = require('../middleware/errors');

const enabled = () => Boolean(env.paystackSecret);

async function call(path, options = {}) {
  let res;
  try {
    res = await fetch(`https://api.paystack.co${path}`, { ...options, headers: { Authorization: `Bearer ${env.paystackSecret}`, 'Content-Type': 'application/json' } });
  } catch {
    throw new HttpError(502, 'Could not reach the payment provider. Try again, or pay by bank transfer.');
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok || !body.status) throw new HttpError(502, body.message || 'The payment provider refused the request.');
  return body.data;
}

// Amounts are whole naira here; Paystack wants kobo.
const initialize = ({ email, amount, reference, callbackUrl, metadata }) => call('/transaction/initialize', {
  method: 'POST', body: JSON.stringify({ email, amount: amount * 100, reference, callback_url: callbackUrl, currency: 'NGN', metadata }),
});
const verify = (reference) => call(`/transaction/verify/${encodeURIComponent(reference)}`);
const validSignature = (raw, signature) => {
  if (!raw || !signature || !enabled()) return false;
  const expected = crypto.createHmac('sha512', env.paystackSecret).update(raw).digest('hex');
  return expected.length === signature.length && crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(signature));
};

module.exports = { enabled, initialize, verify, validSignature };
