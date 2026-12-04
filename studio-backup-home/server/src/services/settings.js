const { Setting } = require('../models');

// Everything the owner can edit under Dashboard > Site content.
const defaults = {
  studioName: 'Your Studio Name',
  photographerName: 'Your Name',
  tagline: 'Wedding, portrait and event photography',
  heroHeading: 'Photographs you will keep coming back to',
  heroText: 'Unhurried, attentive coverage of weddings, portraits and events.',
  categories: ['Weddings', 'Portraits', 'Events'],
  aboutHeading: 'About the photographer',
  biography: 'Placeholder biography. Replace this in Dashboard > Site content with your own story: how you started, what you photograph and how you like to work.',
  portraitUrl: '',
  achievements: ['Placeholder: add an award, exhibition or publication'],
  email: 'hello@example.com',
  phone: '',
  address: 'Your city',
  instagram: '',
  facebook: '',
  bookingLocation: 'To be agreed with the studio',
  bookingPolicy: 'Requests are held for you until the studio confirms them. You can cancel from your account before the session starts.',
  depositPercent: 50,
  bankName: '',
  bankAccountName: '',
  bankAccountNumber: '',
  invoiceNote: 'Thank you for choosing us. Balance is due before final pictures are delivered.',
  seoDescription: 'Portfolio, booking and client services for a professional photography studio.',
};

async function getSettings() {
  const rows = await Setting.findAll();
  const stored = Object.fromEntries(rows.filter((r) => r.key in defaults).map((r) => [r.key, JSON.parse(r.value)]));
  return { ...defaults, ...stored };
}

async function saveSettings(patch) {
  for (const [key, value] of Object.entries(patch)) await Setting.upsert({ key, value: JSON.stringify(value) });
  return getSettings();
}

module.exports = { defaults, getSettings, saveSettings };
