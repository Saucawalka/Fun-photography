import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api';
import { useFetch } from '../lib/hooks';
import { duration, formatDateTime, formatLongDate, formatTime, money, dayKey, timeZone } from '../lib/format';
import { Alert, ConfirmButton, Field, Loaded, useForm } from '../components/ui';
import { Action, Badge, EditModal, FilteredList, Title, useAdminList } from './shared';

const slotOptions = (slots, booking) => slots
  .filter((s) => s.status === 'open' && new Date(s.startsAt) > new Date() && (!s.SessionTypeId || s.SessionTypeId === booking?.SessionTypeId))
  .sort((a, b) => new Date(a.startsAt) - new Date(b.startsAt))
  .map((s) => [s.id, formatDateTime(s.startsAt)]);

function NewBooking({ onClose, onSaved }) {
  const users = useFetch('/admin/users');
  const types = useFetch('/admin/session-types');
  const slots = useFetch('/admin/slots');
  if (!users.data || !types.data || !slots.data) return null;
  const customers = users.data.filter((u) => !u.disabled);
  const active = types.data.filter((t) => t.active);
  return (
    <EditModal title="New booking" saveLabel="Create booking" onClose={onClose} initial={{ userId: '', sessionTypeId: '', slotId: '', notes: '' }}
      fields={[
        { name: 'userId', label: 'Customer', wide: true, required: true, hint: 'The customer needs an account first.', options: [['', 'Choose a customer'], ...customers.map((u) => [u.id, `${u.name} (${u.email})`])] },
        { name: 'sessionTypeId', label: 'Session type', wide: true, required: true, options: [['', 'Choose a type'], ...active.map((t) => [t.id, t.name])] },
        { name: 'slotId', label: 'Open time', wide: true, required: true, options: [['', 'Choose a time'], ...slots.data.filter((s) => s.status === 'open' && new Date(s.startsAt) > new Date()).reverse().map((s) => [s.id, formatDateTime(s.startsAt)])] },
        { name: 'notes', label: 'Notes', as: 'textarea', rows: 3 },
      ]}
      onSave={async (v) => { await api.post('/admin/bookings', { userId: Number(v.userId), sessionTypeId: Number(v.sessionTypeId), slotId: Number(v.slotId), notes: v.notes }); await onSaved(); }} />
  );
}

function EditBooking({ booking, onClose, onSaved }) {
  const slots = useFetch('/admin/slots');
  if (!slots.data) return null;
  return (
    <EditModal title={`Booking ${booking.reference}`} onClose={onClose}
      initial={{ status: booking.status, price: booking.price, slotId: '', location: booking.location, notes: booking.notes, adminNotes: booking.adminNotes }}
      fields={[
        { name: 'status', label: 'Status', options: STATUSES.map((s) => [s, s.replace('_', ' ')]) },
        { name: 'price', label: `Agreed total (${booking.currency})`, type: 'number', min: 0, hint: 'Changing this updates the invoice.' },
        { name: 'slotId', label: 'Reschedule', options: [['', 'Keep current time'], ...slotOptions(slots.data, booking)] },
        { name: 'location', label: 'Location', wide: true, maxLength: 200 },
        { name: 'notes', label: 'Customer notes (visible to the customer)', as: 'textarea', rows: 3 },
        { name: 'adminNotes', label: 'Private notes (only you see these)', as: 'textarea', rows: 3 },
      ]}
      onSave={async ({ slotId, price, ...v }) => { await api.patch(`/admin/bookings/${booking.id}`, { ...v, price: Number(price), ...(slotId && { slotId: Number(slotId) }) }); await onSaved(); }} />
  );
}

const STATUSES = ['pending', 'negotiating', 'awaiting_payment', 'confirmed', 'completed', 'cancelled'];

function Counter({ booking, onClose, onSaved }) {
  const open = booking.offers?.find((o) => o.status === 'open' && o.from === 'customer');
  return (
    <EditModal title={`Reply to ${booking.User.name}`} saveLabel="Send counter-offer" onClose={onClose} initial={{ amount: open?.amount || booking.listPrice, message: '' }}
      fields={[{ name: 'amount', label: `Your price (${booking.currency})`, type: 'number', min: 1, required: true, wide: true, hint: `Listed price ${money(booking.listPrice, booking.currency)}${open ? `. They offered ${money(open.amount, booking.currency)}.` : ''}` }, { name: 'message', label: 'Message (optional)', as: 'textarea', rows: 3 }]}
      onSave={async (v) => { await api.post(`/admin/bookings/${booking.id}/offers`, { action: 'counter', amount: Number(v.amount), message: v.message }); await onSaved(); }} />
  );
}

function RecordPayment({ booking, onClose, onSaved }) {
  return (
    <EditModal title="Record a payment" saveLabel="Record payment" onClose={onClose} initial={{ amount: Math.max(0, booking.price - booking.amountPaid), method: 'transfer', note: '' }}
      fields={[{ name: 'amount', label: `Amount (${booking.currency})`, type: 'number', min: 1, required: true }, { name: 'method', label: 'Received by', options: [['transfer', 'Bank transfer'], ['cash', 'Cash']] }, { name: 'note', label: 'Note', wide: true, maxLength: 200 }]}
      onSave={async (v) => { await api.post(`/admin/bookings/${booking.id}/payments`, { amount: Number(v.amount), method: v.method, note: v.note }); await onSaved(); }} />
  );
}

export function Bookings() {
  const state = useAdminList('/admin/bookings');
  const [editing, setEditing] = useState(null);
  const [adding, setAdding] = useState(false);
  const [countering, setCountering] = useState(null);
  const [paying, setPaying] = useState(null);
  const set = (b, status) => async () => { await api.patch(`/admin/bookings/${b.id}`, { status }); await state.reload(); };
  const respond = (b, action) => async () => { await api.post(`/admin/bookings/${b.id}/offers`, { action }); await state.reload(); };
  const review = (p, status) => async () => { await api.patch(`/admin/payments/${p.id}`, { status }); await state.reload(); };
  return (
    <>
      <Title action={<button className="btn-primary" onClick={() => setAdding(true)}>New booking</button>}>Bookings</Title>
      <Loaded state={state}>{(rows) => (
        <FilteredList rows={rows} statuses={STATUSES} match={(b) => `${b.reference} ${b.User.name} ${b.User.email} ${b.sessionName}`} empty="No bookings yet.">
          {(b) => {
            const open = b.offers.find((o) => o.status === 'open');
            const awaiting = b.payments.filter((p) => p.status === 'awaiting');
            return (
              <li key={b.id} className="panel">
                <div className="flex flex-wrap justify-between gap-2"><h2 className="!text-lg">{b.sessionName}: {b.User.name}</h2><span className="flex gap-2"><Badge value={b.status} />{b.status !== 'cancelled' && b.status !== 'negotiating' && <Badge value={b.paymentStatus} />}</span></div>
                <p>{formatDateTime(b.startsAt)}, {duration(b.durationMinutes)}</p>
                <p><strong>{money(b.price, b.currency)}</strong>{b.price !== b.listPrice && b.listPrice > 0 && <span className="text-muted"> (listed {money(b.listPrice, b.currency)})</span>}, paid {money(b.amountPaid, b.currency)}</p>
                <p className="break-words text-muted">{b.reference}, <a className="underline" href={`mailto:${b.User.email}`}>{b.User.email}</a>{b.User.phone && `, ${b.User.phone}`}</p>
                {b.addOns.length > 0 && <p className="mt-1 text-muted">Extras: {b.addOns.map((a) => `${a.qty > 1 ? `${a.qty} × ` : ''}${a.name}${a.quoted ? ` (${a.priceNote}, to quote)` : ''}`).join(', ')}</p>}
                {b.notes && <p className="mt-1 whitespace-pre-line">Notes: {b.notes}</p>}
                {b.adminNotes && <p className="mt-1 whitespace-pre-line text-muted">Private: {b.adminNotes}</p>}
                {b.offers.length > 0 && (
                  <ol className="mt-3 space-y-1 border-l-2 border-gold/50 pl-3">
                    {b.offers.map((o) => <li key={o.id}><strong>{o.from === 'studio' ? 'You' : 'Customer'}: {money(o.amount, b.currency)}</strong> <span className="text-muted">{o.status}{o.message && `. “${o.message}”`}</span></li>)}
                  </ol>
                )}
                {awaiting.map((p) => (
                  <div key={p.id} className="mt-3 flex flex-wrap items-center gap-2 rounded-lg bg-mist/40 p-3">
                    <span className="mr-auto">Transfer of <strong>{money(p.amount, b.currency)}</strong> reported: {p.note}</span>
                    <Action className="btn-primary btn-sm" run={review(p, 'successful')}>Confirm received</Action>
                    <ConfirmButton confirm="Confirm. Not received" onConfirm={review(p, 'failed')}>Not received</ConfirmButton>
                  </div>
                ))}
                <div className="mt-3 flex flex-wrap gap-2">
                  {b.status === 'negotiating' && open?.from === 'customer' && <Action className="btn-primary btn-sm" run={respond(b, 'accept')}>{`Accept ${money(open.amount, b.currency)}`}</Action>}
                  {b.status === 'negotiating' && <button className="btn-quiet btn-sm" onClick={() => setCountering(b)}>{open?.from === 'customer' ? 'Counter' : 'Propose a price'}</button>}
                  {b.status === 'negotiating' && open?.from === 'customer' && <ConfirmButton confirm="Confirm decline" onConfirm={respond(b, 'decline')}>Decline offer</ConfirmButton>}
                  {b.status === 'pending' && <Action className="btn-primary btn-sm" run={set(b, 'confirmed')}>Confirm</Action>}
                  {b.status === 'confirmed' && new Date(b.startsAt) <= new Date() && <Action className="btn-primary btn-sm" run={set(b, 'completed')}>Mark completed</Action>}
                  {!['negotiating', 'cancelled'].includes(b.status) && b.amountPaid < b.price && <button className="btn-quiet btn-sm" onClick={() => setPaying(b)}>Record payment</button>}
                  {!['negotiating', 'cancelled'].includes(b.status) && <Link className="btn-quiet btn-sm" to={`/invoice/${b.reference}`}>Invoice</Link>}
                  <button className="btn-quiet btn-sm" onClick={() => setEditing(b)}>Edit</button>
                  {['pending', 'negotiating', 'awaiting_payment', 'confirmed'].includes(b.status) && <ConfirmButton confirm="Confirm cancellation" onConfirm={set(b, 'cancelled')}>Cancel booking</ConfirmButton>}
                  <ConfirmButton onConfirm={async () => { await api.delete(`/admin/bookings/${b.id}`); await state.reload(); }}>Delete</ConfirmButton>
                </div>
              </li>
            );
          }}
        </FilteredList>
      )}</Loaded>
      {editing && <EditBooking booking={editing} onClose={() => setEditing(null)} onSaved={state.reload} />}
      {adding && <NewBooking onClose={() => setAdding(false)} onSaved={state.reload} />}
      {countering && <Counter booking={countering} onClose={() => setCountering(null)} onSaved={state.reload} />}
      {paying && <RecordPayment booking={paying} onClose={() => setPaying(null)} onSaved={state.reload} />}
    </>
  );
}


// Builds one date-time for every chosen weekday and time between two dates, in the owner's time zone.
export function buildTimes({ from, to, times, weekdays }) {
  const list = [];
  const clock = times.split(',').map((t) => t.trim()).filter(Boolean);
  if (!clock.length || clock.some((t) => !/^([01]?\d|2[0-3]):[0-5]\d$/.test(t))) throw new Error('Enter times like 09:00, 13:30.');
  for (let d = new Date(`${from}T12:00:00`); d <= new Date(`${to || from}T12:00:00`); d.setDate(d.getDate() + 1)) {
    if (!weekdays.includes(d.getDay())) continue;
    for (const t of clock) {
      const when = new Date(`${dayKey(d)}T${t.padStart(5, '0')}:00`);
      if (when > new Date()) list.push(when.toISOString());
    }
    if (list.length > 200) throw new Error('That is more than 200 times. Choose a shorter range.');
  }
  if (!list.length) throw new Error('No future times match those choices.');
  return list;
}

export function Availability() {
  const types = useAdminList('/admin/session-types');
  const slots = useAdminList('/admin/slots');
  const [slot, setSlot] = useState(null);
  const form = useForm({ from: '', to: '', times: '09:00, 13:00', weekdays: [1, 2, 3, 4, 5, 6], SessionTypeId: '' }, async (v) => {
    const { data } = await api.post('/admin/slots', { startsAt: buildTimes(v), SessionTypeId: v.SessionTypeId ? Number(v.SessionTypeId) : null });
    await slots.reload();
    return `Added ${data.created} time${data.created === 1 ? '' : 's'}.${data.skipped ? ` Skipped ${data.skipped} that already existed.` : ''}`;
  });
  const typeName = (id) => types.data?.find((t) => t.id === id)?.name || 'Any session';
  const typeOptions = [['', 'Any session type'], ...(types.data || []).map((t) => [t.id, t.name])];
  const days = {};
  for (const s of [...(slots.data || [])].reverse()) if (new Date(s.startsAt) > new Date()) (days[dayKey(s.startsAt)] ||= []).push(s);
  const toLocal = (v) => `${dayKey(v)}T${new Date(v).toTimeString().slice(0, 5)}`;

  return (
    <>
      <Title>Availability</Title>
      <p className="panel mb-8">Packages and prices are managed under <Link className="link" to="/admin/packages">Packages and prices</Link>. Times you open here can be limited to one package.</p>

      <form onSubmit={form.onSubmit} className="panel mb-8 grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2"><h2>Open new times</h2><p className="text-muted">Times use this device's time zone ({timeZone()}). Customers see them in their own.</p></div>
        <Field label="First date" type="date" required min={dayKey(new Date())} {...form.bind('from')} />
        <Field label="Last date (optional)" type="date" min={form.values.from || dayKey(new Date())} {...form.bind('to')} />
        <Field label="Start times, separated by commas" required {...form.bind('times')} />
        <Field label="Limit to session type" as="select" {...form.bind('SessionTypeId')}>{typeOptions.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Field>
        <fieldset className="sm:col-span-2">
          <legend className="font-semibold">Days of the week</legend>
          <div className="flex flex-wrap gap-x-4">
            {[[1, 'Mon'], [2, 'Tue'], [3, 'Wed'], [4, 'Thu'], [5, 'Fri'], [6, 'Sat'], [0, 'Sun']].map(([n, label]) => (
              <Field key={n} type="checkbox" label={label} checked={form.values.weekdays.includes(n)} onChange={(e) => form.setValues((v) => ({ ...v, weekdays: e.target.checked ? [...v.weekdays, n] : v.weekdays.filter((x) => x !== n) }))} />
            ))}
          </div>
        </fieldset>
        <div className="space-y-3 sm:col-span-2"><Alert>{form.error}</Alert><Alert tone="ok">{form.done}</Alert><button className="btn-primary" disabled={form.busy}>Add times</button></div>
      </form>

      <h2 className="mb-1">Upcoming times</h2>
      <p className="mb-3 text-muted">A session also blocks any open time it overlaps.</p>
      <Loaded state={slots}>{() => (Object.keys(days).length ? (
        <ul className="space-y-3">
          {Object.entries(days).map(([key, list]) => (
            <li key={key} className="panel !p-4">
              <h3 className="!text-lg">{formatLongDate(`${key}T12:00:00`)}</h3>
              <ul>
                {list.map((s) => (
                  <li key={s.id} className="flex flex-wrap items-center gap-2 border-t border-line py-2">
                    <strong className="w-20">{formatTime(s.startsAt)}</strong><Badge value={s.status} /><span className="mr-auto text-muted">{typeName(s.SessionTypeId)}</span>
                    {s.status !== 'booked' && (
                      <>
                        <Action run={async () => { await api.patch(`/admin/slots/${s.id}`, { status: s.status === 'open' ? 'blocked' : 'open' }); await slots.reload(); }}>{s.status === 'open' ? 'Block' : 'Reopen'}</Action>
                        <button className="btn-quiet btn-sm" onClick={() => setSlot(s)}>Edit</button>
                        <ConfirmButton onConfirm={async () => { await api.delete(`/admin/slots/${s.id}`); await slots.reload(); }}>Delete</ConfirmButton>
                      </>
                    )}
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      ) : <p className="panel text-muted">No upcoming times. Add some above.</p>)}</Loaded>

      {slot && (
        <EditModal title="Edit time" onClose={() => setSlot(null)} initial={{ startsAt: toLocal(slot.startsAt), SessionTypeId: slot.SessionTypeId || '' }}
          fields={[{ name: 'startsAt', label: 'Starts', type: 'datetime-local', required: true, wide: true }, { name: 'SessionTypeId', label: 'Session type', options: typeOptions, wide: true }]}
          onSave={async (v) => { await api.patch(`/admin/slots/${slot.id}`, { startsAt: new Date(v.startsAt).toISOString(), SessionTypeId: v.SessionTypeId ? Number(v.SessionTypeId) : null }); await slots.reload(); }} />
      )}
    </>
  );
}
