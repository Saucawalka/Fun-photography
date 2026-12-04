// Optional sample content for local preview. Refuses to run in production or over existing work.
// It deliberately creates no customer reviews: testimonials should only come from real clients.
const env = require('../src/config/env');
const { db, PortfolioItem, SessionType, Slot } = require('../src/models');

(async () => {
  if (env.isProd) throw new Error('Demo content cannot be loaded in production.');
  await db.sync();
  if (await PortfolioItem.count()) throw new Error('The portfolio already has content; nothing was changed.');
  const sample = (n, title, category, extra = {}) => ({
    title: `Sample: ${title}`, category, altText: `Placeholder artwork standing in for a ${category.toLowerCase()} photograph`,
    description: 'Placeholder artwork. Replace it with your own work from the dashboard.',
    url: `/samples/frame-${n}.jpg`, mediaType: 'image', width: n % 3 === 0 ? 1200 : 1800, height: n % 3 === 0 ? 1500 : 1200, sortOrder: n, ...extra,
  });
  await PortfolioItem.bulkCreate([
    sample(1, 'First dance', 'Weddings', { featured: true }), sample(2, 'Window light', 'Portraits', { featured: true }),
    sample(3, 'Opening night', 'Events'), sample(4, 'The vows', 'Weddings', { featured: true }),
    sample(5, 'Studio sitting', 'Portraits', { featured: true }), sample(6, 'Keynote', 'Events'),
    sample(7, 'Golden hour', 'Weddings'),
    sample(8, 'Motion reel', 'Events', { mediaType: 'video', url: '/samples/reel.mp4', posterUrl: '/samples/frame-8.jpg', width: 1280, height: 720 }),
  ]);
  const types = await SessionType.bulkCreate([
    { name: 'Portrait session', description: 'Studio or outdoor portraits.', durationMinutes: 60, price: 80000, currency: 'NGN' },
    { name: 'Event coverage', description: 'Coverage of a private or corporate event.', durationMinutes: 240, price: 250000, currency: 'NGN' },
    { name: 'Wedding day', description: 'Full-day wedding coverage.', durationMinutes: 600, price: 750000, currency: 'NGN' },
  ]);
  const slots = [];
  for (let i = 2; i < 40; i += 1) {
    const d = new Date(Date.now() + i * 86400000);
    if (d.getUTCDay() === 0) continue;
    for (const hour of [9, 13]) {
      d.setUTCHours(hour, 0, 0, 0);
      slots.push({ startsAt: new Date(d) });
    }
  }
  await Slot.bulkCreate(slots, { ignoreDuplicates: true });
  console.log(`Loaded ${types.length} session types, ${slots.length} open times and 8 sample works.`);
  await db.close();
})().catch((err) => { console.error(err.message); process.exit(1); });
