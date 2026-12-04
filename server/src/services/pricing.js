// Works out what a package plus extras costs. Prices always come from the database, never from the browser.
const { SessionType, AddOn } = require('../models');
const { HttpError } = require('../middleware/errors');

const isFixed = (row) => row.pricing === 'fixed';

// picks: [{ id, qty }]. Returns the lines, the total, the session length and whether the price is only an estimate
// (a range, a "from" price or something priced by quote), in which case it is settled by agreement.
async function quote(sessionTypeId, picks = [], transaction) {
  const type = await SessionType.findByPk(sessionTypeId, { transaction });
  if (!type || !type.active) throw new HttpError(400, 'That package is not available.');
  const items = [{ label: type.name, qty: 1, amount: type.price, estimate: !isFixed(type) }];
  let minutes = type.durationMinutes;
  const seen = new Set();
  for (const { id, qty } of picks) {
    if (seen.has(id)) throw new HttpError(400, 'An extra was chosen twice.');
    seen.add(id);
    const extra = await AddOn.findByPk(id, { transaction });
    if (!extra || !extra.active) throw new HttpError(400, 'One of the extras is not available.');
    const each = extra.pricing === 'quote' ? 0 : extra.price;
    items.push({ label: extra.name, qty, amount: each * qty, estimate: !isFixed(extra), unit: extra.unit });
    if (isFixed(extra)) minutes += extra.addsMinutes * qty;
  }
  return {
    type, items, minutes,
    total: items.reduce((sum, i) => sum + i.amount, 0),
    estimate: items.some((i) => i.estimate),
  };
}

const parseItems = (text) => { try { const v = JSON.parse(text || '[]'); return Array.isArray(v) ? v : []; } catch { return []; } };
const depositOf = (total, percent) => Math.min(total, Math.ceil((total * percent) / 100));

module.exports = { quote, parseItems, depositOf, isFixed };
