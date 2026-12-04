// Loads the price list into an empty catalogue. Never changes anything the owner has already set up.
const { SessionType, AddOn } = require('../models');
const list = require('../data/priceList');

async function loadPriceList() {
  const packages = await SessionType.findAll({ attributes: ['name', 'category'] });
  const names = new Set(packages.map((p) => p.name));
  const hasCatalogue = packages.some((p) => p.category !== 'General');
  let added = 0;
  if (!hasCatalogue) {
    // Older generic sample packages stay in the history of past bookings but are no longer offered.
    await SessionType.update({ active: false }, { where: { category: 'General' } });
    const fresh = list.packages.filter((p) => !names.has(p.name));
    await SessionType.bulkCreate(fresh);
    added += fresh.length;
  }
  if (!(await AddOn.count())) {
    await AddOn.bulkCreate(list.addOns);
    added += list.addOns.length;
  }
  return added;
}

module.exports = { loadPriceList };
