// Loads the printed price list (packages and extras). Safe to run again. Also fills the booking policy if it is still the placeholder.
const { db, SessionType, AddOn, Setting } = require('../src/models');
const { addMissingColumns } = require('../src/config/migrate');
const { loadPriceList, bookingPolicy } = require('../src/data/priceList');
const { getSettings, saveSettings } = require('../src/services/settings');

(async () => {
  await db.sync();
  await addMissingColumns();
  const result = await loadPriceList({ SessionType, AddOn });
  const settings = await getSettings();
  if (settings.bookingPolicy.startsWith('Requests are held for you')) await saveSettings({ bookingPolicy });
  console.log(`Price list loaded: ${result.created} added, ${result.updated} updated.`);
  await db.close();
})().catch((err) => { console.error(err.message); process.exit(1); });
