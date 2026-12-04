const { z } = require('zod');
const { HttpError } = require('./errors');
const { BOOKING_STATUSES, MODERATION, PRICING } = require('../models');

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
const money = z.number().int().min(0).max(2000000000);
const currency = z.string().trim().toUpperCase().regex(/^[A-Z]{3}$/, 'Use a 3-letter code such as NGN');
const pricing = z.enum(PRICING);
const sessionType = {
  name: text(100), description: opt(1000), durationMinutes: z.number().int().min(15).max(1440),
  price: money, currency, active: z.boolean(),
  priceMax: money.nullable(), pricing, category: text(60), family: opt(100), tier: opt(40), inclusions: opt(2000),
  season: opt(60), seasonStart: z.union([z.literal('').transform(() => null), z.iso.date()]).nullable(),
  seasonEnd: z.union([z.literal('').transform(() => null), z.iso.date()]).nullable(), sortOrder: z.number().int().min(-10000).max(10000),
};
const addOn = {
  name: text(100), description: opt(1000), kind: z.enum(['service', 'print']), price: money, priceMax: money.nullable(), pricing,
  unit: opt(30), addsMinutes: z.number().int().min(0).max(1440), currency, sortOrder: z.number().int().min(-10000).max(10000), active: z.boolean(),
};
const pick = z.object({ id: z.number().int().positive(), qty: z.number().int().min(1).max(50).default(1) });
const day = z.union([z.literal('').transform(() => null), z.iso.date('Use a valid date')]).nullable();
const project = {
  title: text(150), description: opt(5000), category: text(60), location: opt(200), shotOn: day, published: z.boolean(),
};
const promo = {
  title: text(150), message: opt(2000), offer: opt(60), code: opt(40), startsOn: day, endsOn: day, active: z.boolean(),
};
const price = z.number().int().min(0).max(2000000000);
const proposal = z.object({
  startsAt: date, durationMinutes: z.number().int().min(15).max(1440), price: price.nullable().default(null),
  currency: z.string().trim().toUpperCase().regex(/^[A-Z]{3}$/, 'Use a 3-letter code such as NGN').default('NGN'),
  location: opt(200).default(''), terms: opt(2000).default(''),
});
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
    ProjectId: id, category: portfolioBase.category.optional(),
  }).refine((d) => d.url || d.upload, { message: 'Upload a file or enter a media address', path: ['url'] }),
  portfolioUpdate: z.object({ ...portfolioBase, upload, ProjectId: id }).partial(),
  upload,
  sign: z.object({ resourceType: z.enum(['image', 'video']) }),
  sessionTypeCreate: z.object({
    ...sessionType, description: sessionType.description.default(''), active: z.boolean().default(true),
    priceMax: sessionType.priceMax.default(null), pricing: pricing.default('fixed'), category: text(60).default('General'),
    family: opt(100).default(''), tier: opt(40).default(''), inclusions: opt(2000).default(''), season: opt(60).default(''),
    seasonStart: sessionType.seasonStart.default(null), seasonEnd: sessionType.seasonEnd.default(null), sortOrder: z.number().int().default(0),
  }),
  sessionTypeUpdate: z.object(sessionType).partial(),
  addOnCreate: z.object({
    ...addOn, description: addOn.description.default(''), kind: addOn.kind.default('service'), priceMax: addOn.priceMax.default(null),
    pricing: pricing.default('fixed'), unit: opt(30).default(''), addsMinutes: addOn.addsMinutes.default(0), currency: currency.default('NGN'),
    sortOrder: z.number().int().default(0), active: z.boolean().default(true),
  }),
  addOnUpdate: z.object(addOn).partial(),
  testimonialCreate: z.object({
    name: text(100), comment: text(2000, 10), rating: z.number().int().min(1).max(5).default(5), source: opt(60).default(''),
    session: opt(100).default(''), published: z.boolean().default(true),
  }),
  testimonialUpdate: z.object({
    name: text(100), comment: text(2000, 10), rating: z.number().int().min(1).max(5), source: opt(60), session: opt(100), published: z.boolean(),
  }).partial(),
  payStart: z.object({ kind: z.enum(['deposit', 'balance']), method: z.enum(['paystack', 'transfer']), payerNote: opt(300).default('') }),
  payVerify: z.object({ reference: text(24) }),
  paymentRecord: z.object({
    amount: z.number().int().min(1).max(2000000000), method: z.enum(['transfer', 'cash', 'paystack']).default('transfer'),
    kind: z.enum(['deposit', 'balance', 'other']).default('other'), note: opt(300).default(''),
  }),
  paymentReject: z.object({ note: opt(300).default('') }),
  slotsCreate: z.object({ startsAt: z.array(date).min(1).max(200), SessionTypeId: id.nullable().default(null) }),
  slotUpdate: z.object({ startsAt: date, status: z.enum(['open', 'blocked']), SessionTypeId: id.nullable() }).partial(),
  booking: z.object({
    slotId: id, sessionTypeId: id, notes: opt(2000).default(''), phone: opt(40).optional(),
    addOns: z.array(pick).max(10).default([]), location: opt(200).default(''),
  }),
  adminBooking: z.object({ slotId: id, sessionTypeId: id, userId: id, notes: opt(2000).default('') }),
  bookingUpdate: z.object({
    status: z.enum(BOOKING_STATUSES), slotId: id, notes: opt(2000), adminNotes: opt(2000), location: opt(200),
    // The final agreed terms, which the owner can record or correct.
    sessionName: text(100), startsAt: date, durationMinutes: z.number().int().min(15).max(1440), price: z.number().int().min(0).max(2000000000),
  }).partial(),
  review: z.object({ bookingId: id, rating: z.number().int().min(1).max(5), comment: text(2000, 10) }),
  reviewOwn: z.object({ rating: z.number().int().min(1).max(5), comment: text(2000, 10) }),
  reviewAdmin: z.object({ status: z.enum(MODERATION), comment: text(2000), ownerReply: opt(2000) }).partial(),
  comment: z.object({ body: text(1000, 2) }),
  rating: z.object({ rating: z.number().int().min(1).max(5) }),
  projectCreate: z.object({
    ...project, description: project.description.default(''), location: project.location.default(''),
    shotOn: project.shotOn.default(null), published: z.boolean().default(true),
  }),
  projectUpdate: z.object({ ...project, coverId: id.nullable() }).partial(),
  promoCreate: z.object({
    ...promo, message: promo.message.default(''), offer: promo.offer.default(''), code: promo.code.default(''),
    startsOn: promo.startsOn.default(null), endsOn: promo.endsOn.default(null), active: z.boolean().default(true),
    imageUrl: optionalUrl.default(''), upload: upload.optional(),
  }),
  promoUpdate: z.object({ ...promo, imageUrl: optionalUrl, upload }).partial(),
  requestCreate: z.object({
    title: text(150, 3), sessionTypeId: id.nullable().default(null), bookingId: id.nullable().default(null),
    message: opt(2000).default(''), proposal, addOns: z.array(pick).max(10).default([]),
  }),
  requestEntry: z.object({ message: opt(2000).default(''), proposal: proposal.optional() })
    .refine((d) => d.message || d.proposal, { message: 'Write a message or propose new terms', path: ['message'] }),
  requestAccept: z.object({ entryId: id }),
  requestDecline: z.object({ message: opt(2000).default('') }),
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
    instagram: optionalUrl, tiktok: optionalUrl, facebook: optionalUrl, bookingLocation: opt(200), bookingPolicy: opt(2500), seoDescription: opt(200),
    depositPercent: z.number().int().min(10).max(100), bankName: opt(80), accountName: opt(100), accountNumber: opt(30),
  }).partial().strict(),
};

module.exports = { parse, schemas };
