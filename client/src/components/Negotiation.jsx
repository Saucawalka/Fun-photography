import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api';
import { duration, formatDate, formatDateTime, money, timeZone, toLocalInput } from '../lib/format';
import { Alert, ConfirmButton, Field, Modal, useForm } from './ui';

const proposalValues = (from = {}) => ({
  when: from.startsAt && new Date(from.startsAt) > new Date() ? toLocalInput(from.startsAt) : '',
  hours: String((from.durationMinutes || 120) / 60),
  price: from.price ?? '',
  currency: from.currency || 'NGN',
  location: from.location || '',
  terms: from.terms || '',
});

const toProposal = (v) => ({
  startsAt: new Date(v.when).toISOString(),
  durationMinutes: Math.round(Number(v.hours) * 60),
  price: v.price === '' ? null : Math.round(Number(v.price)),
  currency: v.currency || 'NGN',
  location: v.location,
  terms: v.terms,
});

function ProposalFields({ form, isAdmin }) {
  return (
    <>
      <Field label="Date and start time" type="datetime-local" required min={toLocalInput(new Date())} hint={`Your time zone: ${timeZone()}`} {...form.bind('when')} />
      <Field label="Length in hours" type="number" required min="0.25" max="24" step="0.25" {...form.bind('hours')} />
      <Field label={isAdmin ? 'Price' : 'Your price offer (optional)'} type="number" min="0" step="1" required={isAdmin}
        hint={isAdmin ? undefined : 'Leave empty to ask the studio for a price.'} {...form.bind('price')} />
      <Field label="Currency code" required maxLength={3} {...form.bind('currency')} />
      <Field className="sm:col-span-2" label="Location" maxLength={200} {...form.bind('location')} />
      <Field className="sm:col-span-2" label="What is included, payment or other terms" as="textarea" rows="3" maxLength={2000} {...form.bind('terms')} />
    </>
  );
}

// Starts a negotiation: from scratch, from a package (with or without a chosen open time),
// or about an existing booking. The photographer can start one about a booking too.
export function NewRequestModal({ sessionType, booking, startsAt, addOns = [], priceTalk = false, isAdmin = false, onClose, onSent }) {
  const [sent, setSent] = useState(false);
  const base = booking || sessionType;
  const subject = booking?.sessionName || sessionType?.name;
  const form = useForm({
    ...proposalValues(booking ? { ...booking, terms: booking.notes } : { startsAt, durationMinutes: sessionType?.durationMinutes, price: sessionType?.price, currency: sessionType?.currency, location: sessionType?.location, terms: sessionType?.terms }),
    title: !subject ? '' : booking ? `${priceTalk ? 'Price' : 'New terms'} for ${subject}` : subject,
    message: '',
  }, async (v) => {
    await api.post(isAdmin ? '/admin/requests' : '/requests', {
      title: v.title, message: v.message, proposal: toProposal(v),
      sessionTypeId: sessionType?.id ?? booking?.SessionTypeId ?? null, bookingId: booking?.id ?? null, addOns,
    });
    await onSent?.();
    setSent(true);
  });
  const heading = isAdmin ? `Offer a new price to ${booking.User.name}` : priceTalk ? 'Negotiate the price' : booking ? 'Ask to change your booking' : 'Propose your own terms';
  return (
    <Modal title={heading} onClose={onClose}>
      {sent ? (
        <div className="space-y-4">
          <p role="status">
            {isAdmin ? 'Your offer has been sent. The customer can accept it or reply with their own.' : 'Your offer has been sent. The photographer will accept it or reply with another one.'}
            {booking && ' The booking stays as it is until you both agree.'}
          </p>
          <div className="flex flex-wrap gap-3">
            <Link className="btn-primary" to={isAdmin ? '/admin/requests' : '/account#requests'} onClick={onClose}>{isAdmin ? 'Open booking requests' : 'Follow it in my account'}</Link>
            <button className="btn-quiet" onClick={onClose}>Done</button>
          </div>
        </div>
      ) : (
        <form onSubmit={form.onSubmit} className="grid gap-4 sm:grid-cols-2">
          <p className="text-muted sm:col-span-2">
            {base && <>{booking ? 'The price now is' : 'The listed price for your choice is'} <strong className="text-ink">{money(base.price, base.currency)}</strong>. </>}
            {isAdmin ? 'Enter the price you are offering. Nothing changes until the customer agrees.' : `Enter what works for you. Nothing ${booking ? 'changes' : 'is booked'} until you and the photographer agree.`}
          </p>
          <Field className="sm:col-span-2" label="What is it for?" required minLength={3} maxLength={150} placeholder="e.g. Naming ceremony coverage" {...form.bind('title')} />
          <ProposalFields form={form} isAdmin={isAdmin} />
          <Field className="sm:col-span-2" label={isAdmin ? 'Message to the customer (optional)' : 'Message to the photographer (optional)'} as="textarea" rows="3" maxLength={2000} {...form.bind('message')} />
          <div className="space-y-3 sm:col-span-2">
            <Alert>{form.error}</Alert>
            <button className="btn-primary" disabled={form.busy}>{form.busy ? 'Sending…' : 'Send offer'}</button>
          </div>
        </form>
      )}
    </Modal>
  );
}

// A collapsible request. It stays open after someone accepts, so they can see the result.
export function Expandable({ startOpen, summary, children }) {
  const [initial] = useState(startOpen);
  return (
    <details open={initial}>
      <summary className="cursor-pointer">{summary}</summary>
      {children}
    </details>
  );
}

function Terms({ entry }) {
  return (
    <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
      <dt className="text-muted">When</dt><dd>{formatDateTime(entry.startsAt)}</dd>
      <dt className="text-muted">Length</dt><dd>{duration(entry.durationMinutes)}</dd>
      <dt className="text-muted">Price</dt><dd className="font-bold">{entry.price === null ? 'To be quoted' : money(entry.price, entry.currency)}</dd>
      {entry.location && <><dt className="text-muted">Where</dt><dd className="break-words">{entry.location}</dd></>}
      {entry.terms && <><dt className="text-muted">Terms</dt><dd className="whitespace-pre-line break-words">{entry.terms}</dd></>}
    </dl>
  );
}

function CounterModal({ latest, base, isAdmin, onClose, onDone }) {
  const form = useForm({ ...proposalValues(latest), message: '' }, async (v) => {
    await api.post(`${base}/entries`, { message: v.message, proposal: toProposal(v) });
    await onDone();
    onClose();
  });
  return (
    <Modal title="Suggest different terms" onClose={onClose}>
      <form onSubmit={form.onSubmit} className="grid gap-4 sm:grid-cols-2">
        <ProposalFields form={form} isAdmin={isAdmin} />
        <Field className="sm:col-span-2" label="Message (optional)" as="textarea" rows="3" maxLength={2000} {...form.bind('message')} />
        <div className="space-y-3 sm:col-span-2">
          <Alert>{form.error}</Alert>
          <button className="btn-primary" disabled={form.busy}>{form.busy ? 'Sending…' : 'Send these terms'}</button>
        </div>
      </form>
    </Modal>
  );
}

// The back-and-forth for one request. Used by the customer's account and the owner's dashboard.
export function Negotiation({ request, isAdmin = false, onChange }) {
  const base = `${isAdmin ? '/admin' : ''}/requests/${request.id}`;
  const [countering, setCountering] = useState(false);
  const latest = request.entries.filter((e) => e.isProposal).at(-1);
  const open = request.status === 'open';
  const theirs = latest && latest.fromAdmin !== isAdmin;
  const expired = latest && new Date(latest.startsAt) <= new Date();
  const them = isAdmin ? request.User.name : 'The studio';
  const who = (e) => (e.fromAdmin ? (isAdmin ? 'You' : 'Studio') : (isAdmin ? request.User.name : 'You'));
  const reply = useForm({ message: '' }, async (v) => {
    await api.post(`${base}/entries`, v);
    reply.setValues({ message: '' });
    await onChange();
  });

  return (
    <div className="mt-3 space-y-3">
      <ol className="space-y-2" aria-label="History">
        {request.entries.map((e) => (
          <li key={e.id} className={`rounded-lg border p-3 ${open && e.id === latest?.id ? 'border-gold' : 'border-line'}`}>
            <p className="text-sm text-muted">
              <strong className="text-ink">{who(e)}</strong> {e.isProposal ? 'proposed' : 'wrote'}, {formatDate(e.createdAt)}
              {e.isProposal && e.id === latest.id && open && <span className="ml-2 rounded-full bg-gold px-2 py-0.5 font-semibold text-black">Latest offer</span>}
              {e.isProposal && e.id === latest.id && request.status === 'agreed' && <span className="ml-2 rounded-full bg-gold px-2 py-0.5 font-semibold text-black">Agreed</span>}
            </p>
            {e.message && <p className="mt-1 whitespace-pre-line break-words">{e.message}</p>}
            {e.isProposal && <Terms entry={e} />}
          </li>
        ))}
      </ol>

      {request.status === 'agreed' && (
        <p className="font-semibold text-ok">
          Agreed. {request.Booking ? <>The booking <strong>{request.Booking.reference}</strong> has been {isAdmin ? <Link className="link" to="/admin/bookings">updated in Bookings</Link> : 'saved with these terms'}.</> : 'The booking was later removed.'}
        </p>
      )}

      {open && (
        <>
          <p className="font-semibold">
            {!theirs ? `Waiting for ${isAdmin ? 'the customer' : 'the studio'} to reply.`
              : expired ? 'The date in the latest offer has passed. Suggest a new one.'
                : latest.price === null ? `${them} needs a price. Suggest terms with a price.`
                  : `${them} made the latest offer. Accept it or suggest changes.`}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            {theirs && !expired && latest.price !== null && (
              <ConfirmButton key={latest.id} className="btn-primary btn-sm" confirm="Yes, I agree to these terms"
                onConfirm={async () => { await api.post(`${base}/accept`, { entryId: latest.id }); await onChange(); }} onError={onChange}>Accept these terms</ConfirmButton>
            )}
            <button className="btn-quiet btn-sm" onClick={() => setCountering(true)}>Suggest different terms</button>
            <ConfirmButton confirm={isAdmin ? 'Confirm decline' : 'Confirm withdrawal'}
              onConfirm={async () => { await api.post(`${base}/${isAdmin ? 'decline' : 'withdraw'}`, {}); await onChange(); }}>{isAdmin ? 'Decline request' : 'Withdraw request'}</ConfirmButton>
          </div>
          <form onSubmit={reply.onSubmit} className="flex flex-wrap items-end gap-2">
            <Field className="min-w-0 flex-1 basis-56" label="Send a message" required maxLength={2000} {...reply.bind('message')} />
            <button className="btn-quiet" disabled={reply.busy}>Send</button>
          </form>
          <Alert>{reply.error}</Alert>
        </>
      )}
      {countering && <CounterModal latest={latest} base={base} isAdmin={isAdmin} onClose={() => setCountering(false)} onDone={onChange} />}
    </div>
  );
}
