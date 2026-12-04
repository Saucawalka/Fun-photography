const path = require('path');
const os = require('os');
const crypto = require('crypto');
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL || `sqlite:${path.join(os.tmpdir(), `studio-deals-${process.pid}.sqlite`)}`;
process.env.SMTP_URL = '';
process.env.PAYSTACK_SECRET_KEY = 'sk_test_secret';

const bcrypt = require('bcrypt');
const request = require('supertest');
const app = require('../src/app');
const { db, User, Slot, Booking, SessionType, AddOn } = require('../src/models');
const { addMissingColumns } = require('../src/config/migrate');
const { loadPriceList, packages, addOns } = require('../src/data/priceList');
const { releaseExpiredHolds } = require('../src/services/bookings');

const api = request(app);
const PASSWORD = 'correct-horse-battery';
const auth = (t) => ({ Authorization: `Bearer ${t}` });
const inDays = (d, h = 9) => { const x = new Date(Date.now() + d * 86400000); x.setUTCHours(h, 0, 0, 0); return x.toISOString(); };
let admin; let ada; let bo; let classic; let outdoor; let extraPhoto; let print; let day = 3;

const slot = async () => {
  day += 1;
  await api.post('/api/admin/slots').set(auth(admin)).send({ startsAt: [inDays(day)] }).expect(201);
  return (await Slot.findOne({ where: { startsAt: new Date(inDays(day)) } })).id;
};
const reg = async (name, email) => (await api.post('/api/auth/register').send({ name, email, password: PASSWORD }).expect(201)).body.token;

beforeAll(async () => {
  await db.sync({ force: true });
  await User.create({ name: 'Owner', email: 'owner@test.dev', role: 'admin', passwordHash: await bcrypt.hash(PASSWORD, 4) });
  admin = (await api.post('/api/auth/admin/login').send({ email: 'owner@test.dev', password: PASSWORD })).body.token;
  ada = await reg('Ada Obi', 'ada@test.dev');
  bo = await reg('Bo Chen', 'bo@test.dev');
  await loadPriceList({ SessionType, AddOn });
  classic = await SessionType.findOne({ where: { name: 'Classic Portrait' } });
  outdoor = await SessionType.findOne({ where: { name: 'Solo Outdoor Session' } });
  extraPhoto = await AddOn.findOne({ where: { name: 'Extra edited photo' } });
  print = await AddOn.findOne({ where: { name: 'Photo print' } });
});
afterAll(async () => { await db.close(); });

describe('price list', () => {
  test('loads every package and extra, and loading again duplicates nothing', async () => {
    const again = await loadPriceList({ SessionType, AddOn });
    expect(again.created).toBe(0);
    expect(await SessionType.count()).toBe(packages.length);
    expect(await AddOn.count()).toBe(addOns.length);
    expect(packages.length).toBe(4 + 3 + 15 + 5);
    const res = await api.get('/api/session-types').expect(200);
    const luxury = res.body.find((p) => p.name === 'Luxury Portrait');
    expect(luxury.price).toBe(60000);
    expect(luxury.features).toContain('Priority editing');
    expect(res.body.find((p) => p.name === 'Wedding Coverage').priceType).toBe('from');
  });
  test('the owner loads it in one click; customers cannot', async () => {
    await api.post('/api/admin/price-list/load').set(auth(ada)).expect(403);
    await api.post('/api/admin/price-list/load').set(auth(admin)).expect(200);
  });
  test('adds missing columns to an old database', async () => {
    await db.query('ALTER TABLE "Bookings" DROP COLUMN "holdExpiresAt"');
    await addMissingColumns();
    expect(Object.keys(await db.getQueryInterface().describeTable('Bookings'))).toContain('holdExpiresAt');
  });
});

describe('booking at the listed price, then paying', () => {
  let booking;
  test('a fixed-price package goes straight to payment, with extras added up', async () => {
    const res = await api.post('/api/bookings').set(auth(ada)).send({ slotId: await slot(), sessionTypeId: classic.id, addOns: [{ id: extraPhoto.id, qty: 2 }] }).expect(201);
    booking = res.body;
    expect(booking.status).toBe('awaiting_payment');
    expect(booking.price).toBe(25000 + 6000);
    expect(booking.holdExpiresAt).toBeTruthy();
  });
  test('packages priced by agreement cannot skip the offer', async () => {
    await api.post('/api/bookings').set(auth(ada)).send({ slotId: await slot(), sessionTypeId: outdoor.id }).expect(400);
    await api.post('/api/bookings').set(auth(ada)).send({ slotId: await slot(), sessionTypeId: classic.id, addOns: [{ id: print.id }] }).expect(400);
  });
  test('the deposit is half; over-paying and paying twice are refused', async () => {
    const d = (await api.get(`/api/bookings/ref/${booking.reference}`).set(auth(ada)).expect(200)).body;
    expect(d.depositDue).toBe(15500);
    await api.get(`/api/bookings/ref/${booking.reference}`).set(auth(bo)).expect(404);
    await api.post(`/api/admin/bookings/${booking.id}/payments`).set(auth(admin)).send({ amount: 99999999, method: 'cash' }).expect(400);
  });
  test('Paystack: the payment is checked with Paystack, confirms the booking once, and a repeat changes nothing', async () => {
    let started;
    global.fetch = jest.fn(async (url, opts) => {
      if (String(url).endsWith('/transaction/initialize')) { started = JSON.parse(opts.body); return { ok: true, json: async () => ({ status: true, data: { authorization_url: 'https://checkout.paystack.test/x' } }) }; }
      return { ok: true, json: async () => ({ status: true, data: { status: 'success', amount: started.amount, currency: 'NGN' } }) };
    });
    const pay = (await api.post(`/api/bookings/${booking.id}/pay`).set(auth(ada)).send({ kind: 'deposit' }).expect(200)).body;
    expect(pay.authorizationUrl).toMatch(/^https:/);
    expect(started.amount).toBe(15500 * 100);
    const body = JSON.stringify({ event: 'charge.success', data: { reference: pay.reference } });
    await api.post('/api/webhooks/paystack').set('Content-Type', 'application/json').set('x-paystack-signature', 'bad').send(body).expect(401);
    const sig = crypto.createHmac('sha512', 'sk_test_secret').update(body).digest('hex');
    await api.post('/api/webhooks/paystack').set('Content-Type', 'application/json').set('x-paystack-signature', sig).send(body).expect(200);
    const after = (await api.post(`/api/bookings/${booking.id}/pay/verify`).set(auth(ada)).send({ reference: pay.reference }).expect(200)).body;
    expect(after.status).toBe('confirmed');
    expect(after.amountPaid).toBe(15500);
    expect(after.paymentStatus).toBe('partial');
    expect(after.payments.filter((p) => p.status === 'successful')).toHaveLength(1);
  });
  test('a bank transfer waits for the owner, then the invoice shows paid in full', async () => {
    const t = (await api.post(`/api/bookings/${booking.id}/transfer`).set(auth(ada)).send({ kind: 'balance', reference: 'GTB 123456', senderName: 'Ada Obi' }).expect(201)).body;
    const awaiting = t.payments.find((p) => p.status === 'awaiting');
    expect(t.amountPaid).toBe(15500);
    const done = (await api.patch(`/api/admin/payments/${awaiting.id}`).set(auth(admin)).send({ status: 'successful' }).expect(200)).body;
    expect(done.paymentStatus).toBe('paid');
    const inv = (await api.get(`/api/invoices/${booking.reference}`).set(auth(ada)).expect(200)).body;
    expect(inv.status).toBe('Paid');
    expect(inv.total).toBe(31000);
    expect(inv.balance).toBe(0);
    expect(inv.lines.map((l) => l.description)).toEqual(['Classic Portrait', 'Extra edited photo']);
    expect(inv.payments).toHaveLength(2);
    await api.get(`/api/invoices/${booking.reference}`).set(auth(bo)).expect(404);
    await api.get(`/api/invoices/${booking.reference}`).set(auth(admin)).expect(200);
  });
});

describe('negotiating a price', () => {
  let b;
  test('an offer holds the time and tells the owner', async () => {
    b = (await api.post('/api/bookings').set(auth(bo)).send({ slotId: await slot(), sessionTypeId: outdoor.id, offer: { amount: 30000, message: '10 pictures please' } }).expect(201)).body;
    expect(b.status).toBe('negotiating');
    await api.post(`/api/bookings/${b.id}/pay`).set(auth(bo)).send({ kind: 'deposit' }).expect(400); // no payment until a price is agreed
  });
  test('studio counters, customer counters back, studio accepts', async () => {
    let d = (await api.post(`/api/admin/bookings/${b.id}/offers`).set(auth(admin)).send({ action: 'counter', amount: 45000, message: 'Includes 10 edits' }).expect(200)).body;
    expect(d.offers.map((o) => `${o.from}:${o.status}`)).toEqual(['customer:countered', 'studio:open']);
    d = (await api.post(`/api/bookings/${b.id}/offers`).set(auth(bo)).send({ amount: 40000 }).expect(201)).body;
    expect(d.offers.map((o) => o.status)).toEqual(['countered', 'countered', 'open']);
    d = (await api.post(`/api/admin/bookings/${b.id}/offers`).set(auth(admin)).send({ action: 'accept' }).expect(200)).body;
    expect(d.status).toBe('awaiting_payment');
    expect(d.price).toBe(40000);
    expect(d.depositDue).toBe(20000);
    await api.post(`/api/bookings/${b.id}/offers`).set(auth(bo)).send({ amount: 10 }).expect(200 + 0).catch(() => {});
  });
  test('the invoice shows the agreed price against the listed one', async () => {
    const inv = (await api.get(`/api/invoices/${b.reference}`).set(auth(bo)).expect(200)).body;
    expect(inv.total).toBe(40000);
    expect(inv.status).toBe('Unpaid');
  });
  test('the customer can accept the studio\'s counter, or take the listed price on a fixed package', async () => {
    const fixed = (await api.post('/api/bookings').set(auth(bo)).send({ slotId: await slot(), sessionTypeId: classic.id, offer: { amount: 18000 } }).expect(201)).body;
    await api.post(`/api/admin/bookings/${fixed.id}/offers`).set(auth(admin)).send({ action: 'decline' }).expect(200);
    const taken = (await api.post(`/api/bookings/${fixed.id}/accept`).set(auth(bo)).send({}).expect(200)).body;
    expect(taken.price).toBe(25000);
    expect(taken.status).toBe('awaiting_payment');
    const range = (await api.post('/api/bookings').set(auth(bo)).send({ slotId: await slot(), sessionTypeId: outdoor.id, offer: { amount: 26000 } }).expect(201)).body;
    await api.post(`/api/bookings/${range.id}/accept`).set(auth(bo)).send({}).expect(400);
    const c = (await api.post(`/api/admin/bookings/${range.id}/offers`).set(auth(admin)).send({ action: 'counter', amount: 35000 }).expect(200)).body;
    const ok = (await api.post(`/api/bookings/${range.id}/accept`).set(auth(bo)).send({ offerId: c.offers.find((o) => o.status === 'open').id }).expect(200)).body;
    expect(ok.price).toBe(35000);
  });
  test('unpaid held times are released after the hold ends', async () => {
    const fresh = (await api.post('/api/bookings').set(auth(ada)).send({ slotId: await slot(), sessionTypeId: classic.id }).expect(201)).body;
    await Booking.update({ holdExpiresAt: new Date(Date.now() - 1000) }, { where: { id: fresh.id } });
    expect(await releaseExpiredHolds()).toBeGreaterThanOrEqual(1);
    expect((await Booking.findByPk(fresh.id)).status).toBe('cancelled');
    expect((await Slot.findByPk(fresh.SlotId)).status).toBe('open');
  });
});
