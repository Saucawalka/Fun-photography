import { useState } from 'react';
import { dayKey, formatLongDate } from '../lib/format';

export default function Calendar({ days, selected, onSelect }) {
  const keys = Object.keys(days).sort();
  const parse = (k) => new Date(`${k}T12:00:00`);
  const start = parse(selected || keys[0]);
  const [month, setMonth] = useState(new Date(start.getFullYear(), start.getMonth(), 1));
  const first = (month.getDay() + 6) % 7; // week starts Monday
  const count = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const monthKey = dayKey(month).slice(0, 7);
  const shift = (n) => setMonth(new Date(month.getFullYear(), month.getMonth() + n, 1));
  return (
    <div>
      <div className="mb-3 flex items-center justify-between">
        <button type="button" className="btn-quiet btn-sm" onClick={() => shift(-1)} disabled={monthKey <= keys[0].slice(0, 7)}>Earlier</button>
        <p aria-live="polite" className="font-display text-lg font-semibold">{month.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</p>
        <button type="button" className="btn-quiet btn-sm" onClick={() => shift(1)} disabled={monthKey >= keys.at(-1).slice(0, 7)}>Later</button>
      </div>
      <div aria-hidden="true" className="grid grid-cols-7 text-center text-sm text-muted">{['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map((d) => <span key={d}>{d}</span>)}</div>
      <div className="mt-1 grid grid-cols-7 gap-1">
        {Array.from({ length: first }, (_, i) => <span key={`b${i}`} />)}
        {Array.from({ length: count }, (_, i) => {
          const key = `${monthKey}-${String(i + 1).padStart(2, '0')}`;
          const open = Boolean(days[key]);
          return (
            <button key={key} type="button" disabled={!open} aria-pressed={selected === key} onClick={() => onSelect(key)}
              aria-label={`${formatLongDate(parse(key))}${open ? `, ${days[key].length} times available` : ', unavailable'}`}
              className={`aspect-square min-h-9 rounded-lg text-center ${selected === key ? 'bg-gold font-bold text-black' : open ? 'border-2 border-gold bg-paper font-bold text-gold hover:bg-mist' : '!cursor-default text-[#7d765f]'}`}>
              {i + 1}
            </button>
          );
        })}
      </div>
      <p className="mt-2 text-sm text-muted">Outlined dates have open times.</p>
    </div>
  );
}
