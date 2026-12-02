const { Op } = require('sequelize');
const { Booking, Review, Enquiry, PageView, User, BookingRequest, ProjectComment, BOOKING_STATUSES } = require('../models');

const dayKey = (d) => new Date(d).toISOString().slice(0, 10);

// Aggregated in JavaScript so the same code works on PostgreSQL and MySQL.
// For very large sites, move these to GROUP BY queries.
module.exports = async function analytics(days) {
  const since = new Date(Date.now() - (days - 1) * 86400000);
  since.setUTCHours(0, 0, 0, 0);
  const [bookings, reviews, views, newEnquiries, customers] = await Promise.all([
    Booking.findAll({ attributes: ['status', 'price', 'currency', 'sessionName', 'createdAt'], raw: true }),
    Review.findAll({ attributes: ['rating', 'status'], raw: true }),
    PageView.findAll({ where: { day: { [Op.gte]: dayKey(since) } }, attributes: ['path', 'visitor', 'day'], raw: true }),
    Enquiry.count({ where: { status: 'new' } }),
    User.count({ where: { role: 'customer' } }),
  ]);
  const [requestsWaiting, pendingComments] = await Promise.all([
    BookingRequest.count({ where: { status: 'open', waitingOn: 'studio' } }),
    ProjectComment.count({ where: { status: 'pending' } }),
  ]);
  const count = (list, keyOf) => list.reduce((m, x) => m.set(keyOf(x), (m.get(keyOf(x)) || 0) + 1), new Map());
  const inRange = bookings.filter((b) => new Date(b.createdAt) >= since);
  const created = count(inRange, (b) => dayKey(b.createdAt));
  const viewsByDay = count(views, (v) => String(v.day));
  const series = Array.from({ length: days }, (_, i) => {
    const date = dayKey(+since + i * 86400000);
    return {
      date, bookings: created.get(date) || 0, views: viewsByDay.get(date) || 0,
      visitors: new Set(views.filter((v) => String(v.day) === date).map((v) => v.visitor)).size,
    };
  });
  const value = {};
  for (const b of inRange) if (['confirmed', 'completed'].includes(b.status)) value[b.currency] = (value[b.currency] || 0) + b.price;
  const approved = reviews.filter((r) => r.status === 'approved');
  const top = (map) => [...map].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([label, total]) => ({ label, total }));
  return {
    days,
    series,
    totals: {
      bookings: inRange.length, views: views.length, visitorDays: series.reduce((s, d) => s + d.visitors, 0),
      customers, newEnquiries, requestsWaiting, pendingComments, pendingReviews: reviews.filter((r) => r.status === 'pending').length,
      pendingBookings: bookings.filter((b) => b.status === 'pending').length,
    },
    bookedValue: value,
    byStatus: BOOKING_STATUSES.map((s) => ({ label: s, total: inRange.filter((b) => b.status === s).length })),
    bySession: top(count(inRange, (b) => b.sessionName)),
    topPages: top(count(views, (v) => v.path)),
    ratings: {
      count: approved.length,
      average: approved.length ? approved.reduce((s, r) => s + r.rating, 0) / approved.length : 0,
      distribution: [5, 4, 3, 2, 1].map((n) => ({ label: `${n} star`, total: approved.filter((r) => r.rating === n).length })),
    },
  };
};
