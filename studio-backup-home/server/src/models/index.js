const { DataTypes: T } = require('sequelize');
const db = require('../config/db');

const str = (len = 255, extra = {}) => ({ type: T.STRING(len), allowNull: false, ...extra });
const text = (extra = {}) => ({ type: T.TEXT, allowNull: false, defaultValue: '', ...extra });
const choice = (values, defaultValue) => ({ type: T.STRING(20), allowNull: false, defaultValue, validate: { isIn: [values] } });
const flag = (defaultValue) => ({ type: T.BOOLEAN, allowNull: false, defaultValue });
const int = (defaultValue = 0) => ({ type: T.INTEGER, allowNull: false, defaultValue });

const BOOKING_STATUSES = ['pending', 'negotiating', 'awaiting_payment', 'confirmed', 'completed', 'cancelled'];
// Stored as text so it works the same on PostgreSQL, MySQL and SQLite.
const json = (name, fallback) => ({
  type: T.TEXT, allowNull: false, defaultValue: JSON.stringify(fallback),
  get() { try { return JSON.parse(this.getDataValue(name)); } catch { return fallback; } },
  set(v) { this.setDataValue(name, JSON.stringify(v ?? fallback)); },
});
const MODERATION = ['pending', 'approved', 'rejected'];

const User = db.define('User', {
  name: str(100),
  email: str(190, { unique: true }),
  passwordHash: str(100),
  phone: str(40, { defaultValue: '' }),
  role: choice(['customer', 'admin'], 'customer'),
  disabled: flag(false),
  tokenVersion: int(), // bumping this signs the user out everywhere
  resetTokenHash: { type: T.STRING(64) },
  resetExpiresAt: { type: T.DATE },
});

const PortfolioItem = db.define('PortfolioItem', {
  title: str(150),
  description: text(),
  altText: str(300),
  category: str(60),
  mediaType: choice(['image', 'video'], 'image'),
  url: str(1000),
  posterUrl: str(1000, { defaultValue: '' }),
  publicId: str(255, { defaultValue: '' }),
  width: int(1600),
  height: int(1067),
  featured: flag(false), // shown in the home page carousel
  published: flag(true),
  sortOrder: int(),
});

const SessionType = db.define('SessionType', {
  name: str(100),
  description: text(),
  durationMinutes: int(60),
  price: { type: T.INTEGER, allowNull: false, defaultValue: 0 },
  currency: str(3, { defaultValue: 'NGN' }),
  active: flag(true),
  category: str(40, { defaultValue: 'Portrait' }),   // Portrait, Outdoor, Special shoot, Event
  groupName: str(60, { defaultValue: '' }),          // e.g. "Birthday Photoshoot" for special shoots
  tier: str(40, { defaultValue: '' }),               // e.g. Mini, Classic, Premium
  features: json('features', []),
  priceType: choice(['fixed', 'range', 'from'], 'fixed'), // range and from are agreed with the studio
  priceMax: int(),
  sortOrder: int(),
});

// Extras such as an extra edited photo. quoted = the studio prices it case by case.
const AddOn = db.define('AddOn', {
  name: str(100), description: text(), price: int(), currency: str(3, { defaultValue: 'NGN' }),
  priceNote: str(80, { defaultValue: '' }), unit: str(30, { defaultValue: '' }),
  quoted: flag(false), active: flag(true), sortOrder: int(),
});

const Slot = db.define('Slot', {
  startsAt: { type: T.DATE, allowNull: false },
  status: choice(['open', 'booked', 'blocked'], 'open'),
}, { indexes: [{ unique: true, fields: ['startsAt'] }] });

const Booking = db.define('Booking', {
  reference: str(20, { unique: true }),
  status: choice(BOOKING_STATUSES, 'pending'),
  // Snapshots, so history stays correct if a session type or slot is later changed or removed.
  startsAt: { type: T.DATE, allowNull: false },
  sessionName: str(100),
  durationMinutes: int(60),
  price: int(),
  currency: str(3),
  location: str(200, { defaultValue: '' }),
  notes: text(),
  adminNotes: text(),
  listPrice: int(),                 // package plus extras at the listed price, when the booking was made
  addOns: json('addOns', []),
  depositPercent: int(50),
  amountPaid: int(),
  paymentStatus: choice(['unpaid', 'partial', 'paid'], 'unpaid'),
  holdExpiresAt: { type: T.DATE },  // unpaid and negotiating bookings release their time after this
});

// One row per price proposal. The newest open one is the current offer on the table.
const Offer = db.define('Offer', {
  from: choice(['customer', 'studio'], 'customer'),
  amount: { type: T.INTEGER, allowNull: false },
  message: text(),
  status: choice(['open', 'accepted', 'declined', 'countered', 'withdrawn'], 'open'),
});

const Payment = db.define('Payment', {
  reference: str(60, { unique: true }),
  amount: { type: T.INTEGER, allowNull: false },
  method: choice(['paystack', 'transfer', 'cash'], 'transfer'),
  status: choice(['pending', 'awaiting', 'successful', 'failed'], 'pending'), // awaiting = customer says they transferred
  note: str(200, { defaultValue: '' }),
  paidAt: { type: T.DATE },
});

const Review = db.define('Review', {
  rating: { type: T.INTEGER, allowNull: false, validate: { min: 1, max: 5 } },
  comment: text(),
  status: choice(MODERATION, 'pending'),
  ownerReply: text(),
  editedByStudio: flag(false),
}, { indexes: [{ unique: true, fields: ['BookingId'] }] });

const Comment = db.define('Comment', {
  body: text(),
  status: choice(MODERATION, 'pending'),
  editedByStudio: flag(false),
});

const Enquiry = db.define('Enquiry', {
  name: str(100),
  email: str(190),
  phone: str(40, { defaultValue: '' }),
  subject: str(150),
  message: text(),
  status: choice(['new', 'replied', 'closed'], 'new'),
});

const EnquiryReply = db.define('EnquiryReply', { body: text(), emailed: flag(false) });

// One conversation per customer.
const Message = db.define('Message', {
  body: text(),
  fromAdmin: flag(false),
  readAt: { type: T.DATE },
  edited: flag(false),
}, { indexes: [{ fields: ['customerId'] }] });

const Notification = db.define('Notification', {
  type: str(30),
  title: str(150),
  body: str(300, { defaultValue: '' }),
  link: str(200, { defaultValue: '' }),
  readAt: { type: T.DATE },
}, { indexes: [{ fields: ['UserId', 'readAt'] }] });

const PageView = db.define('PageView', {
  path: str(200),
  visitor: str(64), // salted daily hash; no IP address is stored
  day: { type: T.DATEONLY, allowNull: false },
}, { updatedAt: false, indexes: [{ fields: ['day'] }] });

const Setting = db.define('Setting', {
  key: { type: T.STRING(50), primaryKey: true },
  value: { type: T.TEXT, allowNull: false },
});

const link = (parent, child, { as, many, foreignKey, onDelete = 'CASCADE', required = true } = {}) => {
  const fk = foreignKey || `${parent.name}Id`;
  const opts = { foreignKey: { name: fk, allowNull: !required }, onDelete };
  child.belongsTo(parent, { ...opts, as: as || parent.name });
  parent.hasMany(child, { ...opts, as: many || `${child.name}List` });
};

link(User, Booking);
link(SessionType, Booking, { onDelete: 'SET NULL', required: false });
link(SessionType, Slot, { onDelete: 'SET NULL', required: false }); // null = any session type
link(Slot, Booking, { onDelete: 'SET NULL', required: false });
link(Booking, Offer, { many: 'offers' });
link(Booking, Payment, { many: 'payments' });
link(User, Review);
link(Booking, Review, { many: 'reviews' });
link(User, Comment);
link(PortfolioItem, Comment);
link(User, Enquiry, { onDelete: 'SET NULL', required: false });
link(Enquiry, EnquiryReply, { many: 'replies' });
link(User, Message, { as: 'customer', foreignKey: 'customerId' });
link(User, Notification);

module.exports = {
  db, User, PortfolioItem, SessionType, AddOn, Offer, Payment, Slot, Booking, Review, Comment, Enquiry, EnquiryReply,
  Message, Notification, PageView, Setting, BOOKING_STATUSES, MODERATION,
};
