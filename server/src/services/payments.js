// Deposits, balances and receipts. Amounts are always worked out here from the booking, never taken from the browser.
// Two ways to pay: online through Paystack (when PAYSTACK_SECRET_KEY is set) or by bank transfer, which the studio confirms.
const crypto = require('crypto');
const env = require('../config/env');
const { Booking, Payment, User } = require('../models');
const { HttpError } = require('../middleware/errors');
const { getSettings } = require('./settings');
const { depositOf } = require('./pricing');
const { notifyAdmins, notifyUser } = require('./notify');
const { sendMail } = require('./mail');

const PAYSTACK = 'https://api.paystack.co';
const newReference = () => `PAY-${crypto.randomBytes(5).toString('hex').toUpperCase()}`;

function summary(booking, payments) {
  const total = booking.price;
  const paid = payments.filter((p) => p.status === 'paid').reduce((sum, p) => sum + p.amount, 0);
  const awaiting = payments.filter((p) => p.status === 'pending' && p.method === 'transfer').reduce((sum, p) => sum + p.amount, 0);
  const deposit = depositOf(total, booking.depositPercent);
  const status = total <= 0 ? 'none' : paid >= total ? 'paid' : paid >= deposit && deposit > 0 ? 'deposit_paid' : 'unpaid';
  return {
    total, paid, awaiting, deposit, depositPercent: booking.depositPercent,
    depositDue: Math.max(0, deposit - paid), balance: Math.max(0, total - paid), credit: Math.max(0, paid - total), status,
  };
}

const paymentsOf = (bookingId) => Payment.findAll({ where: { BookingId: bookingId }, order: [['id', 'ASC']] });

async function methods() {
  const s = await getSettings();
  return {
    paystack: Boolean(env.paystackSecret),
    transfer: s.bankName && s.accountName && s.accountNumber ? { bankName: s.bankName, accountName: s.accountName, accountNumber: s.accountNumber } : null,
  };
}

const naira = (n, c = 'NGN') => `${c} ${n.toLocaleString('en-NG')}`;

// Called whenever money has been confirmed. A deposit secures the date, so a pending booking becomes confirmed.
async function afterPaid(payment) {
  const booking = await Booking.findByPk(payment.BookingId);
  const sum = summary(booking, await paymentsOf(booking.id));
  let confirmed = false;
  if (booking.status === 'pending' && sum.deposit > 0 && sum.paid >= sum.deposit) {
    await booking.update({ status: 'confirmed' });
    confirmed = true;
  }
  const what = sum.balance === 0 ? 'paid in full' : sum.paid >= sum.deposit ? 'deposit received' : 'payment received';
  await notifyUser(booking.UserId, {
    type: 'payment', title: `Payment confirmed: ${naira(payment.amount, payment.currency)}`,
    body: `${booking.sessionName} (${booking.reference}), ${what}${confirmed ? '. Your date is secured.' : ''}`, link: `/invoice/${booking.id}`,
  });
  const user = await User.findByPk(booking.UserId);
  await notifyAdmins({ type: 'payment', title: `${naira(payment.amount, payment.currency)} from ${user.name}`, body: `${booking.reference}, ${payment.method}`, link: '/admin/payments' });
  await sendMail({
    to: user.email, subject: `Payment received: ${booking.reference}`,
    text: `Hello ${user.name},\n\nWe received ${naira(payment.amount, payment.currency)} (${payment.reference}) for ${booking.sessionName}.\n`
      + `Total: ${naira(sum.total, booking.currency)}\nPaid so far: ${naira(sum.paid, booking.currency)}\nBalance: ${naira(sum.balance, booking.currency)}\n`
      + `${confirmed ? '\nYour date is now secured.\n' : ''}\nSign in and open your invoice: /invoice/${booking.id}\n\nThank you.`,
  });
  return { booking: await booking.reload(), confirmed };
}

// Only moves a payment from pending to paid once, even if two requests (browser return and webhook) arrive together.
async function markPaid(payment) {
  const [changed] = await Payment.update({ status: 'paid', paidAt: new Date() }, { where: { id: payment.id, status: 'pending' } });
  if (changed) await afterPaid(await payment.reload());
  return payment.reload();
}

async function ownBooking(user, bookingId) {
  const booking = await Booking.findOne({ where: { id: bookingId, UserId: user.id } });
  if (!booking) throw new HttpError(404, 'Booking not found.');
  return booking;
}

async function startPayment(user, bookingId, { kind, method, payerNote }) {
  const booking = await ownBooking(user, bookingId);
  if (booking.status === 'cancelled') throw new HttpError(400, 'This booking was cancelled.');
  const existing = await paymentsOf(booking.id);
  const sum = summary(booking, existing);
  if (sum.total <= 0) throw new HttpError(400, 'This booking has no price yet. Agree the price first.');
  const amount = kind === 'deposit' ? sum.depositDue : sum.balance;
  if (amount <= 0) throw new HttpError(400, kind === 'deposit' ? 'The deposit is already paid.' : 'Nothing is left to pay for this booking.');
  const available = await methods();

  if (method === 'transfer') {
    if (!available.transfer) throw new HttpError(400, 'Bank transfer details have not been added yet. Please pay online or contact the studio.');
    if (payerNote.length < 3) throw new HttpError(400, 'payerNote: Enter the account name or reference you used for the transfer.');
    if (existing.some((p) => p.method === 'transfer' && p.status === 'pending')) throw new HttpError(409, 'You already reported a transfer. The studio will confirm it soon.');
    const payment = await Payment.create({
      reference: newReference(), amount, currency: booking.currency, kind, method, payerNote, BookingId: booking.id, UserId: user.id,
    });
    await notifyAdmins({ type: 'payment', title: `${user.name} says they sent ${naira(amount, booking.currency)}`, body: `${booking.reference}: confirm when it arrives`, link: '/admin/payments' });
    return { payment, bank: available.transfer };
  }

  if (!available.paystack) throw new HttpError(400, 'Online payment is not set up yet. Please pay by bank transfer.');
  if (booking.currency !== 'NGN') throw new HttpError(400, 'Online payment is only available for naira bookings.');
  for (const old of existing.filter((p) => p.method === 'paystack' && p.status === 'pending')) await old.update({ status: 'failed' });
  const payment = await Payment.create({ reference: newReference(), amount, currency: booking.currency, kind, method, BookingId: booking.id, UserId: user.id });
  let data;
  try {
    const res = await fetch(`${PAYSTACK}/transaction/initialize`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.paystackSecret}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: user.email, amount: amount * 100, currency: booking.currency, reference: payment.reference,
        callback_url: `${env.clientUrls[0]}/payment/complete`, metadata: { booking: booking.reference, kind },
      }),
    });
    data = await res.json();
    if (!res.ok || !data.status) throw new Error(data.message || 'Paystack refused the request');
  } catch (err) {
    await payment.update({ status: 'failed' });
    console.error('Paystack initialize failed:', err.message);
    throw new HttpError(502, 'The payment page could not be opened. Try again, or pay by bank transfer.');
  }
  return { payment, authorizationUrl: data.data.authorization_url };
}

// Asks Paystack what happened to a payment. Used when the customer comes back and by the webhook.
async function verifyPayment(reference, user) {
  const payment = await Payment.findOne({ where: { reference } });
  if (!payment || (user && user.role !== 'admin' && payment.UserId !== user.id)) throw new HttpError(404, 'Payment not found.');
  if (payment.method !== 'paystack' || payment.status !== 'pending') return payment;
  if (!env.paystackSecret) throw new HttpError(400, 'Online payment is not set up.');
  let data;
  try {
    const res = await fetch(`${PAYSTACK}/transaction/verify/${encodeURIComponent(reference)}`, { headers: { Authorization: `Bearer ${env.paystackSecret}` } });
    data = (await res.json()).data;
  } catch (err) {
    console.error('Paystack verify failed:', err.message);
    throw new HttpError(502, 'We could not check the payment yet. Wait a moment and try again.');
  }
  if (!data) return payment;
  if (data.status === 'success') {
    // The amount and currency must match exactly what this payment asked for.
    if (data.amount !== payment.amount * 100 || data.currency !== payment.currency) {
      await payment.update({ status: 'failed', note: 'Amount did not match' });
      return payment;
    }
    return markPaid(payment);
  }
  if (['failed', 'abandoned', 'reversed'].includes(data.status)) await payment.update({ status: 'failed' });
  return payment.reload();
}

async function handleWebhook(rawBody, signature) {
  if (!env.paystackSecret || !rawBody || !signature) throw new HttpError(400, 'Not accepted.');
  const expected = crypto.createHmac('sha512', env.paystackSecret).update(rawBody).digest('hex');
  const a = Buffer.from(expected);
  const b = Buffer.from(String(signature));
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) throw new HttpError(400, 'Not accepted.');
  const event = JSON.parse(rawBody.toString('utf8'));
  if (event.event === 'charge.success' && event.data?.reference) await verifyPayment(event.data.reference, null);
}

async function confirmTransfer(paymentId) {
  const payment = await Payment.findByPk(paymentId);
  if (!payment) throw new HttpError(404, 'Payment not found.');
  if (payment.status !== 'pending') throw new HttpError(409, 'This payment has already been dealt with.');
  return markPaid(payment);
}

async function rejectTransfer(paymentId, note) {
  const payment = await Payment.findByPk(paymentId);
  if (!payment) throw new HttpError(404, 'Payment not found.');
  if (payment.status !== 'pending') throw new HttpError(409, 'This payment has already been dealt with.');
  await payment.update({ status: 'rejected', note });
  const booking = await Booking.findByPk(payment.BookingId);
  await notifyUser(booking.UserId, { type: 'payment', title: 'We could not find your transfer', body: note || `${booking.reference}: contact the studio`, link: `/invoice/${booking.id}` });
  return payment;
}

// The owner records money received outside the site, such as cash or a transfer seen in the bank app.
async function recordPayment(bookingId, { amount, method, kind, note }) {
  const booking = await Booking.findByPk(bookingId);
  if (!booking) throw new HttpError(404, 'Booking not found.');
  const payment = await Payment.create({
    reference: newReference(), amount, currency: booking.currency, kind, method, note, status: 'pending', BookingId: booking.id, UserId: booking.UserId,
  });
  return markPaid(payment);
}

module.exports = { summary, paymentsOf, methods, startPayment, verifyPayment, handleWebhook, confirmTransfer, rejectTransfer, recordPayment };
