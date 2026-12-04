// The studio price list (from the printed price list), as data. It is loaded once on first start and can be
// edited afterwards in Dashboard > Packages. Durations for the special shoots and outdoor sessions are
// sensible defaults, because the price list does not state them: change them in the dashboard.
const A = 'Portrait photography';
const O = 'Outdoor photography';
const S = 'Special shoots';
const E = 'Event photography';

// Seasons repeat every year: once the end date has passed, the site moves them on to next year. Change the dates in Dashboard > Packages.
const CHRISTMAS = { seasonStart: '2026-12-01', seasonEnd: '2027-01-10' };

const portrait = (name, price, minutes, lines) => ({ name, category: A, price, durationMinutes: minutes, inclusions: lines.join('\n') });
const tiers = (family, category, season, list, dates = {}, minutes = [60, 90, 120]) => list.map(([tier, price], i) => ({
  name: `${family} - ${tier}`, family, tier, category, price, season, ...dates, durationMinutes: minutes[i] || 90,
  inclusions: 'Number of outfits, edited pictures and setups are agreed with the studio.',
}));

const packages = [
  portrait('Mini Portrait', 15000, 30, ['1 outfit', '3 edited pictures', '30-minute session', 'Simple setup']),
  portrait('Classic Portrait', 25000, 45, ['1 outfit', '5 edited pictures', '45-minute session', 'Posing guidance']),
  portrait('Premium Portrait', 40000, 60, ['2 outfits', '8 edited pictures', '1-hour session', 'Creative posing and 2 setups']),
  portrait('Luxury Portrait', 60000, 120, ['3 outfits', '12 edited pictures', '1 to 2 hour session', 'Multiple setups', 'Priority editing']),

  {
    name: 'Solo Outdoor Session', category: O, pricing: 'range', price: 25000, priceMax: 60000, durationMinutes: 120,
    inclusions: '5 to 15 edited pictures\nThe price depends on how many pictures you want',
  },
  {
    name: 'Couple Outdoor Session', category: O, pricing: 'range', price: 35000, priceMax: 75000, durationMinutes: 120,
    inclusions: '5 to 15 edited pictures\nThe price depends on how many pictures you want',
  },
  {
    name: 'Creative Outdoor / Location Shoot', category: O, pricing: 'from', price: 50000, durationMinutes: 180,
    inclusions: 'Styled concept shoot at a location of your choice\nThe price depends on the location',
  },

  ...tiers('Birthday Photoshoot', S, '', [['Basic', 25000], ['Classic', 40000], ['Premium', 60000]]),
  ...tiers('Graduation Photoshoot', S, 'Convocation season', [['Mini', 20000], ['Classic', 35000], ['Premium', 50000]]),
  ...tiers('Maternity Photoshoot', S, '', [['Basic', 35000], ['Classic', 50000], ['Premium', 75000]]),
  ...tiers('Couple Photoshoot', S, 'Christmas and Detty December', [['Mini', 30000], ['Classic', 45000], ['Premium', 70000]], CHRISTMAS),
  ...tiers('Family Photoshoot', S, 'Christmas and Detty December', [['Basic', 35000], ['Classic', 50000], ['Premium', 75000]], CHRISTMAS),

  { name: 'Small Event (up to 2 hours)', category: E, price: 45000, durationMinutes: 120, inclusions: 'Up to 2 hours of coverage' },
  { name: 'Standard Event (up to 4 hours)', category: E, price: 80000, durationMinutes: 240, inclusions: 'Up to 4 hours of coverage' },
  { name: 'Half-Day Coverage (up to 6 hours)', category: E, price: 120000, durationMinutes: 360, inclusions: 'Up to 6 hours of coverage' },
  { name: 'Full-Day Coverage (up to 8 hours)', category: E, price: 180000, durationMinutes: 480, inclusions: 'Up to 8 hours of coverage' },
  {
    name: 'Wedding Coverage', category: E, pricing: 'from', price: 150000, durationMinutes: 600, season: 'Wedding season',
    inclusions: 'Full wedding-day coverage\nThe final price depends on the hours, places and what you need',
  },
].map((p, i) => ({ pricing: 'fixed', family: '', tier: '', season: '', currency: 'NGN', sortOrder: i, ...p }));

const addOns = [
  { name: 'Extra edited photo', price: 3000, unit: 'per photo', description: 'More edited pictures than your package includes.' },
  { name: 'Extra outfit', pricing: 'range', price: 5000, priceMax: 10000, unit: 'per outfit', description: 'Another change of outfit during the session.' },
  { name: 'Additional 30 minutes', price: 10000, addsMinutes: 30, description: 'Extend the session by half an hour.' },
  { name: 'Express editing', pricing: 'range', price: 5000, priceMax: 10000, description: 'Your edited pictures delivered faster.' },
  { name: 'Advanced retouching', pricing: 'from', price: 5000, unit: 'per photo', description: 'Detailed skin, background and object retouching.' },
  { name: 'Photo prints', kind: 'print', pricing: 'quote', price: 0, description: 'Priced by size. Tell us the size and how many.' },
  { name: 'Photo album', kind: 'print', pricing: 'quote', price: 0, description: 'Priced by album type. Tell us the type and the pictures you want in it.' },
].map((a, i) => ({ kind: 'service', pricing: 'fixed', unit: '', addsMinutes: 0, currency: 'NGN', sortOrder: i, ...a }));

const policy = [
  'Booking fee: a 50% deposit is required to secure a date.',
  'Balance: must be paid before the final pictures are delivered.',
  'Rescheduling: tell us at least 48 hours in advance.',
  'Late arrival: session time may be shortened.',
  'Delivery: 3 to 7 working days for portraits, 7 to 14 days for events.',
  'Selection: choose your preferred images from a proof gallery.',
  'Edited images: only the number included in your package.',
  'Raw files: not included in standard packages.',
  'Transportation: additional transport fees may apply.',
  'Cancellation: deposits are non-refundable.',
].join('\n');

module.exports = { packages, addOns, policy };
