const { DataTypes: T } = require('sequelize');
const db = require('../config/db');

const str = (len = 255, extra = {}) => ({ type: T.STRING(len), allowNull: false, ...extra });
const text = (extra = {}) => ({ type: T.TEXT, allowNull: false, defaultValue: '', ...extra });
const choice = (values, defaultValue) => ({ type: T.STRING(20), allowNull: false, defaultValue, validate: { isIn: [values] } });
const flag = (defaultValue) => ({ type: T.BOOLEAN, allowNull: false, defaultValue });
const int = (defaultValue = 0) => ({ type: T.INTEGER, allowNull: false, defaultValue });

const BOOKING_STATUSES = ['pending', 'confirmed', 'completed', 'cancelled'];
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

const PRICING = ['fixed', 'range', 'from', 'quote'];

// A session type is a package from the price list. A package with pricing 'fixed' can be booked and paid
// for straight away; 'range', 'from' and 'quote' packages are priced by agreement with the photographer.
const SessionType = db.define('SessionType', {
  name: str(100),
  description: text(),
  durationMinutes: int(60),
  price: { type: T.INTEGER, allowNull: false, defaultValue: 0 }, // the lowest price (the "from" price)
  priceMax: { type: T.INTEGER }, // top of the range, when pricing is 'range'
  pricing: choice(PRICING, 'fixed'),
  currency: str(3, { defaultValue: 'NGN' }),
  category: str(60, { defaultValue: 'General' }), // section of the price list
  family: str(100, { defaultValue: '' }), // groups tiers of one shoot, e.g. "Birthday Photoshoot"
  tier: str(40, { defaultValue: '' }), // e.g. "Basic", "Classic", "Premium"
  inclusions: text(), // one line per item
  season: str(60, { defaultValue: '' }), // e.g. "Convocation season"; shown as a seasonal pick
  seasonStart: { type: T.DATEONLY },
  seasonEnd: { type: T.DATEONLY },
  sortOrder: int(),
  active: flag(true),
});

// Extras a client can add to a package: more photos, more time, prints and albums.
const AddOn = db.define('AddOn', {
  name: str(100),
  description: text(),
  kind: choice(['service', 'print'], 'service'),
  price: { type: T.INTEGER, allowNull: false, defaultValue: 0 },
  priceMax: { type: T.INTEGER },
  pricing: choice(PRICING, 'fixed'),
  unit: str(30, { defaultValue: '' }), // e.g. "per photo"
  addsMinutes: int(),
  currency: str(3, { defaultValue: 'NGN' }),
  sortOrder: int(),
  active: flag(true),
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
  // What the price is made of when it was agreed: [{ label, qty, amount, estimate }]. The invoice is built from this.
  lineItems: text({ defaultValue: '[]' }),
  depositPercent: int(50),
});

// Money received (or reported) for a booking.
const Payment = db.define('Payment', {
  reference: str(24, { unique: true }),
  amount: { type: T.INTEGER, allowNull: false },
  currency: str(3, { defaultValue: 'NGN' }),
  kind: choice(['deposit', 'balance', 'other'], 'deposit'),
  method: choice(['paystack', 'transfer', 'cash'], 'transfer'),
  status: choice(['pending', 'paid', 'failed', 'rejected'], 'pending'),
  payerNote: str(300, { defaultValue: '' }), // for transfers: the name or reference on the transfer
  note: str(300, { defaultValue: '' }),
  paidAt: { type: T.DATE },
});

// Reviews the studio typed in from messages or comments that clients agreed to share.
const Testimonial = db.define('Testimonial', {
  name: str(100),
  comment: text(),
  rating: { type: T.INTEGER, allowNull: false, defaultValue: 5, validate: { min: 1, max: 5 } },
  source: str(60, { defaultValue: '' }), // e.g. "WhatsApp", "Instagram"
  session: str(100, { defaultValue: '' }),
  published: flag(true),
});

const Review = db.define('Review', {
  rating: { type: T.INTEGER, allowNull: false, validate: { min: 1, max: 5 } },
  comment: text(),
  status: choice(MODERATION, 'pending'),
  ownerReply: text(),
  editedByStudio: flag(false),
}, { indexes: [{ unique: true, fields: ['BookingId'] }] });

// A project is one finished shoot: its photos and videos are PortfolioItems.
const Project = db.define('Project', {
  title: str(150),
  description: text(),
  category: str(60),
  location: str(200, { defaultValue: '' }),
  shotOn: { type: T.DATEONLY },
  published: flag(true),
  coverId: { type: T.INTEGER }, // chosen cover photo; the first item is used when empty
});

const ProjectRating = db.define('ProjectRating', {
  rating: { type: T.INTEGER, allowNull: false, validate: { min: 1, max: 5 } },
}, { indexes: [{ unique: true, fields: ['ProjectId', 'UserId'] }] });

const ProjectComment = db.define('ProjectComment', {
  body: text(),
  status: choice(MODERATION, 'pending'),
  editedByStudio: flag(false),
});

const Promo = db.define('Promo', {
  title: str(150),
  message: text(),
  offer: str(60, { defaultValue: '' }), // e.g. "20% off"
  code: str(40, { defaultValue: '' }),
  imageUrl: str(1000, { defaultValue: '' }),
  publicId: str(255, { defaultValue: '' }),
  startsOn: { type: T.DATEONLY },
  endsOn: { type: T.DATEONLY },
  active: flag(true),
});

// Terms negotiated between a client and the studio, outside (or on top of) the fixed packages.
const BookingRequest = db.define('BookingRequest', {
  title: str(150),
  status: choice(['open', 'agreed', 'declined', 'withdrawn'], 'open'),
  waitingOn: choice(['studio', 'customer'], 'studio'),
  items: text({ defaultValue: '[]' }), // the package and extras the talk started from
});

// One step in the conversation: a message, a set of proposed terms, or both.
const RequestEntry = db.define('RequestEntry', {
  fromAdmin: flag(false),
  message: text(),
  isProposal: flag(false),
  startsAt: { type: T.DATE },
  durationMinutes: { type: T.INTEGER },
  price: { type: T.INTEGER },
  currency: str(3, { defaultValue: 'NGN' }),
  location: str(200, { defaultValue: '' }),
  terms: text(),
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
link(Booking, Payment, { many: 'payments' });
link(User, Payment, { onDelete: 'SET NULL', required: false });
link(SessionType, Booking, { onDelete: 'SET NULL', required: false });
link(SessionType, Slot, { onDelete: 'SET NULL', required: false }); // null = any session type
link(Slot, Booking, { onDelete: 'SET NULL', required: false });
link(User, Review);
link(Booking, Review, { many: 'reviews' });
link(Project, PortfolioItem, { many: 'media', required: false });
link(Project, ProjectRating, { many: 'ratings' });
link(User, ProjectRating);
link(Project, ProjectComment, { many: 'comments' });
link(User, ProjectComment);
link(User, BookingRequest);
link(Booking, BookingRequest, { onDelete: 'SET NULL', required: false });
link(SessionType, BookingRequest, { onDelete: 'SET NULL', required: false });
link(BookingRequest, RequestEntry, { many: 'entries' });
link(User, Enquiry, { onDelete: 'SET NULL', required: false });
link(Enquiry, EnquiryReply, { many: 'replies' });
link(User, Message, { as: 'customer', foreignKey: 'customerId' });
link(User, Notification);

module.exports = {
  db, User, PortfolioItem, SessionType, AddOn, Payment, Testimonial, PRICING, Slot, Booking, Review,
  Project, ProjectRating, ProjectComment, Promo, BookingRequest, RequestEntry, Enquiry, EnquiryReply,
  Message, Notification, PageView, Setting, BOOKING_STATUSES, MODERATION,
};
