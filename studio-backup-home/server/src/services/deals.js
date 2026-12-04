// Offers, payments and invoices for a booking.
const crypto = require('crypto');
const { db, Booking, Offer, Payment, SessionType, User } = require('../models');
const { HttpError } = require('../middleware/errors');
const { lockedTransaction, needsQuote, holdUntil, priceAddOns } = require('./bookings');
const { notifyUser, notifyAdmins } = require('./notify');
const { getSettings } = require('./settings');
const { sendMail } = require('./mail');
const env = require('../config/env');
const paystack = require('./paystack');

const MAX_OFFERS = 12;
const OPEN_DEAL = ['negotiating', 'awaiting_payment'];
const naira = (n, c = 'NGN') => `${c === 'NGN' ? '₦' : `${c} `}${Number(n).toLocaleString('en-US')}`;
const link = (b) => `/booking/${b.reference}`;

const depositDue = (b) => Math.ceil((b.price * b.depositPercent) / 100);
const balanceDue = (b) => Math.max(0, b.price - b.amountPaid);

// What the booking page needs: the booking plus its offers and payments and what can happen next.
async function detail(booking) {
  const [offers, payments, type] = await Promise.all([
    Offer.findAll({ where: { BookingId: booking.id }, order: [['id', 'ASC']] }),
    Payment.findAll({ where: { BookingId: booking.id }, order: [['id', 'ASC']] }),
    booking.SessionTypeId ? SessionType.findByPk(booking.SessionTypeId) : null,
  ]);
  const { adminNotes, ...rest } = booking.toJSON();
  const quote = type ? needsQuote(type, { hasQuoted: booking.addOns.some((a) => a.quoted) }) : false;
  return {
    ...rest, offers, payments: payments.map((p) => p.toJSON()), canTakeListPrice: !quote,
    depositDue: depositDue(booking), balanceDue: balanceDue(booking),
    depositOutstanding: Math.max(0, depositDue(booking) - booking.amountPaid),
    online: paystack.enabled() && booking.currency === 'NGN',
  };
}

async function setAgreed(booking, offer, transaction) {
  await offer.update({ status: 'accepted' }, { transaction });
  await booking.update({ price: offer.amount, status: 'awaiting_payment', holdExpiresAt: holdUntil() }, { transaction });
}

const assertNegotiable = (booking) => {
  if (!OPEN_DEAL.includes(booking.status) || booking.amountPaid > 0) throw new HttpError(400, 'The price on this booking can no longer be changed.');
};

async function customerOffer(booking, { amount, message }) {
  return lockedTransaction(async (transaction) => {
    await booking.reload({ transaction });
    assertNegotiable(booking);
    if ((await Offer.count({ where: { BookingId: booking.id }, transaction })) >= MAX_OFFERS) throw new HttpError(400, 'This negotiation has reached its limit. Please use the chat to finish it.');
    await Offer.update({ status: 'countered' }, { where: { BookingId: booking.id, status: 'open', from: 'studio' }, transaction });
    await Offer.update({ status: 'withdrawn' }, { where: { BookingId: booking.id, status: 'open', from: 'customer' }, transaction });
    await Offer.create({ BookingId: booking.id, from: 'customer', amount, message }, { transaction });
    await booking.update({ status: 'negotiating', holdExpiresAt: holdUntil() }, { transaction });
    return booking;
  }).then(async (b) => {
    const user = await User.findByPk(b.UserId);
    await notifyAdmins({ type: 'offer', title: `${user.name} offered ${naira(amount, b.currency)}`, body: `${b.sessionName} (${b.reference})`, link: '/admin/bookings' });
    return b;
  });
}

async function customerAccept(booking, { offerId, listed }) {
  const result = await lockedTransaction(async (transaction) => {
    await booking.reload({ transaction });
    assertNegotiable(booking);
    if (listed) {
      const type = booking.SessionTypeId ? await SessionType.findByPk(booking.SessionTypeId, { transaction }) : null;
      if (type && needsQuote(type, { hasQuoted: booking.addOns.some((a) => a.quoted) })) throw new HttpError(400, 'This booking has no fixed price. Agree one with the studio.');
      await Offer.update({ status: 'withdrawn' }, { where: { BookingId: booking.id, status: 'open' }, transaction });
      await booking.update({ price: booking.listPrice, status: 'awaiting_payment', holdExpiresAt: holdUntil() }, { transaction });
    } else {
      const offer = await Offer.findOne({ where: { id: offerId, BookingId: booking.id, from: 'studio', status: 'open' }, transaction });
      if (!offer) throw new HttpError(404, 'That offer is no longer open.');
      await setAgreed(booking, offer, transaction);
    }
    return booking;
  });
  const user = await User.findByPk(result.UserId);
  await notifyAdmins({ type: 'offer', title: `${user.name} agreed the price`, body: `${result.sessionName}: ${naira(result.price, result.currency)}`, link: '/admin/bookings' });
  return result;
}

async function studioRespond(booking, { action, offerId, amount, message }) {
  const result = await lockedTransaction(async (transaction) => {
    await booking.reload({ transaction });
    assertNegotiable(booking);
    if (action === 'counter') {
      if (!amount) throw new HttpError(400, 'amount: Enter the price you want to propose');
      if ((await Offer.count({ where: { BookingId: booking.id }, transaction })) >= MAX_OFFERS) throw new HttpError(400, 'This negotiation has reached its limit.');
      await Offer.update({ status: 'countered' }, { where: { BookingId: booking.id, status: 'open' }, transaction });
      await Offer.create({ BookingId: booking.id, from: 'studio', amount, message }, { transaction });
      await booking.update({ status: 'negotiating', holdExpiresAt: holdUntil() }, { transaction });
      return booking;
    }
    const where = { BookingId: booking.id, from: 'customer', status: 'open', ...(offerId && { id: offerId }) };
    const offer = await Offer.findOne({ where, order: [['id', 'DESC']], transaction });
    if (!offer) throw new HttpError(404, 'There is no open offer from the customer.');
    if (action === 'accept') await setAgreed(booking, offer, transaction);
    else { await offer.update({ status: 'declined', message: offer.message }, { transaction }); await booking.update({ holdExpiresAt: holdUntil() }, { transaction }); }
    return booking;
  });
  const titles = { counter: `The studio proposed ${naira(amount || 0, result.currency)}`, accept: 'The studio accepted your offer', decline: 'The studio could not accept your offer' };
  const body = action === 'accept' ? `Pay the deposit to secure your date. ${result.sessionName} (${result.reference})` : `${result.sessionName} (${result.reference})`;
  await notifyUser(result.UserId, { type: 'offer', title: titles[action], body, link: link(result) });
  return result;
}

// Adds up successful payments, then confirms the booking once the deposit is in.
async function refreshPaid(bookingId, transaction) {
  const booking = await Booking.findByPk(bookingId, { transaction });
  const paid = await Payment.findAll({ where: { BookingId: bookingId, status: 'successful' }, transaction });
  const amountPaid = paid.reduce((sum, p) => sum + p.amount, 0);
  const paymentStatus = amountPaid >= booking.price && booking.price > 0 ? 'paid' : amountPaid > 0 ? 'partial' : 'unpaid';
  const changes = { amountPaid, paymentStatus };
  let confirmed = false;
  if (booking.status === 'awaiting_payment' && amountPaid >= depositDue(booking) && amountPaid > 0) { changes.status = 'confirmed'; changes.holdExpiresAt = null; confirmed = true; }
  await booking.update(changes, { transaction });
  return { booking, confirmed };
}

async function afterPayment(payment, { booking, confirmed }) {
  const user = await User.findByPk(booking.UserId);
  const what = `${naira(payment.amount, booking.currency)} for ${booking.sessionName} (${booking.reference})`;
  await notifyUser(booking.UserId, { type: 'payment', title: confirmed ? 'Payment received. Your booking is confirmed' : 'Payment received', body: what, link: link(booking) });
  await notifyAdmins({ type: 'payment', title: `${user.name} paid ${naira(payment.amount, booking.currency)}`, body: confirmed ? `${booking.reference} is now confirmed` : booking.reference, link: '/admin/bookings' });
  const base = env.clientUrls[0];
  await sendMail({
    to: user.email, subject: `${confirmed ? 'Booking confirmed' : 'Payment received'}: ${booking.reference}`,
    text: `Hello ${user.name},\n\nWe received ${what}.\nPaid so far: ${naira(booking.amountPaid, booking.currency)} of ${naira(booking.price, booking.currency)}.\nYour invoice: ${base}/invoice/${booking.reference}\nBooking page: ${base}/booking/${booking.reference}`,
  });
}

// Safe to call more than once for the same payment (webhook and browser both report it).
async function settlePayment(paymentId) {
  const outcome = await lockedTransaction(async (transaction) => {
    const payment = await Payment.findByPk(paymentId, { transaction });
    if (!payment || payment.status === 'successful') return null;
    await payment.update({ status: 'successful', paidAt: new Date() }, { transaction });
    return { payment, ...(await refreshPaid(payment.BookingId, transaction)) };
  });
  if (outcome) await afterPayment(outcome.payment, outcome);
  return Boolean(outcome);
}

function amountFor(booking, kind) {
  if (!['awaiting_payment', 'confirmed', 'pending', 'completed'].includes(booking.status)) throw new HttpError(400, 'This booking is not ready for payment.');
  const amount = kind === 'deposit' ? Math.max(0, depositDue(booking) - booking.amountPaid) : balanceDue(booking);
  if (amount < 1) throw new HttpError(400, kind === 'deposit' ? 'The deposit is already paid.' : 'Nothing is left to pay.');
  return amount;
}

const newReference = () => `PAY-${crypto.randomBytes(5).toString('hex').toUpperCase()}`;

async function startOnlinePayment(booking, user, kind) {
  if (!paystack.enabled() || booking.currency !== 'NGN') throw new HttpError(400, 'Online payment is not available. Pay by bank transfer instead.');
  const amount = amountFor(booking, kind);
  const payment = await Payment.create({ BookingId: booking.id, amount, method: 'paystack', status: 'pending', reference: newReference(), note: kind });
  try {
    const data = await paystack.initialize({
      email: user.email, amount, reference: payment.reference, callbackUrl: `${env.clientUrls[0]}/booking/${booking.reference}`,
      metadata: { booking: booking.reference, kind },
    });
    await booking.update({ holdExpiresAt: OPEN_DEAL.includes(booking.status) ? holdUntil() : booking.holdExpiresAt });
    return { authorizationUrl: data.authorization_url, reference: payment.reference };
  } catch (err) {
    await payment.update({ status: 'failed' });
    throw err;
  }
}

// Checks a Paystack payment with Paystack itself. Never trusts the browser or the webhook body for the amount.
async function verifyOnline(reference) {
  const payment = await Payment.findOne({ where: { reference, method: 'paystack' } });
  if (!payment) throw new HttpError(404, 'Payment not found.');
  if (payment.status === 'successful') return payment;
  const data = await paystack.verify(reference);
  if (data.status === 'success' && data.amount === payment.amount * 100 && data.currency === 'NGN') await settlePayment(payment.id);
  else if (['failed', 'reversed'].includes(data.status)) await payment.update({ status: 'failed' });
  return payment.reload();
}

async function declareTransfer(booking, user, { kind, reference, senderName }) {
  const amount = amountFor(booking, kind);
  const payment = await Payment.create({
    BookingId: booking.id, amount, method: 'transfer', status: 'awaiting', reference: `TRF-${crypto.randomBytes(5).toString('hex').toUpperCase()}`,
    note: `${senderName ? `${senderName}: ` : ''}${reference}`.slice(0, 200),
  });
  await booking.update({ holdExpiresAt: OPEN_DEAL.includes(booking.status) ? holdUntil() : booking.holdExpiresAt });
  await notifyAdmins({ type: 'payment', title: `${user.name} says they sent ${naira(amount, booking.currency)}`, body: `Confirm it in Bookings. ${booking.reference}`, link: '/admin/bookings' });
  return payment;
}

async function recordPayment(booking, { amount, method, note }) {
  if (amount > balanceDue(booking)) throw new HttpError(400, `amount: The balance is only ${naira(balanceDue(booking), booking.currency)}.`);
  const payment = await Payment.create({ BookingId: booking.id, amount, method, status: 'pending', reference: newReference(), note });
  await settlePayment(payment.id);
  return payment.reload();
}

async function reviewPayment(payment, status) {
  if (payment.status === 'successful') throw new HttpError(400, 'This payment is already confirmed.');
  if (status === 'successful') {
    const booking = await Booking.findByPk(payment.BookingId);
    if (payment.amount > balanceDue(booking)) throw new HttpError(400, 'This payment is more than the balance. Reject it or change the price first.');
    await settlePayment(payment.id);
  } else {
    await payment.update({ status: 'failed' });
    const booking = await Booking.findByPk(payment.BookingId);
    await notifyUser(booking.UserId, { type: 'payment', title: 'We could not confirm your transfer', body: `${booking.reference}: check the details and try again, or message us.`, link: link(booking) });
  }
  return payment.reload();
}

async function invoiceFor(booking) {
  const [user, payments, settings] = await Promise.all([
    User.findByPk(booking.UserId, { attributes: ['name', 'email', 'phone'] }),
    Payment.findAll({ where: { BookingId: booking.id, status: 'successful' }, order: [['paidAt', 'ASC']] }),
    getSettings(),
  ]);
  const type = booking.SessionTypeId ? await SessionType.findByPk(booking.SessionTypeId) : null;
  const extras = booking.addOns;
  const extrasTotal = extras.reduce((s, a) => s + a.price * a.qty, 0);
  const packageListed = booking.listPrice - extrasTotal;
  const lines = [{ description: booking.sessionName, detail: type && type.priceType !== 'fixed' ? 'Price agreed with the studio' : '', qty: 1, amount: packageListed },
    ...extras.map((a) => ({ description: a.name, detail: a.quoted ? `Quoted separately: ${a.priceNote}` : '', qty: a.qty, amount: a.price * a.qty }))];
  const adjustment = booking.price - booking.listPrice;
  if (adjustment !== 0) lines.push({ description: adjustment < 0 ? 'Agreed discount' : 'Agreed price adjustment', detail: 'From your negotiation with the studio', qty: 1, amount: adjustment });
  const status = booking.price > 0 && booking.amountPaid >= booking.price ? 'Paid' : booking.amountPaid > 0 ? 'Part paid' : 'Unpaid';
  return {
    number: `INV-${booking.reference.slice(3)}`, bookingReference: booking.reference, issuedAt: booking.createdAt, status, currency: booking.currency,
    billTo: user.toJSON(),
    from: { studioName: settings.studioName, photographerName: settings.photographerName, address: settings.address, email: settings.email, phone: settings.phone,
      bankName: settings.bankName, bankAccountName: settings.bankAccountName, bankAccountNumber: settings.bankAccountNumber, note: settings.invoiceNote },
    session: { name: booking.sessionName, startsAt: booking.startsAt, durationMinutes: booking.durationMinutes, location: booking.location },
    lines, total: booking.price, deposit: depositDue(booking), paid: booking.amountPaid, balance: balanceDue(booking),
    payments: payments.map((p) => ({ date: p.paidAt, method: p.method, reference: p.reference, amount: p.amount })),
    bookingStatus: booking.status,
  };
}

module.exports = {
  detail, customerOffer, customerAccept, studioRespond, startOnlinePayment, verifyOnline, declareTransfer, recordPayment, reviewPayment,
  settlePayment, invoiceFor, depositDue, balanceDue, OPEN_DEAL, naira,
};
