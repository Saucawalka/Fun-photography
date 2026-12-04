// Dates are shown in the visitor's own time zone, with the zone named where it matters.
const fmt = (options) => (value) => new Intl.DateTimeFormat(undefined, options).format(new Date(value));
export const formatDate = fmt({ day: 'numeric', month: 'short', year: 'numeric' });
export const formatLongDate = fmt({ weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
export const formatTime = fmt({ hour: 'numeric', minute: '2-digit' });
export const formatDateTime = fmt({ weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' });
export const timeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
export const money = (amount, currency) => {
  try { return new Intl.NumberFormat(undefined, { style: 'currency', currency, maximumFractionDigits: 0 }).format(amount); } catch { return `${currency} ${amount}`; }
};
export const duration = (m) => (m < 60 ? `${m} min` : `${Math.floor(m / 60)} hr${m % 60 ? ` ${m % 60} min` : ''}`);
export const dayKey = (value) => { const d = new Date(value); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

// The value a date-and-time input expects, in the reader's own time zone.
export const toLocalInput = (value) => {
  const d = new Date(value);
  return `${dayKey(d)}T${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};
export const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
// A calendar date with no time, such as a shoot date or an offer's last day.
export const formatDay = (day) => formatDate(`${day}T12:00:00`);

export function downloadIcs(booking, studio) {
  const stamp = (d) => new Date(d).toISOString().replace(/[-:]|\.\d{3}/g, '');
  const esc = (s) => String(s).replace(/[\\;,]/g, '\\$&').replace(/\r?\n/g, '\\n');
  const end = new Date(+new Date(booking.startsAt) + booking.durationMinutes * 60000);
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Studio booking//EN', 'BEGIN:VEVENT', `UID:${booking.reference}@studio`,
    `DTSTAMP:${stamp(Date.now())}`, `DTSTART:${stamp(booking.startsAt)}`, `DTEND:${stamp(end)}`, `SUMMARY:${esc(`${booking.sessionName} with ${studio}`)}`,
    `LOCATION:${esc(booking.location)}`, `DESCRIPTION:${esc(`Booking reference ${booking.reference}`)}`,
    `STATUS:${booking.status === 'confirmed' ? 'CONFIRMED' : 'TENTATIVE'}`, 'END:VEVENT', 'END:VCALENDAR'];
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([lines.join('\r\n')], { type: 'text/calendar' }));
  a.download = `${booking.reference}.ics`;
  a.click();
  URL.revokeObjectURL(a.href);
}
