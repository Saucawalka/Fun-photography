// An invoice is not stored: it is worked out from the booking and its payments, so it is always up to date.
const { User } = require('../models');
const { getSettings } = require('./settings');
const { parseItems } = require('./pricing');
const { summary, paymentsOf, methods } = require('./payments');

async function buildInvoice(booking) {
  const [settings, payments, customer, pay] = await Promise.all([
    getSettings(), paymentsOf(booking.id), User.findByPk(booking.UserId, { attributes: ['name', 'email', 'phone'] }), methods(),
  ]);
  const lines = parseItems(booking.lineItems).map((i) => ({ label: i.label, qty: i.qty || 1, amount: i.amount, estimate: Boolean(i.estimate), unit: i.unit || '' }));
  const listed = lines.reduce((sum, l) => sum + l.amount, 0);
  if (!lines.length) lines.push({ label: booking.sessionName, qty: 1, amount: booking.price, estimate: false, unit: '' });
  else if (listed !== booking.price) {
    // Negotiation changed the price. This line makes the invoice add up to what was agreed.
    lines.push({ label: booking.price > listed ? 'Agreed price adjustment' : 'Agreed discount', qty: 1, amount: booking.price - listed, estimate: false, unit: '' });
  }
  const sum = summary(booking, payments);
  const settled = sum.status === 'paid';
  return {
    number: `INV-${booking.reference.replace(/^BK-/, '')}`,
    issuedAt: booking.createdAt,
    booking: {
      id: booking.id, reference: booking.reference, status: booking.status, sessionName: booking.sessionName, startsAt: booking.startsAt,
      durationMinutes: booking.durationMinutes, location: booking.location, currency: booking.currency,
    },
    studio: { name: settings.studioName, photographer: settings.photographerName, email: settings.email, phone: settings.phone, address: settings.address },
    customer: customer.toJSON(),
    lines, ...sum,
    state: booking.status === 'cancelled' ? 'cancelled' : settled ? 'paid' : sum.paid > 0 ? 'part paid' : 'unpaid',
    payments: payments.map((p) => ({ id: p.id, reference: p.reference, amount: p.amount, kind: p.kind, method: p.method, status: p.status, paidAt: p.paidAt, createdAt: p.createdAt, note: p.note })),
    howToPay: settled ? null : pay,
    terms: settings.bookingPolicy,
  };
}

module.exports = { buildInvoice };
