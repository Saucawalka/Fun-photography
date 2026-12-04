// Optional sample content for local preview. Refuses to run in production or over existing work.
// It deliberately creates no customer reviews: testimonials should only come from real clients.
const env = require('../src/config/env');
const { db, Project, PortfolioItem, SessionType, Slot } = require('../src/models');

(async () => {
  if (env.isProd) throw new Error('Demo content cannot be loaded in production.');
  await db.sync();
  if (await PortfolioItem.count()) throw new Error('The portfolio already has content; nothing was changed.');
  // Three sample projects, each holding several photos (one also has a video).
  const groups = [
    ['Sample project: A garden wedding', 'Weddings', [[1, 'First dance'], [4, 'The vows'], [7, 'Golden hour']]],
    ['Sample project: Studio portraits', 'Portraits', [[2, 'Window light'], [5, 'Studio sitting']]],
    ['Sample project: Launch night', 'Events', [[3, 'Opening night'], [6, 'Keynote']]],
  ];
  let works = 0;
  for (const [title, category, photos] of groups) {
    const project = await Project.create({ title, category, description: 'Placeholder artwork. Replace it with your own work from the dashboard.' });
    const items = photos.map(([n, name]) => ({
      ProjectId: project.id, title: `Sample: ${name}`, category, altText: `Placeholder artwork standing in for a ${category.toLowerCase()} photograph`,
      url: `/samples/frame-${n}.jpg`, mediaType: 'image', width: n % 3 === 0 ? 1200 : 1800, height: n % 3 === 0 ? 1500 : 1200, sortOrder: n,
      featured: [1, 2, 4, 5].includes(n),
    }));
    if (category === 'Events') {
      items.push({ ProjectId: project.id, title: 'Sample: Motion reel', category, altText: 'Placeholder video standing in for an event film',
        url: '/samples/reel.mp4', posterUrl: '/samples/frame-8.jpg', mediaType: 'video', width: 1280, height: 720, sortOrder: 8 });
    }
    await PortfolioItem.bulkCreate(items);
    works += items.length;
  }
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
  console.log(`Loaded ${types.length} session types, ${slots.length} open times and ${groups.length} sample projects (${works} photos and videos).`);
  await db.close();
})().catch((err) => { console.error(err.message); process.exit(1); });
