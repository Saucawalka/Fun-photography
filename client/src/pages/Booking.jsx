import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api';
import { useApp } from '../lib/context';
import { useFetch, useMeta } from '../lib/hooks';
import { dayKey, downloadIcs, duration, formatDateTime, formatLongDate, formatTime, money, timeZone } from '../lib/format';
import { Alert, Empty, Field, Loaded, PageHead, useForm } from '../components/ui';

function Calendar({ days, selected, onSelect }) {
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

export default function Booking() {
  const { settings, user } = useApp();
  useMeta('Book a session', 'Choose a session type, pick an open date and time, and request your booking online.', settings.studioName);
  const types = useFetch('/session-types');
  const [typeId, setTypeId] = useState(null);
  const slots = useFetch(typeId ? `/availability?sessionTypeId=${typeId}` : null);
  const [day, setDay] = useState('');
  const [slot, setSlot] = useState(null);
  const [confirmed, setConfirmed] = useState(null);
  const doneRef = useRef(null);
  useEffect(() => { if (confirmed) doneRef.current?.focus(); }, [confirmed]);

  const form = useForm({ notes: '', phone: undefined }, async (v) => {
    try {
      const { data } = await api.post('/bookings', { slotId: slot.id, sessionTypeId: typeId, notes: v.notes, phone: v.phone ?? user.phone });
      setConfirmed(data);
    } catch (err) {
      if (err.response?.status === 409) { setSlot(null); slots.reload(); }
      throw err;
    }
  });

  if (confirmed) {
    return (
      <div className="wrap max-w-2xl pt-12">
        <div className="panel" ref={doneRef} tabIndex={-1}>
          <h1>Booking request received</h1>
          <p className="mt-3">Your time is held for you. The studio will confirm it, and you will see the update in your account.{confirmed.emailed && ` We also emailed the details to ${user.email}.`}</p>
          <dl className="my-5 grid grid-cols-[auto_1fr] gap-x-5 gap-y-2">
            <dt className="text-muted">Reference</dt><dd className="font-bold">{confirmed.reference}</dd>
            <dt className="text-muted">Session</dt><dd>{confirmed.sessionName}, {duration(confirmed.durationMinutes)}</dd>
            <dt className="text-muted">When</dt><dd>{formatDateTime(confirmed.startsAt)}</dd>
            <dt className="text-muted">Where</dt><dd>{confirmed.location}</dd>
            <dt className="text-muted">Price</dt><dd>{money(confirmed.price, confirmed.currency)}</dd>
            <dt className="text-muted">Status</dt><dd>Awaiting confirmation</dd>
          </dl>
          <div className="flex flex-wrap gap-3">
            <Link to="/account" className="btn-primary">View my bookings</Link>
            <button className="btn-quiet" onClick={() => downloadIcs(confirmed, settings.studioName)}>Add to calendar</button>
          </div>
        </div>
      </div>
    );
  }

  const byDay = {};
  for (const s of slots.data || []) (byDay[dayKey(s.startsAt)] ||= []).push(s);
  const chosenType = types.data?.find((t) => t.id === typeId);

  return (
    <>
      <PageHead title="Book a session">{settings.bookingPolicy}</PageHead>
      <div className="wrap space-y-6">
        <section className="panel" aria-labelledby="step1">
          <h2 id="step1" className="mb-4">1. Choose a session</h2>
          <Loaded state={types}>{(list) => (list.length ? (
            <fieldset className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <legend className="sr-only">Session type</legend>
              {list.map((t) => (
                <label key={t.id} className={`cursor-pointer rounded-lg border-2 p-4 has-focus-visible:outline-3 has-focus-visible:outline-amber ${typeId === t.id ? 'border-gold bg-mist/40' : 'border-line'}`}>
                  <input type="radio" name="type" className="sr-only" checked={typeId === t.id} onChange={() => { setTypeId(t.id); setDay(''); setSlot(null); }} />
                  <span className="block font-display text-lg font-semibold">{t.name}</span>
                  <span className="block text-muted">{t.description}</span>
                  <span className="mt-2 block"><strong>{money(t.price, t.currency)}</strong>, {duration(t.durationMinutes)}</span>
                </label>
              ))}
            </fieldset>
          ) : <Empty>Online booking is not open yet. <Link className="link" to="/enquiry">Send an enquiry</Link> instead.</Empty>)}</Loaded>
        </section>

        {typeId && (
          <section className="panel" aria-labelledby="step2">
            <h2 id="step2" className="mb-1">2. Pick a date and time</h2>
            <p className="mb-4 text-muted">Times are shown in your time zone ({timeZone()}).</p>
            <Loaded state={slots}>{() => (Object.keys(byDay).length ? (
              <div className="grid gap-8 md:grid-cols-[minmax(0,24rem)_1fr]">
                <Calendar key={typeId} days={byDay} selected={day} onSelect={(d) => { setDay(d); setSlot(null); }} />
                <div aria-live="polite">
                  {byDay[day] ? (
                    <>
                      <h3 className="mb-3">{formatLongDate(`${day}T12:00:00`)}</h3>
                      <div className="flex flex-wrap gap-2">
                        {byDay[day].map((s) => <button key={s.id} type="button" aria-pressed={slot?.id === s.id} onClick={() => setSlot(s)} className={`btn ${slot?.id === s.id ? 'bg-gold text-black' : 'border-line hover:border-gold'}`}>{formatTime(s.startsAt)}</button>)}
                      </div>
                    </>
                  ) : <p className="text-muted">Select a date to see its open times.</p>}
                </div>
              </div>
            ) : <Empty>No open dates for this session right now. <Link className="link" to="/enquiry">Ask about other dates</Link>.</Empty>)}</Loaded>
            {!slot && <div className="mt-3"><Alert>{form.error}</Alert></div>}
          </section>
        )}

        {slot && chosenType && (
          <section className="panel" aria-labelledby="step3">
            <h2 id="step3" className="mb-3">3. Confirm your request</h2>
            <p className="mb-4"><strong>{chosenType.name}</strong> on {formatDateTime(slot.startsAt)} for {money(chosenType.price, chosenType.currency)}.</p>
            {!user ? (
              <div className="flex flex-wrap items-center gap-3">
                <Link className="btn-primary" to="/login" state={{ from: '/booking' }}>Sign in to book</Link>
                <Link className="link" to="/register" state={{ from: '/booking' }}>Create an account</Link>
              </div>
            ) : user.role === 'admin' ? <p>To book for a customer, use <Link className="link" to="/admin/bookings">Dashboard, Bookings</Link>.</p> : (
              <form onSubmit={form.onSubmit} className="max-w-xl space-y-4">
                <Field label="Phone number (optional)" type="tel" autoComplete="tel" maxLength={40} {...form.bind('phone')} value={form.values.phone ?? user.phone} />
                <Field as="textarea" rows="4" label="Anything we should know? (optional)" maxLength={2000} {...form.bind('notes')} />
                <Alert>{form.error}</Alert>
                <button className="btn-primary" disabled={form.busy}>{form.busy ? 'Sending request…' : 'Request booking'}</button>
              </form>
            )}
          </section>
        )}
      </div>
    </>
  );
}
