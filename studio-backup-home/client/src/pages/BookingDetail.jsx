import { useEffect, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { api } from '../lib/api';
import { useApp } from '../lib/context';
import { useFetch, useMeta } from '../lib/hooks';
import { PAYMENT, STATUS, downloadIcs, duration, formatDate, formatDateTime, money } from '../lib/format';
import { Alert, ConfirmButton, Field, Loaded, PageHead } from '../components/ui';

const STEPS = [
  ['Request sent', () => true],
  ['Price agreed', (b) => !['negotiating', 'cancelled'].includes(b.status)],
  ['Deposit paid', (b) => b.amountPaid > 0 && b.amountPaid >= b.depositDue],
  ['Session done', (b) => b.status === 'completed'],
  ['Paid in full', (b) => b.paymentStatus === 'paid'],
];

function Timeline({ booking }) {
  return (
    <ol className="grid grid-cols-2 gap-3 sm:grid-cols-5" aria-label="Progress">
      {STEPS.map(([label, done]) => {
        const ok = done(booking);
        return (
          <li key={label} className={`rounded-lg border-2 px-3 py-2 text-sm font-semibold ${ok ? 'border-gold bg-mist/50 text-ink' : 'border-line text-muted'}`}>
            <span aria-hidden="true" className={ok ? 'text-gold' : ''}>{ok ? '✓ ' : '○ '}</span>{label}
            <span className="sr-only">{ok ? ' (done)' : ' (not yet)'}</span>
          </li>
        );
      })}
    </ol>
  );
}

const OFFER_LABEL = { open: 'Waiting for a reply', accepted: 'Accepted', declined: 'Declined', countered: 'Replaced by a newer offer', withdrawn: 'Withdrawn' };

function Negotiation({ booking, reload }) {
  const [amount, setAmount] = useState('');
  const [message, setMessage] = useState('');
  const [state, setState] = useState({ busy: false, error: '' });
  const open = booking.offers.find((o) => o.status === 'open');
  const run = (fn) => async () => {
    setState({ busy: true, error: '' });
    try { await fn(); await reload(); setAmount(''); setMessage(''); setState({ busy: false, error: '' }); } catch (err) { setState({ busy: false, error: err.userMessage }); }
  };
  const live = booking.status === 'negotiating' || (booking.status === 'awaiting_payment' && booking.amountPaid === 0);
  return (
    <section className="panel space-y-4" aria-labelledby="deal">
      <h2 id="deal">Price discussion</h2>
      {!booking.offers.length && <p className="text-muted">No offers yet. The listed price is {money(booking.listPrice, booking.currency)}.</p>}
      <ul className="space-y-2">
        {booking.offers.map((o) => (
          <li key={o.id} className={`rounded-lg border p-3 ${o.from === 'studio' ? 'border-gold/60 bg-mist/40' : 'border-line'}`}>
            <p className="flex flex-wrap justify-between gap-2"><strong>{o.from === 'studio' ? 'Studio' : 'You'}: {money(o.amount, booking.currency)}</strong><span className="text-sm text-muted">{formatDate(o.createdAt)}, {OFFER_LABEL[o.status]}</span></p>
            {o.message && <p className="mt-1 whitespace-pre-line text-muted">{o.message}</p>}
          </li>
        ))}
      </ul>
      {booking.status === 'awaiting_payment' && <p>The price is agreed at <strong>{money(booking.price, booking.currency)}</strong>. Pay the deposit below to secure your date.</p>}
      {live && (
        <div className="space-y-4 border-t border-line pt-4">
          {open?.from === 'customer' && <p>The studio has your offer of <strong>{money(open.amount, booking.currency)}</strong>. We will alert you when they reply.</p>}
          {open?.from === 'studio' && (
            <div className="flex flex-wrap items-center gap-3">
              <p className="mr-auto">The studio proposes <strong>{money(open.amount, booking.currency)}</strong>.</p>
              <button className="btn-primary" disabled={state.busy} onClick={run(() => api.post(`/bookings/${booking.id}/accept`, { offerId: open.id }))}>Accept {money(open.amount, booking.currency)}</button>
            </div>
          )}
          {booking.status === 'negotiating' && (
            <>
              <div className="grid gap-4 sm:grid-cols-[12rem_1fr]">
                <Field label={`${open ? 'Your counter-offer' : 'New offer'} (${booking.currency})`} type="number" value={amount} onChange={(e) => setAmount(e.target.value)} />
                <Field label="Message (optional)" maxLength={1000} value={message} onChange={(e) => setMessage(e.target.value)} />
              </div>
              <div className="flex flex-wrap gap-3">
                <button className="btn-primary" disabled={state.busy || !Number(amount)} onClick={run(() => api.post(`/bookings/${booking.id}/offers`, { amount: Number(amount), message }))}>{open?.from === 'customer' ? 'Change my offer' : 'Send offer'}</button>
                {booking.canTakeListPrice && <button className="btn-quiet" disabled={state.busy} onClick={run(() => api.post(`/bookings/${booking.id}/accept`, {}))}>Take the listed price, {money(booking.listPrice, booking.currency)}</button>}
                <Link className="btn-quiet" to="/chat">Chat with the photographer</Link>
              </div>
            </>
          )}
          <Alert>{state.error}</Alert>
        </div>
      )}
    </section>
  );
}

function Payment({ booking, reload }) {
  const { settings } = useApp();
  const owingDeposit = booking.depositOutstanding > 0;
  const [kind, setKind] = useState(owingDeposit ? 'deposit' : 'balance');
  const [transfer, setTransfer] = useState({ reference: '', senderName: '' });
  const [state, setState] = useState({ busy: false, error: '', done: '' });
  useEffect(() => { setKind(owingDeposit ? 'deposit' : 'balance'); }, [owingDeposit]);
  const amount = kind === 'deposit' ? booking.depositOutstanding : booking.balanceDue;
  const hasBank = Boolean(settings.bankAccountNumber);
  const waiting = booking.payments.some((p) => p.status === 'awaiting');

  const online = async () => {
    setState({ busy: true, error: '', done: '' });
    try { const { data } = await api.post(`/bookings/${booking.id}/pay`, { kind }); window.location.assign(data.authorizationUrl); } catch (err) { setState({ busy: false, error: err.userMessage, done: '' }); }
  };
  const sendTransfer = async (e) => {
    e.preventDefault();
    setState({ busy: true, error: '', done: '' });
    try {
      await api.post(`/bookings/${booking.id}/transfer`, { kind, ...transfer });
      await reload();
      setTransfer({ reference: '', senderName: '' });
      setState({ busy: false, error: '', done: 'Thanks. The studio will confirm your transfer and you will get an alert.' });
    } catch (err) { setState({ busy: false, error: err.userMessage, done: '' }); }
  };

  return (
    <section className="panel space-y-4" aria-labelledby="pay">
      <h2 id="pay">Pay</h2>
      <fieldset className="space-y-2">
        <legend className="sr-only">What to pay now</legend>
        {owingDeposit && (
          <label className={`block cursor-pointer rounded-lg border-2 p-3 ${kind === 'deposit' ? 'border-gold bg-mist/40' : 'border-line'}`}>
            <input type="radio" name="kind" className="mr-2 accent-gold" checked={kind === 'deposit'} onChange={() => setKind('deposit')} />
            <strong>Deposit: {money(booking.depositOutstanding, booking.currency)}</strong> <span className="text-muted">secures your date</span>
          </label>
        )}
        <label className={`block cursor-pointer rounded-lg border-2 p-3 ${kind === 'balance' ? 'border-gold bg-mist/40' : 'border-line'}`}>
          <input type="radio" name="kind" className="mr-2 accent-gold" checked={kind === 'balance'} onChange={() => setKind('balance')} />
          <strong>{owingDeposit ? 'Pay in full' : 'Balance'}: {money(booking.balanceDue, booking.currency)}</strong> {!owingDeposit && <span className="text-muted">due before your final pictures are delivered</span>}
        </label>
      </fieldset>
      {booking.online && <button className="btn-primary" disabled={state.busy} onClick={online}>{state.busy ? 'Opening payment…' : `Pay ${money(amount, booking.currency)} by card or bank`}</button>}
      {hasBank && (
        <div className="rounded-lg border border-line p-4">
          <h3 className="!text-lg">{booking.online ? 'Or pay by bank transfer' : 'Pay by bank transfer'}</h3>
          <dl className="my-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
            <dt className="text-muted">Bank</dt><dd>{settings.bankName}</dd>
            <dt className="text-muted">Account name</dt><dd>{settings.bankAccountName}</dd>
            <dt className="text-muted">Account number</dt><dd className="font-bold">{settings.bankAccountNumber}</dd>
            <dt className="text-muted">Amount</dt><dd className="font-bold">{money(amount, booking.currency)}</dd>
            <dt className="text-muted">Narration</dt><dd>{booking.reference}</dd>
          </dl>
          <form onSubmit={sendTransfer} className="grid gap-3 sm:grid-cols-2">
            <Field label="Name on the sending account" required maxLength={100} value={transfer.senderName} onChange={(e) => setTransfer({ ...transfer, senderName: e.target.value })} />
            <Field label="Transfer reference or time sent" required maxLength={80} value={transfer.reference} onChange={(e) => setTransfer({ ...transfer, reference: e.target.value })} />
            <div className="sm:col-span-2"><button className="btn-quiet" disabled={state.busy}>I have sent {money(amount, booking.currency)}</button></div>
          </form>
        </div>
      )}
      {!booking.online && !hasBank && <p>Online payment is not set up yet. <Link className="link" to="/chat">Message the studio</Link> to arrange payment.</p>}
      {waiting && <Alert tone="ok">A transfer is waiting for the studio to confirm.</Alert>}
      <Alert>{state.error}</Alert><Alert tone="ok">{state.done}</Alert>
    </section>
  );
}

export default function BookingDetail() {
  const { reference } = useParams();
  const { settings, notes } = useApp();
  useMeta(`Booking ${reference}`, undefined, settings.studioName);
  const [params, setParams] = useSearchParams();
  const state = useFetch(`/bookings/ref/${reference}`);
  const [notice, setNotice] = useState('');
  const checked = useRef('');
  const newest = notes.items[0]?.id;
  const { reload } = state;
  useEffect(() => { if (newest) reload(); }, [newest, reload]);

  // Coming back from Paystack: confirm the payment with the server, then tidy the address.
  const returned = params.get('reference') || params.get('trxref');
  useEffect(() => {
    if (!returned || !state.data || checked.current === returned) return;
    checked.current = returned;
    api.post(`/bookings/${state.data.id}/pay/verify`, { reference: returned })
      .then(({ data }) => setNotice(data.payments.find((p) => p.reference === returned)?.status === 'successful' ? 'Payment received. Thank you.' : 'We have not received that payment yet. If you were charged, it will appear here shortly.'))
      .catch((err) => setNotice(err.userMessage))
      .finally(() => { setParams({}, { replace: true }); reload(); });
  }, [returned, state.data]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <>
      <PageHead title={`Booking ${reference}`}>Your price, payments and invoice in one place.</PageHead>
      <div className="wrap max-w-4xl space-y-6">
        <Alert tone="ok">{notice}</Alert>
        <Loaded state={state}>{(b) => {
          const dealOpen = b.status === 'negotiating' || b.offers.length > 0;
          const payable = ['awaiting_payment', 'confirmed', 'completed', 'pending'].includes(b.status) && b.balanceDue > 0;
          const cancellable = ['pending', 'negotiating', 'awaiting_payment', 'confirmed'].includes(b.status) && new Date(b.startsAt) > new Date();
          return (
            <>
              <section className="panel">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div><h2>{b.sessionName}</h2><p>{formatDateTime(b.startsAt)}, {duration(b.durationMinutes)}</p><p className="text-muted">{b.location}</p></div>
                  <p className="rounded-full bg-mist px-3 py-1 font-semibold">{STATUS[b.status]}</p>
                </div>
                <div className="mt-4"><Timeline booking={b} /></div>
                <dl className="mt-5 grid grid-cols-2 gap-4 sm:grid-cols-4">
                  <div><dt className="text-sm text-muted">{b.status === 'negotiating' ? 'Listed price' : 'Total'}</dt><dd className="font-display text-xl font-bold">{money(b.status === 'negotiating' ? b.listPrice : b.price, b.currency)}</dd></div>
                  <div><dt className="text-sm text-muted">Deposit ({b.depositPercent}%)</dt><dd className="font-display text-xl font-bold">{money(b.depositDue, b.currency)}</dd></div>
                  <div><dt className="text-sm text-muted">Paid</dt><dd className="font-display text-xl font-bold">{money(b.amountPaid, b.currency)}</dd></div>
                  <div><dt className="text-sm text-muted">Balance</dt><dd className="font-display text-xl font-bold">{money(b.balanceDue, b.currency)}</dd></div>
                </dl>
                {b.holdExpiresAt && ['negotiating', 'awaiting_payment'].includes(b.status) && <p className="mt-4 text-muted">We are holding this time for you until {formatDateTime(b.holdExpiresAt)}.</p>}
                {b.addOns.length > 0 && <p className="mt-3 text-muted">Extras: {b.addOns.map((a) => `${a.qty > 1 ? `${a.qty} × ` : ''}${a.name}`).join(', ')}</p>}
                <div className="mt-5 flex flex-wrap gap-3">
                  {b.status !== 'negotiating' && b.status !== 'cancelled' && <Link className="btn-primary" to={`/invoice/${b.reference}`}>View invoice</Link>}
                  {['confirmed', 'awaiting_payment'].includes(b.status) && <button className="btn-quiet" onClick={() => downloadIcs(b, settings.studioName)}>Add to calendar</button>}
                  <Link className="btn-quiet" to="/chat">Chat with the studio</Link>
                  {cancellable && <ConfirmButton className="btn-danger" confirm={b.amountPaid > 0 ? 'Confirm. Deposits are not refundable' : 'Confirm cancellation'} onConfirm={async () => { await api.post(`/bookings/${b.id}/cancel`); await reload(); }}>Cancel booking</ConfirmButton>}
                </div>
              </section>
              {b.status !== 'cancelled' && dealOpen && <Negotiation booking={b} reload={reload} />}
              {payable && <Payment booking={b} reload={reload} />}
              {b.payments.length > 0 && (
                <section className="panel" aria-labelledby="history">
                  <h2 id="history" className="mb-3">Payments</h2>
                  <ul className="divide-y divide-line">
                    {b.payments.filter((p) => p.status !== 'pending').map((p) => (
                      <li key={p.id} className="flex flex-wrap justify-between gap-2 py-2"><span><strong>{money(p.amount, b.currency)}</strong> by {p.method === 'paystack' ? 'card or bank' : p.method}, {p.reference}</span><span className="text-muted">{{ successful: `Received ${p.paidAt ? formatDate(p.paidAt) : ''}`, awaiting: 'Waiting for the studio', failed: 'Not received' }[p.status]}</span></li>
                    ))}
                  </ul>
                </section>
              )}
              {b.status === 'cancelled' && <p className="panel">This booking is cancelled. <Link className="link" to="/booking">Book another session</Link></p>}
            </>
          );
        }}</Loaded>
        <p><Link className="link" to="/account">Back to my account</Link></p>
      </div>
    </>
  );
}
