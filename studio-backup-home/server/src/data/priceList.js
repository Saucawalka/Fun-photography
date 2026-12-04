// The Fun Photography World price list (NGN). Used by `npm run seed:packages` and the dashboard's
// "Load price list" button. Both are safe to run again: they update by name and never duplicate.
// Session lengths the printed list does not state are estimates. Edit them under Dashboard > Packages.
const P = (category, name, price, durationMinutes, features = [], extra = {}) => ({ category, name, price, durationMinutes, features, ...extra });

const portrait = [
  P('Portrait', 'Mini Portrait', 15000, 30, ['1 outfit', '3 edited pictures', '30-minute session', 'Simple setup'], { tier: 'Mini' }),
  P('Portrait', 'Classic Portrait', 25000, 45, ['1 outfit', '5 edited pictures', '45-minute session', 'Posing guidance'], { tier: 'Classic' }),
  P('Portrait', 'Premium Portrait', 40000, 60, ['2 outfits', '8 edited pictures', '1-hour session', 'Creative posing and 2 setups'], { tier: 'Premium' }),
  P('Portrait', 'Luxury Portrait', 60000, 120, ['3 outfits', '12 edited pictures', '1 to 2 hour session', 'Multiple setups', 'Priority editing'], { tier: 'Luxury' }),
];
const outdoor = [
  P('Outdoor', 'Solo Outdoor Session', 25000, 60, ['5 to 15 edited pictures', 'Price depends on how many pictures you want'], { priceType: 'range', priceMax: 60000, tier: 'Solo' }),
  P('Outdoor', 'Couple Outdoor Session', 35000, 60, ['5 to 15 edited pictures', 'Price depends on how many pictures you want'], { priceType: 'range', priceMax: 75000, tier: 'Couple' }),
  P('Outdoor', 'Creative Outdoor / Location Shoot', 50000, 120, ['Price depends on the location'], { priceType: 'from', tier: 'Creative' }),
];
const special = (group, tiers, mins) => tiers.map(([tier, price], i) => P('Special shoot', `${group} (${tier})`, price, mins[i], [], { groupName: group, tier }));
const specials = [
  ...special('Birthday Photoshoot', [['Basic', 25000], ['Classic', 40000], ['Premium', 60000]], [60, 90, 120]),
  ...special('Graduation Photoshoot', [['Mini', 20000], ['Classic', 35000], ['Premium', 50000]], [45, 60, 90]),
  ...special('Maternity Photoshoot', [['Basic', 35000], ['Classic', 50000], ['Premium', 75000]], [60, 90, 120]),
  ...special('Couple Photoshoot', [['Mini', 30000], ['Classic', 45000], ['Premium', 70000]], [45, 60, 90]),
  ...special('Family Photoshoot', [['Basic', 35000], ['Classic', 50000], ['Premium', 75000]], [60, 90, 120]),
];
const events = [
  P('Event', 'Small Event (up to 2 hours)', 45000, 120, ['Coverage up to 2 hours']),
  P('Event', 'Standard Event (up to 4 hours)', 80000, 240, ['Coverage up to 4 hours']),
  P('Event', 'Half-Day Coverage (up to 6 hours)', 120000, 360, ['Coverage up to 6 hours']),
  P('Event', 'Full-Day Coverage (up to 8 hours)', 180000, 480, ['Coverage up to 8 hours']),
  P('Event', 'Wedding Coverage', 150000, 600, ['Final price depends on the coverage you need'], { priceType: 'from' }),
];

const packages = [...portrait, ...outdoor, ...specials, ...events].map((p, i) => ({ currency: 'NGN', priceType: 'fixed', priceMax: 0, groupName: '', tier: '', description: '', sortOrder: i, ...p }));

const addOns = [
  { name: 'Extra edited photo', price: 3000, unit: 'per photo' },
  { name: 'Additional 30 minutes', price: 10000, unit: 'per 30 minutes' },
  { name: 'Extra outfit', price: 0, quoted: true, priceNote: '₦5,000 to ₦10,000' },
  { name: 'Express editing', price: 0, quoted: true, priceNote: '₦5,000 to ₦10,000' },
  { name: 'Advanced retouching', price: 0, quoted: true, priceNote: 'From ₦5,000 per photo' },
  { name: 'Photo print', price: 0, quoted: true, priceNote: 'Priced by size' },
  { name: 'Photo album', price: 0, quoted: true, priceNote: 'Priced by album type' },
].map((a, i) => ({ currency: 'NGN', description: '', priceNote: '', unit: '', quoted: false, sortOrder: i, ...a }));

const bookingPolicy = [
  '50% deposit is required to secure a date and the balance is paid before final pictures are delivered.',
  'Tell us at least 48 hours ahead to reschedule. Late arrival may shorten your session.',
  'Delivery takes 3 to 7 working days for portraits and 7 to 14 days for events.',
  'You choose from a proof gallery. Only the edited images in your package are included, and raw files are not.',
  'Transport fees may apply. Deposits are non-refundable.',
].join(' ');

async function loadPriceList({ SessionType, AddOn }) {
  let created = 0; let updated = 0;
  for (const [Model, rows] of [[SessionType, packages], [AddOn, addOns]]) {
    for (const row of rows) {
      const [item, isNew] = await Model.findOrCreate({ where: { name: row.name }, defaults: row });
      if (isNew) created += 1; else { await item.update(row); updated += 1; }
    }
  }
  return { created, updated };
}

module.exports = { packages, addOns, bookingPolicy, loadPriceList };
