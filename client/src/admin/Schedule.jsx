import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api';
import { useFetch } from '../lib/hooks';
import { duration, formatDateTime, formatLongDate, formatTime, money, dayKey, timeZone, toLocalInput } from '../lib/format';
import { Alert, ConfirmButton, Field, Loaded, useForm } from '../components/ui';
import { NewRequestModal } from '../components/Negotiation';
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
  const was = toLocalInput(booking.startsAt);
  return (
    <EditModal title={`Booking ${booking.reference}`} onClose={onClose}
      initial={{
        status: booking.status, slotId: '', location: booking.location, notes: booking.notes, adminNotes: booking.adminNotes,
        sessionName: booking.sessionName, startsAt: was, durationMinutes: booking.durationMinutes, price: booking.price,
      }}
      fields={[
        { name: 'status', label: 'Status', options: ['pending', 'confirmed', 'completed', 'cancelled'].map((s) => [s, s]) },
        { name: 'sessionName', label: 'Session name', required: true, maxLength: 100 },
        { name: 'startsAt', label: 'Agreed date and time', type: 'datetime-local', required: true, hint: `Your time zone: ${timeZone()}` },
        { name: 'slotId', label: 'Or move to an open time', options: [['', 'Do not use an open time'], ...slotOptions(slots.data, booking)] },
        { name: 'durationMinutes', label: 'Agreed length in minutes', type: 'number', min: 15, max: 1440, required: true },
        { name: 'price', label: `Agreed price (${booking.currency})`, type: 'number', min: 0, required: true },
        { name: 'location', label: 'Location', wide: true, maxLength: 200 },
        { name: 'notes', label: 'Agreed terms and notes (the customer sees these)', as: 'textarea', rows: 3 },
        { name: 'adminNotes', label: 'Private notes (only you see these)', as: 'textarea', rows: 3 },
      ]}
      onSave={async ({ slotId, startsAt, durationMinutes, price, ...v }) => {
        await api.patch(`/admin/bookings/${booking.id}`, {
          ...v, durationMinutes: Number(durationMinutes), price: Number(price),
          ...(slotId ? { slotId: Number(slotId) } : startsAt !== was && { startsAt: new Date(startsAt).toISOString() }),
        });
        await onSaved();
      }} />
  );
}

function RecordPayment({ booking, onClose, onSaved }) {
  const due = booking.payment.depositDue > 0 ? booking.payment.depositDue : booking.payment.balance;
  return (
    <EditModal title={`Record a payment for ${booking.reference}`} saveLabel="Record payment" onClose={onClose}
      initial={{ amount: due || '', kind: booking.payment.depositDue > 0 ? 'deposit' : 'balance', method: 'cash', note: '' }}
      fields={[
        { name: 'amount', label: `Amount received (${booking.currency})`, type: 'number', min: 1, required: true, hint: `Total ${money(booking.price, booking.currency)}. Paid so far ${money(booking.payment.paid, booking.currency)}.` },
        { name: 'kind', label: 'What was it for?', options: [['deposit', 'Deposit'], ['balance', 'Balance'], ['other', 'Other']] },
        { name: 'method', label: 'How was it paid?', options: [['cash', 'Cash'], ['transfer', 'Bank transfer (seen in my bank app)']] },
        { name: 'note', label: 'Note (optional)', maxLength: 300 },
      ]}
      onSave={async (v) => { await api.post(`/admin/bookings/${booking.id}/payments`, { amount: Number(v.amount), kind: v.kind, method: v.method, note: v.note }); await onSaved(); }} />
  );
}

const PAY_TEXT = { none: 'No price yet', unpaid: 'Unpaid', deposit_paid: 'Deposit paid', paid: 'Paid in full' };

export function Bookings() {
  const state = useAdminList('/admin/bookings');
  const [editing, setEditing] = useState(null);
  const [adding, setAdding] = useState(false);
  const [offering, setOffering] = useState(null);
  const [paying, setPaying] = useState(null);
  const set = (b, status) => async () => { await api.patch(`/admin/bookings/${b.id}`, { status }); await state.reload(); };
  return (
    <>
      <Title action={<button className="btn-primary" onClick={() => setAdding(true)}>New booking</button>}>Bookings</Title>
      <Loaded state={state}>{(rows) => (
        <FilteredList rows={rows} statuses={['pending', 'confirmed', 'completed', 'cancelled']} match={(b) => `${b.reference} ${b.User.name} ${b.User.email} ${b.sessionName}`} empty="No bookings yet.">
          {(b) => (
            <li key={b.id} className="panel">
              <div className="flex flex-wrap justify-between gap-2"><h2 className="!text-lg">{b.sessionName}: {b.User.name}</h2><Badge value={b.status} /></div>
              <p>{formatDateTime(b.startsAt)}, {duration(b.durationMinutes)}, {money(b.price, b.currency)}</p>
              <p className={b.payment.status === 'paid' ? 'text-ok' : 'text-amber'}>
                {PAY_TEXT[b.payment.status]}: {money(b.payment.paid, b.currency)} of {money(b.price, b.currency)}
                {b.payment.awaiting > 0 && `. A transfer of ${money(b.payment.awaiting, b.currency)} is waiting for you to confirm`}
              </p>
              <p className="break-words text-muted">{b.reference}, <a className="underline" href={`mailto:${b.User.email}`}>{b.User.email}</a>{b.User.phone && `, ${b.User.phone}`}</p>
              {b.notes && <p className="mt-1 whitespace-pre-line">Notes: {b.notes}</p>}
              {b.adminNotes && <p className="mt-1 whitespace-pre-line text-muted">Private: {b.adminNotes}</p>}
              <div className="mt-3 flex flex-wrap gap-2">
                {b.status === 'pending' && <Action className="btn-primary btn-sm" run={set(b, 'confirmed')}>Confirm</Action>}
                {b.status === 'confirmed' && new Date(b.startsAt) <= new Date() && <Action className="btn-primary btn-sm" run={set(b, 'completed')}>Mark completed</Action>}
                <button className="btn-quiet btn-sm" onClick={() => setEditing(b)}>Edit</button>
                <Link className="btn-quiet btn-sm" to={`/invoice/${b.id}`}>Invoice</Link>
                {b.status !== 'cancelled' && b.payment.balance > 0 && <button className="btn-quiet btn-sm" onClick={() => setPaying(b)}>Record payment</button>}
                {b.status === 'completed' && <Action run={async () => { await api.post(`/admin/bookings/${b.id}/review-request`); }}>Ask for a review</Action>}
                {['pending', 'confirmed'].includes(b.status) && new Date(b.startsAt) > new Date() && <button className="btn-quiet btn-sm" onClick={() => setOffering(b)}>Offer a new price</button>}
                {['pending', 'confirmed'].includes(b.status) && <ConfirmButton confirm="Confirm cancellation" onConfirm={set(b, 'cancelled')}>Cancel booking</ConfirmButton>}
                <ConfirmButton onConfirm={async () => { await api.delete(`/admin/bookings/${b.id}`); await state.reload(); }}>Delete</ConfirmButton>
              </div>
            </li>
          )}
        </FilteredList>
      )}</Loaded>
      {editing && <EditBooking booking={editing} onClose={() => setEditing(null)} onSaved={state.reload} />}
      {offering && <NewRequestModal isAdmin priceTalk booking={offering} onClose={() => setOffering(null)} />}
      {paying && <RecordPayment booking={paying} onClose={() => setPaying(null)} onSaved={state.reload} />}
      {adding && <NewBooking onClose={() => setAdding(false)} onSaved={state.reload} />}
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
      <p className="mb-6 text-muted">Open the dates and times customers can book. The packages and prices themselves are managed under <Link className="link" to="/admin/packages">Packages and prices</Link>.</p>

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
