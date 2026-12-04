// Helpers for the price list. The server works out the real price when a booking is made; these only show it.
import { money } from './format';

export const CATEGORY_ORDER = ['Portrait photography', 'Outdoor photography', 'Special shoots', 'Event photography'];

export const priceLabel = (p) => {
  if (p.pricing === 'quote') return 'Priced by quote';
  if (p.pricing === 'range' && p.priceMax) return `${money(p.price, p.currency)} to ${money(p.priceMax, p.currency)}`;
  if (p.pricing === 'from' || p.pricing === 'range') return `From ${money(p.price, p.currency)}`;
  return money(p.price, p.currency);
};

export const extraPriceLabel = (a) => (a.pricing === 'fixed' ? `${money(a.price, a.currency)}${a.unit ? ` ${a.unit}` : ''}` : `${priceLabel(a)}${a.unit ? ` ${a.unit}` : ''}`);

export const isFixed = (p) => p.pricing === 'fixed';
export const depositOf = (total, percent) => Math.min(total, Math.ceil((total * percent) / 100));

// Same sum the server does: the package plus each extra. An estimate means the price is settled by agreement.
export function quote(pkg, extras, picks) {
  const lines = [{ label: pkg.name, qty: 1, amount: pkg.price, estimate: !isFixed(pkg) }];
  let minutes = pkg.durationMinutes;
  for (const [id, qty] of Object.entries(picks)) {
    const extra = extras.find((e) => e.id === Number(id));
    if (!extra || !qty) continue;
    lines.push({ label: extra.name, qty, amount: (extra.pricing === 'quote' ? 0 : extra.price) * qty, estimate: !isFixed(extra) });
    if (isFixed(extra)) minutes += extra.addsMinutes * qty;
  }
  return { lines, minutes, total: lines.reduce((s, l) => s + l.amount, 0), estimate: lines.some((l) => l.estimate) };
}

// Groups packages into the sections of the price list. Tiers of one shoot (Basic, Classic, Premium) share a card.
export function sections(packages) {
  const byCategory = new Map();
  for (const p of packages) {
    if (!byCategory.has(p.category)) byCategory.set(p.category, []);
    byCategory.get(p.category).push(p);
  }
  const order = (c) => (CATEGORY_ORDER.includes(c) ? CATEGORY_ORDER.indexOf(c) : 99);
  return [...byCategory.entries()].sort((a, b) => order(a[0]) - order(b[0]) || a[0].localeCompare(b[0])).map(([category, list]) => {
    const cards = [];
    for (const p of list) {
      const family = p.family && cards.find((c) => c.family === p.family);
      if (family) family.tiers.push(p);
      else cards.push(p.family ? { family: p.family, tiers: [p], season: p.season, inSeason: p.inSeason } : { single: p });
    }
    return { category, cards, from: Math.min(...list.map((p) => p.price)) };
  });
}

export const seasonDates = (p) => {
  if (!p.seasonStart || !p.seasonEnd) return '';
  const f = (d) => new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' }).format(new Date(`${d}T12:00:00`));
  return `${f(p.seasonStart)} to ${f(p.seasonEnd)}`;
};

// A message the customer can send on WhatsApp, describing what they chose.
export const whatsappText = ({ pkg, lines, total, estimate, when, where }) => [
  'Hello, I would like to book a session with Fun Photography World.',
  pkg ? `Package: ${pkg.name} (${priceLabel(pkg)})` : '',
  lines && lines.length > 1 ? `Extras: ${lines.slice(1).map((l) => `${l.label}${l.qty > 1 ? ` x${l.qty}` : ''}`).join(', ')}` : '',
  pkg ? `Estimated total: ${money(total, pkg.currency)}${estimate ? ' (to be agreed)' : ''}` : '',
  when ? `Preferred date: ${when}` : '',
  where ? `Location: ${where}` : '',
].filter(Boolean).join('\n');
