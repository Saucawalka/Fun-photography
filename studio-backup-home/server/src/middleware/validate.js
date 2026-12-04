const { z } = require('zod');
const { HttpError } = require('./errors');
const { BOOKING_STATUSES, MODERATION } = require('../models');

function parse(schema, data) {
  const result = schema.safeParse(data ?? {});
  if (result.success) return result.data;
  const fields = {};
  for (const issue of result.error.issues) fields[issue.path.join('.') || 'form'] ??= issue.message;
  const [name, message] = Object.entries(fields)[0];
  throw new HttpError(400, `${name}: ${message}`, fields);
}

const text = (max, min = 1) => z.string().trim().min(min, min > 1 ? `Use at least ${min} characters` : 'This is required').max(max, `Use ${max} characters or fewer`);
const opt = (max) => z.string().trim().max(max);
const email = z.string().trim().toLowerCase().max(190).pipe(z.email('Enter a valid email address'));
// bcrypt only reads the first 72 bytes, so longer passwords are rejected rather than silently cut.
const password = z.string().min(10, 'Use at least 10 characters')
  .refine((s) => Buffer.byteLength(s) <= 72, 'Use 72 bytes or fewer');
const webUrl = z.string().trim().max(1000).refine((s) => /^https:\/\/\S+$/i.test(s) || /^\/[^/\\]\S*$/.test(s), 'Use an https:// address');
const optionalUrl = z.union([z.literal(''), webUrl]);
const id = z.coerce.number().int().positive();
const date = z.iso.datetime({ offset: true }).transform((s) => new Date(s));

const portfolioBase = {
  title: text(150), description: opt(2000), altText: text(300), category: text(60),
  mediaType: z.enum(['image', 'video']), url: webUrl, posterUrl: optionalUrl,
  width: z.number().int().min(1).max(20000), height: z.number().int().min(1).max(20000),
  featured: z.boolean(), published: z.boolean(), sortOrder: z.number().int().min(-10000).max(10000),
};
const upload = z.object({ publicId: text(255), version: z.number().int().positive(), signature: text(128), format: text(10) });
const sessionType = {
  name: text(100), description: opt(1000), durationMinutes: z.number().int().min(15).max(1440),
  price: z.number().int().min(0).max(2000000000), currency: z.string().trim().toUpperCase().regex(/^[A-Z]{3}$/, 'Use a 3-letter code such as NGN'),
  active: z.boolean(),
  category: text(40), groupName: opt(60), tier: opt(40), features: z.array(text(120)).max(20),
  priceType: z.enum(['fixed', 'range', 'from']), priceMax: z.number().int().min(0).max(2000000000), sortOrder: z.number().int().min(-10000).max(10000),
};
const addOn = {
  name: text(100), description: opt(500), price: z.number().int().min(0).max(2000000000), currency: sessionType.currency,
  priceNote: opt(80), unit: opt(30), quoted: z.boolean(), active: z.boolean(), sortOrder: z.number().int().min(-10000).max(10000),
};
const amount = z.number().int().min(1).max(2000000000);
const enquiry = { name: text(100), email, phone: opt(40).default(''), subject: text(150), message: text(5000, 10) };

const schemas = {
  id,
  register: z.object({ name: text(100, 2), email, password }),
  login: z.object({ email, password: z.string().min(1).max(200) }),
  profile: z.object({ name: text(100, 2), phone: opt(40) }),
  changePassword: z.object({ currentPassword: z.string().min(1).max(200), newPassword: password }),
  forgot: z.object({ email }),
  reset: z.object({ token: z.string().length(64), password }),
  portfolioCreate: z.object({
    ...portfolioBase, description: portfolioBase.description.default(''), url: webUrl.optional(), posterUrl: optionalUrl.default(''),
    width: portfolioBase.width.default(1600), height: portfolioBase.height.default(1067), featured: z.boolean().default(false),
    published: z.boolean().default(true), sortOrder: portfolioBase.sortOrder.default(0), upload: upload.optional(),
  }).refine((d) => d.url || d.upload, { message: 'Upload a file or enter a media address', path: ['url'] }),
  portfolioUpdate: z.object({ ...portfolioBase, upload }).partial(),
  upload,
  sign: z.object({ resourceType: z.enum(['image', 'video']) }),
  sessionTypeCreate: z.object({
    ...sessionType, description: sessionType.description.default(''), active: z.boolean().default(true), groupName: sessionType.groupName.default(''),
    tier: sessionType.tier.default(''), features: sessionType.features.default([]), priceType: sessionType.priceType.default('fixed'),
    priceMax: sessionType.priceMax.default(0), sortOrder: sessionType.sortOrder.default(0), category: sessionType.category.default('Portrait'),
  }),
  addOnCreate: z.object({ ...addOn, description: addOn.description.default(''), priceNote: addOn.priceNote.default(''), unit: addOn.unit.default(''), quoted: z.boolean().default(false), active: z.boolean().default(true), sortOrder: addOn.sortOrder.default(0), currency: addOn.currency.default('NGN') }),
  addOnUpdate: z.object(addOn).partial(),
  offer: z.object({ amount, message: opt(1000).default('') }),
  adminOffer: z.object({ action: z.enum(['accept', 'decline', 'counter']), offerId: id.optional(), amount: amount.optional(), message: opt(1000).default('') }),
  pay: z.object({ kind: z.enum(['deposit', 'balance']) }),
  transfer: z.object({ kind: z.enum(['deposit', 'balance']), reference: text(80), senderName: opt(100).default('') }),
  adminPayment: z.object({ amount, method: z.enum(['transfer', 'cash']), note: opt(200).default('') }),
  paymentUpdate: z.object({ status: z.enum(['successful', 'failed']) }),
  verifyPayment: z.object({ reference: text(80) }),
  sessionTypeUpdate: z.object(sessionType).partial(),
  slotsCreate: z.object({ startsAt: z.array(date).min(1).max(200), SessionTypeId: id.nullable().default(null) }),
  slotUpdate: z.object({ startsAt: date, status: z.enum(['open', 'blocked']), SessionTypeId: id.nullable() }).partial(),
  booking: z.object({
    slotId: id, sessionTypeId: id, notes: opt(2000).default(''), phone: opt(40).optional(),
    addOns: z.array(z.object({ id, qty: z.number().int().min(1).max(100).default(1) })).max(10).default([]),
    offer: z.object({ amount, message: opt(1000).default('') }).optional(),
  }),
  adminBooking: z.object({ slotId: id, sessionTypeId: id, userId: id, notes: opt(2000).default('') }),
  bookingUpdate: z.object({
    status: z.enum(BOOKING_STATUSES), slotId: id, notes: opt(2000), adminNotes: opt(2000), location: opt(200), price: z.number().int().min(0).max(2000000000),
  }).partial(),
  review: z.object({ bookingId: id, rating: z.number().int().min(1).max(5), comment: text(2000, 10) }),
  reviewOwn: z.object({ rating: z.number().int().min(1).max(5), comment: text(2000, 10) }),
  reviewAdmin: z.object({ status: z.enum(MODERATION), comment: text(2000), ownerReply: opt(2000) }).partial(),
  comment: z.object({ body: text(1000, 2) }),
  commentAdmin: z.object({ status: z.enum(MODERATION), body: text(1000) }).partial(),
  enquiry: z.object({ ...enquiry, website: z.string().max(200).optional() }),
  enquiryAdminCreate: z.object(enquiry),
  enquiryUpdate: z.object({ ...enquiry, phone: opt(40), status: z.enum(['new', 'replied', 'closed']) }).partial(),
  reply: z.object({ body: text(5000) }),
  chat: z.object({ body: text(2000), customerId: id.optional() }),
  userAdmin: z.object({ name: text(100, 2), phone: opt(40), disabled: z.boolean() }).partial(),
  pageView: z.object({ path: z.string().max(200).regex(/^\/[\w\-/]*$/) }),
  settings: z.object({
    studioName: text(80), photographerName: text(80), tagline: opt(150), heroHeading: text(120), heroText: opt(300),
    categories: z.array(text(60)).min(1).max(20), aboutHeading: text(120), biography: opt(6000), portraitUrl: optionalUrl,
    achievements: z.array(text(300)).max(40), email, phone: opt(40), address: opt(200),
    instagram: optionalUrl, facebook: optionalUrl, bookingLocation: opt(200), bookingPolicy: opt(1500), depositPercent: z.number().int().min(10).max(100), bankName: opt(80), bankAccountName: opt(100), bankAccountNumber: opt(30), invoiceNote: opt(500), seoDescription: opt(200),
  }).partial().strict(),
};

module.exports = { parse, schemas };
