const { Setting } = require('../models');

const { policy } = require('../data/priceList');

// Everything the owner can edit under Dashboard > Site content.
const defaults = {
  studioName: 'Fun Photography World',
  photographerName: 'Ishola Taiwo (Funex)',
  tagline: 'Capture, Create, Preserve. Photography in Ibadan and Lagos',
  heroHeading: 'Every moment, a story worth keeping',
  heroText: 'Portraits, babies, graduations, couples and weddings, in the studio or on location in Ibadan and Lagos.',
  categories: ['Portraits', 'Babies & Birthdays', 'Graduation & Milestones', 'Fashion & Beauty', 'Couples & Weddings', 'Events'],
  aboutHeading: 'Meet Funex',
  biography: 'Add your story in Dashboard > Site content.',
  portraitUrl: '',
  achievements: [],
  email: 'itaiwo707@gmail.com',
  phone: '+2349037076305',
  address: 'Ibadan, Oyo State. Shoots in Lagos and across Nigeria',
  instagram: 'https://www.instagram.com/fun_photography_world/',
  tiktok: 'https://www.tiktok.com/@fun_photography_world1',
  facebook: '',
  bookingLocation: 'To be agreed with the studio',
  bookingPolicy: policy,
  depositPercent: 50,
  bankName: '',
  accountName: '',
  accountNumber: '',
  seoDescription: 'Fun Photography World: portrait, baby, graduation, couple and wedding photography in Ibadan and Lagos. See prices and book online.',
};

// Sample wording from earlier versions. If one of these is still saved, the better default is used instead.
const OLD = {
  studioName: ['Your Studio Name'], photographerName: ['Your Name'], address: ['Your city'], email: ['hello@example.com'],
  tagline: ['Wedding, portrait and event photography'], heroHeading: ['Photographs you will keep coming back to'],
  heroText: ['Unhurried, attentive coverage of weddings, portraits and events.'],
  aboutHeading: ['About the photographer'],
  biography: ['Placeholder biography. Replace this in Dashboard > Site content with your own story: how you started, what you photograph and how you like to work.'],
  bookingPolicy: ['Requests are held for you until the studio confirms them. You can cancel from your account before the session starts.'],
  seoDescription: ['Portfolio, booking and client services for a professional photography studio.'],
};
const stale = (key, value) => (OLD[key] || []).includes(value) || (Array.isArray(value) && value.length === 1 && String(value[0]).startsWith('Placeholder'))
  || (key === 'categories' && JSON.stringify(value) === JSON.stringify(['Weddings', 'Portraits', 'Events']));

// Bank details are only given to the customer who is paying, never published with the other settings.
const PRIVATE = ['bankName', 'accountName', 'accountNumber'];

async function getSettings() {
  const rows = await Setting.findAll();
  const stored = Object.fromEntries(rows.filter((r) => r.key in defaults).map((r) => [r.key, JSON.parse(r.value)]).filter(([k, v]) => !stale(k, v)));
  return { ...defaults, ...stored };
}

async function saveSettings(patch) {
  for (const [key, value] of Object.entries(patch)) await Setting.upsert({ key, value: JSON.stringify(value) });
  return getSettings();
}

const publicSettings = async () => {
  const all = await getSettings();
  const open = Object.fromEntries(Object.entries(all).filter(([k]) => !PRIVATE.includes(k)));
  return { ...open, bankTransfer: PRIVATE.every((k) => all[k]) };
};

module.exports = { defaults, getSettings, saveSettings, publicSettings };
