const path = require('path');
const os = require('os');
// SQLite keeps the tests self-contained; set TEST_DATABASE_URL to run them against PostgreSQL.
// WARNING: the target database is wiped.
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL || `sqlite:${path.join(os.tmpdir(), `studio-test-${process.pid}.sqlite`)}`;
process.env.CLOUDINARY_CLOUD_NAME = 'demo';
process.env.CLOUDINARY_API_KEY = 'key';
process.env.CLOUDINARY_API_SECRET = 'secret';
process.env.SMTP_URL = '';

const http = require('http');
const bcrypt = require('bcrypt');
const request = require('supertest');
const { io: connect } = require('socket.io-client');
const app = require('../src/app');
const createSockets = require('../src/sockets');
const media = require('../src/services/media');
const { db, User, Slot } = require('../src/models');

const api = request(app);
const PASSWORD = 'correct-horse-battery';
const auth = (token) => ({ Authorization: `Bearer ${token}` });
const inDays = (days, hour = 9) => {
  const d = new Date(Date.now() + days * 86400000);
  d.setUTCHours(hour, 0, 0, 0);
  return d.toISOString();
};
let admin; let ada; let bo; let type; let longType; let server; let io; let url;

const register = async (name, email) => (await api.post('/api/auth/register').send({ name, email, password: PASSWORD }).expect(201)).body;
const makeProject = async (title, extra = {}) => {
  const p = (await api.post('/api/admin/projects').set(auth(admin)).send({ title, category: 'Events', ...extra }).expect(201)).body;
  await api.post('/api/admin/portfolio').set(auth(admin)).send({ ProjectId: p.id, title: 'Shot', altText: 'A stage', mediaType: 'image', url: 'https://example.com/a.jpg' }).expect(201);
  return p;
};
const addSlot = async (startsAt) => {
  await api.post('/api/admin/slots').set(auth(admin)).send({ startsAt: [startsAt] }).expect(201);
  return (await Slot.findOne({ where: { startsAt: new Date(startsAt) } })).id;
};
const book = (token, slotId, sessionTypeId = type.id) => api.post('/api/bookings').set(auth(token)).send({ slotId, sessionTypeId });

beforeAll(async () => {
  await db.sync({ force: true });
  await User.create({ name: 'Owner', email: 'owner@test.dev', role: 'admin', passwordHash: await bcrypt.hash(PASSWORD, 4) });
  admin = (await api.post('/api/auth/admin/login').send({ email: 'owner@test.dev', password: PASSWORD })).body.token;
  ada = await register('Ada Obi', 'ada@test.dev');
  bo = await register('Bo Chen', 'bo@test.dev');
  const make = async (name, durationMinutes) => (await api.post('/api/admin/session-types').set(auth(admin))
    .send({ name, durationMinutes, price: 100, currency: 'ngn' }).expect(201)).body;
  type = await make('Portrait', 60);
  longType = await make('Wedding', 600);
  server = http.createServer(app);
  io = createSockets(server);
  await new Promise((r) => server.listen(0, r));
  url = `http://localhost:${server.address().port}`;
});

afterAll(async () => {
  await new Promise((r) => io.close(r));
  await db.close();
});

describe('authentication', () => {
  test('stores a bcrypt hash and never returns it', async () => {
    const row = await User.findOne({ where: { email: 'ada@test.dev' } });
    expect(row.passwordHash).toMatch(/^\$2[aby]\$/);
    expect(JSON.stringify(ada)).not.toContain('passwordHash');
  });
  test('ignores a role sent at registration', async () => {
    const res = await api.post('/api/auth/register').send({ name: 'Sly', email: 'sly@test.dev', password: PASSWORD, role: 'admin' });
    expect(res.body.user.role).toBe('customer');
  });
  test('rejects weak passwords and wrong credentials', async () => {
    await api.post('/api/auth/register').send({ name: 'Weak', email: 'w@test.dev', password: 'short' }).expect(400);
    await api.post('/api/auth/login').send({ email: 'ada@test.dev', password: 'nope' }).expect(401);
  });
  test('keeps customers out of the admin API', async () => {
    await api.post('/api/auth/admin/login').send({ email: 'ada@test.dev', password: PASSWORD }).expect(401);
    for (const p of ['analytics', 'bookings', 'users', 'enquiries', 'chats']) {
      await api.get(`/api/admin/${p}`).expect(401);
      await api.get(`/api/admin/${p}`).set(auth(ada.token)).expect(403);
    }
    await api.get('/api/admin/analytics').set(auth('forged.token.value')).expect(401);
  });
  test('sign-out revokes the token', async () => {
    const temp = await register('Temp', 'temp@test.dev');
    await api.post('/api/auth/logout').set(auth(temp.token)).expect(204);
    await api.get('/api/auth/me').set(auth(temp.token)).expect(401);
  });
  test('a disabled account loses access at once', async () => {
    const temp = await register('Blocked', 'blocked@test.dev');
    await api.patch(`/api/admin/users/${temp.user.id}`).set(auth(admin)).send({ disabled: true }).expect(200);
    await api.get('/api/auth/me').set(auth(temp.token)).expect(401);
  });
});

describe('visitors who are not signed in', () => {
  test('can browse the gallery, prices, offers and reviews, and send an enquiry', async () => {
    for (const p of ['portfolio', 'projects', 'promos', 'session-types', 'availability', 'reviews', 'packages']) await api.get(`/api/${p}`).expect(200);
    await api.post('/api/enquiries').send({}).expect(400); // reaches validation instead of being turned away
  });
  test('cannot book, pay, rate, comment or use negotiations and chat', async () => {
    for (const p of ['requests', 'bookings', 'chat/messages', 'my/enquiries']) await api.get(`/api/${p}`).expect(401);
    await api.post('/api/bookings').send({}).expect(401);
    await api.post('/api/bookings/1/pay').send({}).expect(401);
    await api.put('/api/projects/1/rating').send({ rating: 5 }).expect(401);
    await api.post('/api/projects/1/comments').send({ body: 'hi there' }).expect(401);
  });
  test('can load site settings and photo totals only', async () => {
    await api.get('/api/settings').expect(200);
    const res = await api.get('/api/portfolio/counts').expect(200);
    expect(Object.values(res.body).every(Number.isInteger)).toBe(true);
  });
});

describe('booking', () => {
  test('only one of two simultaneous requests gets a time', async () => {
    const slot = await addSlot(inDays(3));
    const results = await Promise.all([book(ada.token, slot), book(bo.token, slot)]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
  });
  test('a long session blocks overlapping times', async () => {
    const nine = await addSlot(inDays(5, 9));
    const one = await addSlot(inDays(5, 13));
    await book(ada.token, nine, longType.id).expect(201);
    await book(bo.token, one).expect(409);
    const open = (await api.get(`/api/availability?sessionTypeId=${type.id}`).set(auth(ada.token))).body.map((s) => s.id);
    expect(open).not.toContain(one);
  });
  test('cancelling frees the time; another customer cannot cancel it', async () => {
    const slot = await addSlot(inDays(7));
    const { body } = await book(ada.token, slot).expect(201);
    await api.post(`/api/bookings/${body.id}/cancel`).set(auth(bo.token)).expect(404);
    await api.post(`/api/bookings/${body.id}/cancel`).set(auth(ada.token)).expect(200);
    await book(bo.token, slot).expect(201);
  });
  test('owner can reschedule, and private notes stay private', async () => {
    const first = await addSlot(inDays(9));
    const second = await addSlot(inDays(10));
    const { body } = await book(ada.token, first).expect(201);
    await api.patch(`/api/admin/bookings/${body.id}`).set(auth(admin)).send({ slotId: second, status: 'confirmed', adminNotes: 'secret' }).expect(200);
    expect((await Slot.findByPk(first)).status).toBe('open');
    expect((await Slot.findByPk(second)).status).toBe('booked');
    const mine = (await api.get('/api/bookings').set(auth(ada.token))).body;
    expect(JSON.stringify(mine)).not.toContain('secret');
    await api.patch(`/api/admin/bookings/${body.id}`).set(auth(admin)).send({ status: 'completed' }).expect(400);
    await api.delete(`/api/admin/slots/${second}`).set(auth(admin)).expect(409);
    await api.delete(`/api/admin/bookings/${body.id}`).set(auth(admin)).expect(204);
    expect((await Slot.findByPk(second)).status).toBe('open');
  });
  test('a booking notifies the owner', async () => {
    const res = await api.get('/api/notifications').set(auth(admin)).expect(200);
    expect(res.body.items.some((n) => n.type === 'booking')).toBe(true);
  });
});

describe('reviews and comments', () => {
  let bookingId; let reviewId;
  beforeAll(async () => {
    const slot = await addSlot(inDays(12));
    bookingId = (await book(ada.token, slot)).body.id;
  });
  const post = (token) => api.post('/api/reviews').set(auth(token)).send({ bookingId, rating: 5, comment: 'A really lovely session.' });

  test('only completed work can be reviewed, once, by its customer', async () => {
    await post(ada.token).expect(403);
    const { Booking } = require('../src/models');
    await Booking.update({ startsAt: new Date(Date.now() - 86400000), status: 'completed' }, { where: { id: bookingId } });
    await post(bo.token).expect(403);
    reviewId = (await post(ada.token).expect(201)).body.id;
    await post(ada.token).expect(409);
  });
  test('reviews are hidden until approved; star ratings cannot be altered', async () => {
    expect((await api.get('/api/reviews').set(auth(bo.token))).body.count).toBe(0);
    await api.patch(`/api/admin/reviews/${reviewId}`).set(auth(admin)).send({ status: 'approved', rating: 1, ownerReply: 'Thank you!' }).expect(200);
    const pub = (await api.get('/api/reviews').set(auth(bo.token))).body;
    expect(pub).toMatchObject({ count: 1, average: 5 });
    expect(pub.reviews[0].author).toBe('Ada O.');
    expect(JSON.stringify(pub)).not.toContain('ada@test.dev');
  });
  test('project comments need approval', async () => {
    const item = await makeProject('Commented');
    const url2 = `/api/projects/${item.id}/comments`;
    const c = (await api.post(url2).set(auth(bo.token)).send({ body: 'Beautiful' }).expect(201)).body;
    expect((await api.get(url2).set(auth(ada.token))).body).toHaveLength(0);
    await api.patch(`/api/admin/comments/${c.id}`).set(auth(admin)).send({ status: 'approved' }).expect(200);
    expect((await api.get(url2).set(auth(ada.token))).body).toHaveLength(1);
    await api.delete(`/api/project-comments/${c.id}`).set(auth(ada.token)).expect(404);
  });
});

describe('projects', () => {
  test('a card carries every photo and video; one rating per client', async () => {
    const p = await makeProject('Wedding story');
    await api.post('/api/admin/portfolio').set(auth(admin)).send({ ProjectId: p.id, title: 'Film', altText: 'film', mediaType: 'video', url: 'https://example.com/v.mp4' }).expect(201);
    const card = (await api.get('/api/projects').set(auth(ada.token))).body.find((c) => c.id === p.id);
    expect(card).toMatchObject({ photos: 1, videos: 1 });
    const rate = (token, rating) => api.put(`/api/projects/${p.id}/rating`).set(auth(token)).send({ rating });
    await rate(ada.token, 2).expect(200);
    await rate(ada.token, 4).expect(200);
    await rate(bo.token, 5).expect(200);
    await rate(admin, 5).expect(403);
    await rate(ada.token, 9).expect(400);
    const detail = (await api.get(`/api/projects/${p.id}`).set(auth(ada.token))).body;
    expect(detail).toMatchObject({ ratingCount: 2, ratingAverage: 4.5, myRating: 4 });
    expect(detail.media).toHaveLength(2);
    expect(JSON.stringify(detail)).not.toContain('publicId');
  });
  test('hidden projects stay hidden, and deleting one removes its media', async () => {
    const p = await makeProject('Secret', { published: false });
    await api.get(`/api/projects/${p.id}`).set(auth(ada.token)).expect(404);
    expect((await api.get('/api/portfolio').set(auth(ada.token))).body.some((i) => i.ProjectId === p.id)).toBe(false);
    await api.delete(`/api/admin/projects/${p.id}`).set(auth(admin)).expect(204);
    const { PortfolioItem } = require('../src/models');
    expect(await PortfolioItem.count({ where: { ProjectId: p.id } })).toBe(0);
  });
});

describe('promotions', () => {
  test('only current, active offers are shown, and only the owner manages them', async () => {
    const add = (body) => api.post('/api/admin/promos').set(auth(admin)).send(body);
    await api.post('/api/admin/promos').set(auth(ada.token)).send({ title: 'x' }).expect(403);
    const live = (await add({ title: 'Live', offer: '10% off' }).expect(201)).body;
    await add({ title: 'Expired', endsOn: '2020-01-01' }).expect(201);
    await add({ title: 'Future', startsOn: '2099-01-01' }).expect(201);
    await add({ title: 'Off', active: false }).expect(201);
    await add({ title: 'Backwards', startsOn: '2030-02-01', endsOn: '2030-01-01' }).expect(400);
    expect((await api.get('/api/promos')).body.map((p) => p.title)).toEqual(['Live']);
    await api.patch(`/api/admin/promos/${live.id}`).set(auth(admin)).send({ title: 'Changed' }).expect(200);
    await api.delete(`/api/admin/promos/${live.id}`).set(auth(admin)).expect(204);
    expect((await api.get('/api/promos').set(auth(ada.token))).body).toHaveLength(0);
  });
});

describe('negotiated bookings', () => {
  const terms = (days, price, extra = {}) => ({ startsAt: inDays(days, 15), durationMinutes: 120, price, ...extra });
  const start = (token, proposal, extra = {}) => api.post('/api/requests').set(auth(token)).send({ title: 'Garden shoot', proposal, ...extra });
  const last = (r) => r.entries.filter((e) => e.isProposal).at(-1);

  test('counter-offers, then the accepted terms become the booking', async () => {
    let r = (await start(ada.token, terms(40, 50000)).expect(201)).body;
    const first = last(r).id;
    await api.post(`/api/requests/${r.id}/accept`).set(auth(ada.token)).send({ entryId: first }).expect(403); // own terms
    await api.post(`/api/requests/${r.id}/accept`).set(auth(bo.token)).send({ entryId: first }).expect(404);
    r = (await api.post(`/api/admin/requests/${r.id}/entries`).set(auth(admin)).send({ proposal: terms(41, 70000, { location: 'Ibadan', terms: '20 edited photos' }) }).expect(201)).body;
    await api.post(`/api/admin/requests/${r.id}/accept`).set(auth(admin)).send({ entryId: first }).expect(409); // out of date
    r = (await api.post(`/api/requests/${r.id}/accept`).set(auth(ada.token)).send({ entryId: last(r).id }).expect(200)).body;
    expect(r.status).toBe('agreed');
    const booking = (await api.get('/api/bookings').set(auth(ada.token))).body.find((b) => b.id === r.BookingId);
    expect(booking).toMatchObject({ price: 70000, status: 'confirmed', location: 'Ibadan', notes: '20 edited photos', sessionName: 'Garden shoot' });
    await api.post(`/api/requests/${r.id}/entries`).set(auth(ada.token)).send({ message: 'more' }).expect(409);
    // The owner can record a final change to what was agreed.
    const edited = await api.patch(`/api/admin/bookings/${booking.id}`).set(auth(admin)).send({ price: 65000, durationMinutes: 180 }).expect(200);
    expect(edited.body).toMatchObject({ price: 65000, durationMinutes: 180 });
    const told = async () => (await api.get('/api/notifications').set(auth(ada.token))).body.items.filter((n) => n.title === 'Your booking details were updated').length;
    expect(await told()).toBe(1);
    await api.patch(`/api/admin/bookings/${booking.id}`).set(auth(admin)).send({ adminNotes: 'private' }).expect(200);
    expect(await told()).toBe(1);
  });

  test('changing a fixed booking frees its old time and keeps one booking', async () => {
    const slot = await addSlot(inDays(50));
    const booking = (await book(ada.token, slot).expect(201)).body;
    const r = (await start(ada.token, terms(51, null), { bookingId: booking.id }).expect(201)).body;
    await api.post(`/api/admin/requests/${r.id}/accept`).set(auth(admin)).send({ entryId: last(r).id }).expect(400); // no price yet
    const counter = (await api.post(`/api/admin/requests/${r.id}/entries`).set(auth(admin)).send({ proposal: terms(51, 120) })).body;
    const done = (await api.post(`/api/requests/${r.id}/accept`).set(auth(ada.token)).send({ entryId: last(counter).id }).expect(200)).body;
    expect(done.BookingId).toBe(booking.id);
    expect((await Slot.findByPk(slot)).status).toBe('open');
  });

  test('the photographer can offer a new price, which only the customer can accept', async () => {
    const slot = await addSlot(inDays(55));
    const booking = (await book(ada.token, slot).expect(201)).body;
    const offer = { title: 'New price', bookingId: booking.id, proposal: { startsAt: booking.startsAt, durationMinutes: booking.durationMinutes, price: 90 } };
    await api.post('/api/admin/requests').set(auth(admin)).send({ ...offer, bookingId: null }).expect(400);
    await api.post('/api/admin/requests').set(auth(admin)).send({ ...offer, proposal: { ...offer.proposal, price: null } }).expect(400);
    await api.post('/api/requests').set(auth(bo.token)).send(offer).expect(400); // someone else's booking
    const r = (await api.post('/api/admin/requests').set(auth(admin)).send(offer).expect(201)).body;
    expect(r).toMatchObject({ waitingOn: 'customer', UserId: ada.user.id });
    await api.post(`/api/admin/requests/${r.id}/accept`).set(auth(admin)).send({ entryId: last(r).id }).expect(403);
    expect((await api.get('/api/bookings').set(auth(ada.token))).body.find((b) => b.id === booking.id).price).toBe(booking.price); // unchanged until agreed
    await api.post(`/api/requests/${r.id}/accept`).set(auth(ada.token)).send({ entryId: last(r).id }).expect(200);
    expect((await api.get('/api/bookings').set(auth(ada.token))).body.find((b) => b.id === booking.id).price).toBe(90);
    expect((await Slot.findByPk(slot)).status).toBe('booked'); // same time, so it stays taken
  });

  test('agreed terms cannot double-book the studio', async () => {
    const a = (await start(ada.token, terms(60, 100)).expect(201)).body;
    const b = (await start(bo.token, terms(60, 100)).expect(201)).body;
    const results = await Promise.all([a, b].map((r) => api.post(`/api/admin/requests/${r.id}/accept`).set(auth(admin)).send({ entryId: last(r).id })));
    expect(results.map((x) => x.status).sort()).toEqual([200, 409]);
  });

  test('past dates are refused and either side can close', async () => {
    await start(ada.token, terms(-2, 100)).expect(400);
    const r = (await start(bo.token, terms(70, 100)).expect(201)).body;
    expect((await api.post(`/api/requests/${r.id}/withdraw`).set(auth(bo.token)).expect(200)).body.status).toBe('withdrawn');
    await api.post(`/api/admin/requests/${r.id}/decline`).set(auth(admin)).send({}).expect(409);
  });
});

describe('upgrading an earlier database', () => {
  test('wraps loose media into projects once, keeping old comments', async () => {
    const { PortfolioItem, Project, ProjectComment } = require('../src/models');
    const upgrade = require('../src/services/upgrade');
    const q = db.getQueryInterface();
    await q.createTable('Comments', {
      id: { type: require('sequelize').DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
      body: require('sequelize').DataTypes.TEXT, status: require('sequelize').DataTypes.STRING, editedByStudio: require('sequelize').DataTypes.BOOLEAN,
      UserId: require('sequelize').DataTypes.INTEGER, PortfolioItemId: require('sequelize').DataTypes.INTEGER, createdAt: require('sequelize').DataTypes.DATE,
    });
    const item = await PortfolioItem.create({ title: 'Old photo', altText: 'x', category: 'Events', url: 'https://example.com/o.jpg' });
    await q.bulkInsert('Comments', [{ body: 'From before', status: 'approved', editedByStudio: false, UserId: ada.user.id, PortfolioItemId: item.id, createdAt: new Date() }]);
    expect((await upgrade()).wrapped).toBe(1);
    expect((await upgrade()).wrapped).toBe(0);
    await item.reload();
    expect((await Project.findByPk(item.ProjectId)).title).toBe('Old photo');
    expect(await ProjectComment.count({ where: { ProjectId: item.ProjectId, body: 'From before' } })).toBe(1);
    await q.dropTable('Comments');
  });
});

describe('portfolio and media', () => {
  test('hides unpublished work and rejects unsafe addresses', async () => {
    const home = await makeProject('Holder');
    const base = { ProjectId: home.id, title: 'Draft', category: 'Events', altText: 'x', mediaType: 'image', published: false };
    await api.post('/api/admin/portfolio').set(auth(admin)).send({ ...base, url: 'javascript:alert(1)' }).expect(400);
    await api.post('/api/admin/portfolio').set(auth(admin)).send({ ...base, url: '//evil.example/x.jpg' }).expect(400);
    const item = (await api.post('/api/admin/portfolio').set(auth(admin)).send({ ...base, url: 'https://example.com/d.jpg' }).expect(201)).body;
    expect((await api.get('/api/portfolio').set(auth(ada.token))).body.map((i) => i.id)).not.toContain(item.id);
    await api.patch(`/api/admin/portfolio/${item.id}`).set(auth(admin)).send({ title: 'Renamed' }).expect(200);
    await api.delete(`/api/admin/portfolio/${item.id}`).set(auth(admin)).expect(204);
  });
  test('signs uploads without exposing the secret and verifies the result', async () => {
    const res = await api.post('/api/admin/media/sign').set(auth(admin)).send({ resourceType: 'image' }).expect(200);
    expect(res.body.fields.signature).toBeTruthy();
    expect(JSON.stringify(res.body)).not.toContain('"secret"');
    const publicId = res.body.fields.public_id;
    const home = await makeProject('Uploads');
    const signature = media.cloudinary.utils.api_sign_request({ public_id: publicId, version: 12 }, 'secret');
    const send = (sig) => api.post('/api/admin/portfolio').set(auth(admin))
      .send({ ProjectId: home.id, title: 'Up', altText: 'x', mediaType: 'image', upload: { publicId, version: 12, signature: sig, format: 'jpg' } });
    await send('0'.repeat(40)).expect(400);
    const ok = await send(signature).expect(201);
    expect(ok.body.url).toContain(`/demo/image/upload/v12/${publicId}.jpg`);
  });
});

describe('enquiries, settings and analytics', () => {
  test('validates, stores, and lets the owner reply', async () => {
    const data = { name: 'Ada Obi', email: 'ada@test.dev', subject: 'Prices', message: 'What do you charge for events?' };
    await api.post('/api/enquiries').set(auth(ada.token)).send({ ...data, email: 'bad' }).expect(400);
    await api.post('/api/enquiries').set(auth(ada.token)).send(data).expect(201);
    const list = (await api.get('/api/admin/enquiries').set(auth(admin))).body;
    const reply = await api.post(`/api/admin/enquiries/${list[0].id}/replies`).set(auth(admin)).send({ body: 'Here are our prices.' }).expect(201);
    expect(reply.body).toMatchObject({ emailed: false, visibleInAccount: true });
    const mine = (await api.get('/api/my/enquiries').set(auth(ada.token))).body;
    expect(mine[0].replies[0].body).toBe('Here are our prices.');
    expect((await api.get('/api/my/enquiries').set(auth(bo.token))).body).toHaveLength(0);
  });
  test('owner edits site content; unknown keys are refused', async () => {
    await api.put('/api/admin/settings').set(auth(admin)).send({ studioName: 'New Name' }).expect(200);
    expect((await api.get('/api/settings')).body.studioName).toBe('New Name');
    await api.put('/api/admin/settings').set(auth(admin)).send({ jwtSecret: 'x' }).expect(400);
  });
  test('counts page views without storing IP addresses', async () => {
    await api.post('/api/analytics/view').send({ path: '/portfolio' }).expect(204);
    const res = await api.get('/api/admin/analytics?days=7').set(auth(admin)).expect(200);
    expect(res.body.totals.views).toBe(1);
    expect(res.body.series).toHaveLength(7);
  });
});

describe('live chat', () => {
  const open = (token) => new Promise((resolve, reject) => {
    const s = connect(url, { auth: { token }, transports: ['websocket'], reconnection: false });
    s.once('connect', () => resolve(s));
    s.once('connect_error', reject);
  });

  test('rejects anonymous sockets', async () => {
    await expect(open('bad')).rejects.toThrow('unauthorized');
  });
  test('delivers to the right people only', async () => {
    const [o, a, b] = await Promise.all([open(admin), open(ada.token), open(bo.token)]);
    const leaked = jest.fn();
    b.on('chat:message', leaked);
    const received = new Promise((r) => o.once('chat:message', r));
    // A forged customerId from a customer must be ignored.
    const ack = await a.emitWithAck('chat:send', { body: 'Hello', customerId: bo.user.id });
    expect(ack.data.customerId).toBe(ada.user.id);
    expect((await received).body).toBe('Hello');
    const back = new Promise((r) => a.once('chat:message', r));
    await o.emitWithAck('chat:send', { body: 'Hi Ada', customerId: ada.user.id });
    expect((await back).fromAdmin).toBe(true);
    await new Promise((r) => setTimeout(r, 100));
    expect(leaked).not.toHaveBeenCalled();
    const removed = new Promise((r) => a.once('chat:deleted', r));
    await api.delete(`/api/admin/messages/${ack.data.id}`).set(auth(admin)).expect(204);
    expect((await removed).id).toBe(ack.data.id);
    [o, a, b].forEach((s) => s.close());
  });
});

describe('price list, payments and invoices', () => {
  const env = require('../src/config/env');
  const crypto = require('crypto');
  const { loadPriceList } = require('../src/services/priceList');
  let list;
  const pkg = (name) => list.packages.find((p) => p.name === name);
  const extra = (name) => list.addOns.find((a) => a.name === name);
  const bookPackage = async (token, name, day, addOns = []) => {
    const slotId = await addSlot(inDays(day, 10));
    return api.post('/api/bookings').set(auth(token)).send({ slotId, sessionTypeId: pkg(name).id, addOns });
  };

  beforeAll(async () => {
    await loadPriceList();
    list = (await api.get('/api/packages').expect(200)).body;
  });

  test('loads the whole price list once and never overwrites the owner\'s edits', async () => {
    expect(list.depositPercent).toBe(50);
    expect(pkg('Mini Portrait').price).toBe(15000);
    expect(pkg('Luxury Portrait').price).toBe(60000);
    expect(pkg('Graduation Photoshoot - Premium').price).toBe(50000);
    expect(pkg('Solo Outdoor Session')).toMatchObject({ pricing: 'range', price: 25000, priceMax: 60000 });
    expect(pkg('Wedding Coverage')).toMatchObject({ pricing: 'from', price: 150000 });
    expect(list.addOns.map((a) => a.name)).toEqual(expect.arrayContaining(['Extra edited photo', 'Photo prints', 'Photo album']));
    await api.patch(`/api/admin/session-types/${pkg('Mini Portrait').id}`).set(auth(admin)).send({ price: 16000 }).expect(200);
    expect(await loadPriceList()).toBe(0);
    expect((await api.get('/api/packages')).body.packages.find((p) => p.name === 'Mini Portrait').price).toBe(16000);
    await api.patch(`/api/admin/session-types/${pkg('Mini Portrait').id}`).set(auth(admin)).send({ price: 15000 }).expect(200);
  });

  test('prices a package and its extras on the server, and refuses to book an estimate outright', async () => {
    const photos = extra('Extra edited photo');
    const res = await bookPackage(ada.token, 'Classic Portrait', 70, [{ id: photos.id, qty: 4 }]).then((r) => { expect(r.status).toBe(201); return r.body; });
    expect(res.price).toBe(25000 + 4 * 3000);
    expect(res.depositPercent).toBe(50);
    expect(JSON.parse(res.lineItems).map((l) => l.label)).toEqual(['Classic Portrait', 'Extra edited photo']);
    const slotId = await addSlot(inDays(71, 10));
    await api.post('/api/bookings').set(auth(ada.token)).send({ slotId, sessionTypeId: pkg('Solo Outdoor Session').id }).expect(400);
    await api.post('/api/bookings').set(auth(ada.token)).send({ slotId, sessionTypeId: pkg('Classic Portrait').id, addOns: [{ id: photos.id }, { id: photos.id }] }).expect(400);
  });

  test('shows an invoice only to its owner and the studio, with lines that add up', async () => {
    const booking = (await bookPackage(ada.token, 'Premium Portrait', 72, [{ id: extra('Additional 30 minutes').id, qty: 1 }])).body;
    expect(booking.durationMinutes).toBe(90);
    const inv = (await api.get(`/api/bookings/${booking.id}/invoice`).set(auth(ada.token)).expect(200)).body;
    expect(inv.number).toBe(`INV-${booking.reference.slice(3)}`);
    expect(inv.lines.reduce((s, l) => s + l.amount, 0)).toBe(inv.total);
    expect(inv).toMatchObject({ total: 50000, deposit: 25000, depositDue: 25000, balance: 50000, state: 'unpaid' });
    await api.get(`/api/bookings/${booking.id}/invoice`).set(auth(bo.token)).expect(404);
    await api.get(`/api/bookings/${booking.id}/invoice`).expect(401);
    await api.get(`/api/admin/bookings/${booking.id}/invoice`).set(auth(admin)).expect(200);
  });

  test('bank transfer: reported by the client, confirmed by the owner, deposit secures the date, balance settles it', async () => {
    const booking = (await bookPackage(ada.token, 'Classic Portrait', 73)).body;
    expect(booking.status).toBe('pending');
    const pay = (kind, extraBody = {}) => api.post(`/api/bookings/${booking.id}/pay`).set(auth(ada.token)).send({ kind, method: 'transfer', payerNote: 'Ada Obi, GTB', ...extraBody });
    await pay('deposit').expect(400); // no bank details yet
    await api.put('/api/admin/settings').set(auth(admin)).send({ bankName: 'Test Bank', accountName: 'Fun Photography', accountNumber: '0123456789' }).expect(200);
    expect(JSON.stringify((await api.get('/api/settings')).body)).not.toContain('0123456789');
    await pay('deposit', { payerNote: '' }).expect(400);
    const first = (await pay('deposit').expect(201)).body;
    expect(first.bank.accountNumber).toBe('0123456789');
    expect(first.payment.amount).toBe(12500); // half of 25,000
    await pay('deposit').expect(409); // already reported
    await api.post(`/api/admin/payments/${first.payment.id}/confirm`).set(auth(bo.token)).expect(403);
    await api.post(`/api/admin/payments/${first.payment.id}/confirm`).set(auth(admin)).expect(200);
    await api.post(`/api/admin/payments/${first.payment.id}/confirm`).set(auth(admin)).expect(409);
    let inv = (await api.get(`/api/bookings/${booking.id}/invoice`).set(auth(ada.token))).body;
    expect(inv).toMatchObject({ paid: 12500, status: 'deposit_paid', state: 'part paid', balance: 12500, depositDue: 0 });
    expect((await api.get('/api/bookings').set(auth(ada.token))).body.find((b) => b.id === booking.id)).toMatchObject({ status: 'confirmed' });
    await pay('deposit').expect(400); // deposit already paid
    const second = (await pay('balance').expect(201)).body;
    expect(second.payment.amount).toBe(12500);
    await api.post(`/api/admin/payments/${second.payment.id}/reject`).set(auth(admin)).send({ note: 'Not in the account' }).expect(200);
    const third = (await pay('balance').expect(201)).body;
    await api.post(`/api/admin/payments/${third.payment.id}/confirm`).set(auth(admin)).expect(200);
    inv = (await api.get(`/api/bookings/${booking.id}/invoice`).set(auth(ada.token))).body;
    expect(inv).toMatchObject({ status: 'paid', state: 'paid', balance: 0, howToPay: null });
    expect(inv.payments.map((p) => p.status)).toEqual(['paid', 'rejected', 'paid']);
  });

  test('the owner can record cash and a change of price keeps the invoice honest', async () => {
    const booking = (await bookPackage(bo.token, 'Mini Portrait', 74)).body;
    await api.post(`/api/admin/bookings/${booking.id}/payments`).set(auth(admin)).send({ amount: 5000, method: 'cash', kind: 'deposit' }).expect(201);
    await api.patch(`/api/admin/bookings/${booking.id}`).set(auth(admin)).send({ price: 12000 }).expect(200);
    const inv = (await api.get(`/api/bookings/${booking.id}/invoice`).set(auth(bo.token))).body;
    expect(inv.total).toBe(12000);
    expect(inv.lines.at(-1)).toMatchObject({ label: 'Agreed discount', amount: -3000 });
    expect(inv.lines.reduce((s, l) => s + l.amount, 0)).toBe(12000);
    expect(inv).toMatchObject({ paid: 5000, balance: 7000 });
    expect((await api.get('/api/admin/payments').set(auth(admin))).body[0]).toMatchObject({ method: 'cash', status: 'paid' });
  });

  test('a negotiated price becomes the invoice total, with the package as its starting point', async () => {
    const outdoor = pkg('Couple Outdoor Session');
    const req = (await api.post('/api/requests').set(auth(ada.token)).send({
      title: 'Couple Outdoor Session', sessionTypeId: outdoor.id,
      proposal: { startsAt: inDays(80, 11), durationMinutes: 120, price: 40000, currency: 'NGN', location: 'Bower Tower', terms: '10 edited photos' },
    }).expect(201)).body;
    expect(JSON.parse(req.items)[0]).toMatchObject({ label: 'Couple Outdoor Session', estimate: true });
    const offer = req.entries.at(-1);
    const counter = (await api.post(`/api/admin/requests/${req.id}/entries`).set(auth(admin)).send({ message: 'Meet in the middle', proposal: { startsAt: inDays(80, 11), durationMinutes: 120, price: 45000, currency: 'NGN', location: 'Bower Tower', terms: '10 edited photos' } }).expect(201)).body;
    const deal = counter.entries.at(-1);
    await api.post(`/api/requests/${req.id}/accept`).set(auth(ada.token)).send({ entryId: offer.id }).expect(409); // stale terms
    const done = (await api.post(`/api/requests/${req.id}/accept`).set(auth(ada.token)).send({ entryId: deal.id }).expect(200)).body;
    expect(done.status).toBe('agreed');
    const inv = (await api.get(`/api/bookings/${done.BookingId}/invoice`).set(auth(ada.token)).expect(200)).body;
    expect(inv).toMatchObject({ total: 45000, deposit: 22500, depositPercent: 50 });
    expect(inv.lines.reduce((s, l) => s + l.amount, 0)).toBe(45000);
  });

  describe('online payment with Paystack', () => {
    const realFetch = global.fetch;
    afterEach(() => { global.fetch = realFetch; env.paystackSecret = ''; });
    const pay = (booking) => api.post(`/api/bookings/${booking.id}/pay`).set(auth(ada.token)).send({ kind: 'deposit', method: 'paystack' });

    test('is refused until Paystack is set up', async () => {
      const booking = (await bookPackage(ada.token, 'Mini Portrait', 81)).body;
      await pay(booking).expect(400);
      expect((await api.get('/api/packages')).body.payOnline).toBe(false);
    });

    test('only counts a payment Paystack confirms for the exact amount, and only once', async () => {
      env.paystackSecret = 'sk_test_secret';
      const booking = (await bookPackage(ada.token, 'Mini Portrait', 82)).body;
      global.fetch = async (url, opts) => {
        const body = JSON.parse(opts.body);
        expect(opts.headers.Authorization).toBe('Bearer sk_test_secret');
        expect(body.amount).toBe(750000); // 7,500 naira in kobo
        return { ok: true, json: async () => ({ status: true, data: { authorization_url: 'https://checkout.paystack.test/abc' } }) };
      };
      const started = (await pay(booking).expect(201)).body;
      expect(started.authorizationUrl).toMatch(/^https:\/\/checkout\.paystack/);
      const ref = started.payment.reference;

      // A mismatched amount is not accepted.
      global.fetch = async () => ({ ok: true, json: async () => ({ data: { status: 'success', amount: 100, currency: 'NGN' } }) });
      expect((await api.post('/api/payments/verify').set(auth(ada.token)).send({ reference: ref }).expect(200)).body.status).toBe('failed');

      global.fetch = async () => ({ ok: true, json: async () => ({ status: true, data: { authorization_url: 'https://checkout.paystack.test/def' } }) });
      const again = (await pay(booking).expect(201)).body;
      global.fetch = async () => ({ ok: true, json: async () => ({ data: { status: 'success', amount: 750000, currency: 'NGN' } }) });
      await api.post('/api/payments/verify').set(auth(bo.token)).send({ reference: again.payment.reference }).expect(404); // not their payment
      expect((await api.post('/api/payments/verify').set(auth(ada.token)).send({ reference: again.payment.reference }).expect(200)).body.status).toBe('paid');
      await api.post('/api/payments/verify').set(auth(ada.token)).send({ reference: again.payment.reference }).expect(200);
      const inv = (await api.get(`/api/bookings/${booking.id}/invoice`).set(auth(ada.token))).body;
      expect(inv.paid).toBe(7500);
      expect(inv.payments.filter((p) => p.status === 'paid')).toHaveLength(1);
    });

    test('the webhook needs a genuine signature', async () => {
      env.paystackSecret = 'sk_test_secret';
      const booking = (await bookPackage(ada.token, 'Mini Portrait', 83)).body;
      global.fetch = async () => ({ ok: true, json: async () => ({ status: true, data: { authorization_url: 'https://checkout.paystack.test/x' } }) });
      const { payment } = (await pay(booking).expect(201)).body;
      const raw = JSON.stringify({ event: 'charge.success', data: { reference: payment.reference } });
      const send = (sig) => api.post('/api/payments/paystack/webhook').set('Content-Type', 'application/json').set('x-paystack-signature', sig).send(raw);
      await send('0'.repeat(128)).expect(400);
      global.fetch = async () => ({ ok: true, json: async () => ({ data: { status: 'success', amount: 750000, currency: 'NGN' } }) });
      await send(crypto.createHmac('sha512', 'sk_test_secret').update(raw).digest('hex')).expect(200);
      expect((await api.get(`/api/bookings/${booking.id}/invoice`).set(auth(ada.token))).body.paid).toBe(7500);
    });
  });

  test('reviews: studio-entered testimonials are public, and the owner can ask a client for a review', async () => {
    await api.post('/api/admin/testimonials').set(auth(bo.token)).send({ name: 'X', comment: 'Lovely work indeed' }).expect(403);
    await api.post('/api/admin/testimonials').set(auth(admin)).send({ name: 'Chidi Okeke', comment: 'Wonderful graduation photos, very patient.', source: 'WhatsApp', session: 'Graduation' }).expect(201);
    const reviews = (await api.get('/api/reviews').expect(200)).body;
    expect(reviews.reviews.some((r) => r.author === 'Chidi O.' && r.source === 'WhatsApp')).toBe(true);
    const slotId = await addSlot(inDays(90, 10));
    const booking = (await api.post('/api/admin/bookings').set(auth(admin)).send({ slotId, sessionTypeId: pkg('Mini Portrait').id, userId: bo.user.id }).expect(201)).body;
    await api.post(`/api/admin/bookings/${booking.id}/review-request`).set(auth(admin)).expect(400); // not completed yet
  });
});

describe('seasonal packages', () => {
  test('Christmas packages are in season in December and January, and come back every year', async () => {
    const { packages } = (await api.get('/api/packages')).body;
    const xmas = packages.find((p) => p.name === 'Couple Photoshoot - Classic');
    expect(xmas.season).toBe('Christmas and Detty December');
    expect(xmas.seasonStart.slice(5)).toBe('12-01');
    expect(xmas.seasonEnd.slice(5)).toBe('01-10');
    expect(typeof xmas.inSeason).toBe('boolean');
    expect(packages.find((p) => p.name === 'Mini Portrait').inSeason).toBe(false);
    expect(packages.find((p) => p.name === 'Wedding Coverage').inSeason).toBe(false); // season named, no dates set yet
  });
});
