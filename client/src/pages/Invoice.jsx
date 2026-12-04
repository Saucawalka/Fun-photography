import { useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { api } from '../lib/api';
import { useApp } from '../lib/context';
import { useFetch, useMeta } from '../lib/hooks';
import { downloadIcs, duration, formatDate, formatDateTime, money } from '../lib/format';
import { Alert, Field, Loaded, useForm } from '../components/ui';

const STATE = { unpaid: 'Unpaid', 'part paid': 'Deposit paid', paid: 'Paid in full', cancelled: 'Cancelled' };
const PAY_STATUS = { paid: 'Received', pending: 'Waiting for confirmation', failed: 'Not completed', rejected: 'Not found' };

function BankTransfer({ invoice, kind, amount, onDone }) {
  const bank = invoice.howToPay.transfer;
  const form = useForm({ payerNote: '' }, async (v) => {
    await api.post(`/bookings/${invoice.booking.id}/pay`, { kind, method: 'transfer', payerNote: v.payerNote });
    await onDone();
  });
  return (
    <form onSubmit={form.onSubmit} className="space-y-3 rounded-lg border border-line p-4">
      <p>Send <strong className="text-gold">{money(amount, invoice.booking.currency)}</strong> to this account:</p>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
        <dt className="text-muted">Bank</dt><dd className="font-semibold">{bank.bankName}</dd>
        <dt className="text-muted">Account name</dt><dd className="font-semibold">{bank.accountName}</dd>
        <dt className="text-muted">Account number</dt><dd className="select-all font-display text-2xl font-bold tracking-wide">{bank.accountNumber}</dd>
        <dt className="text-muted">Narration</dt><dd className="font-semibold">{invoice.booking.reference}</dd>
      </dl>
      <Field label="After you pay, enter the account name or reference you used" required minLength={3} maxLength={300} {...form.bind('payerNote')} />
      <Alert>{form.error}</Alert>
      <button className="btn-primary" disabled={form.busy}>{form.busy ? 'Sending…' : 'I have sent the money'}</button>
      <p className="text-sm text-muted">The studio checks the transfer and confirms it here, usually within a few hours.</p>
    </form>
  );
}

function PayPanel({ invoice, reload }) {
  const [method, setMethod] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const { howToPay: how } = invoice;
  const kind = invoice.depositDue > 0 ? 'deposit' : 'balance';
  const amount = kind === 'deposit' ? invoice.depositDue : invoice.balance;
  if (invoice.state === 'cancelled' || invoice.total <= 0 || amount <= 0) return null;
  const waiting = invoice.payments.find((p) => p.method === 'transfer' && p.status === 'pending');
  const online = async () => {
    setBusy(true); setError('');
    try {
      const { data } = await api.post(`/bookings/${invoice.booking.id}/pay`, { kind, method: 'paystack' });
      window.location.assign(data.authorizationUrl);
    } catch (err) { setError(err.userMessage); setBusy(false); }
  };
  return (
    <section aria-labelledby="pay" className="panel space-y-4 print:hidden">
      <h2 id="pay" className="!text-2xl">{kind === 'deposit' ? `Pay the ${invoice.depositPercent}% deposit to secure your date` : 'Pay the balance'}</h2>
      <p className="text-xl">Amount due now: <strong className="text-gold">{money(amount, invoice.booking.currency)}</strong></p>
      {kind === 'balance' && <p className="text-muted">The balance must be paid before your final pictures are delivered.</p>}
      {waiting && <p role="status" className="rounded-lg border border-gold p-3">We are waiting to confirm your bank transfer of {money(waiting.amount, waiting.currency || invoice.booking.currency)}. You will get an alert as soon as it is confirmed.</p>}
      {!how.paystack && !how.transfer && <p>Payment details are not online yet. Please <Link className="link" to="/chat">chat with the studio</Link> to pay.</p>}
      {!waiting && (how.paystack || how.transfer) && (
        <>
          <div role="group" aria-label="How do you want to pay?" className="flex flex-wrap gap-2">
            {how.paystack && <button type="button" aria-pressed={method === 'card'} className={`btn ${method === 'card' ? 'bg-gold text-black' : 'border-line hover:border-gold'}`} onClick={() => setMethod('card')}>Pay online (card, bank or USSD)</button>}
            {how.transfer && <button type="button" aria-pressed={method === 'transfer'} className={`btn ${method === 'transfer' ? 'bg-gold text-black' : 'border-line hover:border-gold'}`} onClick={() => setMethod('transfer')}>Bank transfer</button>}
          </div>
          {method === 'card' && (
            <div className="space-y-2">
              <p className="text-muted">You will be taken to a secure payment page. You come back here when you are done.</p>
              <Alert>{error}</Alert>
              <button className="btn-primary" disabled={busy} onClick={online}>{busy ? 'Opening…' : `Pay ${money(amount, invoice.booking.currency)}`}</button>
            </div>
          )}
          {method === 'transfer' && <BankTransfer invoice={invoice} kind={kind} amount={amount} onDone={reload} />}
        </>
      )}
    </section>
  );
}

export default function Invoice() {
  const { id } = useParams();
  const { user, settings } = useApp();
  const [params] = useSearchParams();
  const admin = user.role === 'admin';
  const state = useFetch(`${admin ? '/admin' : ''}/bookings/${Number(id) || 0}/invoice`);
  useMeta('Invoice', undefined, settings.studioName);

  return (
    <div className="wrap max-w-4xl pb-16 pt-8">
      <p className="print:hidden"><Link className="link" to={admin ? '/admin/bookings' : '/account'}>{admin ? 'Back to bookings' : 'Back to my account'}</Link></p>
      <Loaded state={state}>{(inv) => (
        <>
          {params.get('new') && !admin && inv.state === 'unpaid' && (
            <div role="status" className="mt-4 rounded-lg border border-gold bg-mist/40 p-4 print:hidden">
              <strong>Your booking request is saved and your time is held.</strong> Pay the deposit below to secure the date. Your invoice is here and in your account whenever you need it.
            </div>
          )}
          <article className="invoice mt-5 rounded-xl border border-line bg-paper p-6 sm:p-8" aria-labelledby="inv-title">
            <header className="flex flex-wrap items-start justify-between gap-4 border-b border-line pb-5">
              <div>
                <p className="font-display text-2xl font-bold text-gold">{inv.studio.name}</p>
                <p className="text-muted">{inv.studio.address}<br />{inv.studio.phone}{inv.studio.email && ` | ${inv.studio.email}`}</p>
              </div>
              <div className="text-right">
                <h1 id="inv-title" className="!text-3xl">Invoice</h1>
                <p className="font-semibold">{inv.number}</p>
                <p className="text-muted">Issued {formatDate(inv.issuedAt)}</p>
                <p className={`mt-1 inline-block rounded-full border px-3 py-0.5 font-semibold ${inv.state === 'paid' ? 'border-ok text-ok' : 'border-gold text-gold'}`}>{STATE[inv.state]}</p>
              </div>
            </header>

            <div className="grid gap-6 py-5 sm:grid-cols-2">
              <div><h2 className="!text-lg text-muted">Billed to</h2><p className="font-semibold">{inv.customer.name}</p><p>{inv.customer.email}</p>{inv.customer.phone && <p>{inv.customer.phone}</p>}</div>
              <div>
                <h2 className="!text-lg text-muted">Booking {inv.booking.reference}</h2>
                <p className="font-semibold">{inv.booking.sessionName}</p>
                <p>{formatDateTime(inv.booking.startsAt)}, {duration(inv.booking.durationMinutes)}</p>
                {inv.booking.location && <p>{inv.booking.location}</p>}
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left">
                <thead><tr className="border-b border-line text-muted"><th className="py-2 font-semibold">Item</th><th className="py-2 text-right font-semibold">Qty</th><th className="py-2 text-right font-semibold">Amount</th></tr></thead>
                <tbody>
                  {inv.lines.map((l, i) => (
                    <tr key={`${l.label}-${i}`} className="border-b border-line/60"><td className="py-2">{l.label}</td><td className="py-2 text-right">{l.qty}</td><td className="py-2 text-right">{money(l.amount, inv.booking.currency)}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
            <dl className="ml-auto mt-4 grid max-w-sm grid-cols-[1fr_auto] gap-x-6 gap-y-1">
              <dt className="font-bold">Total</dt><dd className="text-right text-xl font-bold">{money(inv.total, inv.booking.currency)}</dd>
              <dt>Deposit ({inv.depositPercent}%)</dt><dd className="text-right">{money(inv.deposit, inv.booking.currency)}</dd>
              <dt>Paid so far</dt><dd className="text-right text-ok">{money(inv.paid, inv.booking.currency)}</dd>
              <dt className="border-t border-line pt-1 font-bold">Balance due</dt><dd className="border-t border-line pt-1 text-right text-xl font-bold text-gold">{money(inv.balance, inv.booking.currency)}</dd>
            </dl>

            {inv.payments.length > 0 && (
              <section aria-labelledby="payments" className="mt-6">
                <h2 id="payments" className="!text-lg">Payments</h2>
                <ul className="mt-2 divide-y divide-line">
                  {inv.payments.map((p) => (
                    <li key={p.id} className="flex flex-wrap justify-between gap-2 py-2">
                      <span>{formatDate(p.paidAt || p.createdAt)}, {p.kind}, {p.method === 'paystack' ? 'online' : p.method} <span className="text-muted">({p.reference})</span></span>
                      <span><strong>{money(p.amount, inv.booking.currency)}</strong> <span className="text-muted">{PAY_STATUS[p.status]}</span></span>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {inv.terms && (
              <section aria-labelledby="terms" className="mt-6 border-t border-line pt-4">
                <h2 id="terms" className="!text-lg">Booking policy</h2>
                <ul className="mt-2 grid gap-x-6 gap-y-0.5 text-[0.95rem] text-muted sm:grid-cols-2">{inv.terms.split('\n').filter(Boolean).map((l) => <li key={l}>{l}</li>)}</ul>
              </section>
            )}
          </article>

          <div className="mt-5 flex flex-wrap gap-3 print:hidden">
            <button className="btn-quiet" onClick={() => window.print()}>Print or save as PDF</button>
            {inv.booking.status !== 'cancelled' && <button className="btn-quiet" onClick={() => downloadIcs(inv.booking, inv.studio.name)}>Add to calendar</button>}
          </div>
          {!admin && <div className="mt-6"><PayPanel invoice={inv} reload={state.reload} /></div>}
          {admin && <p className="mt-5 text-muted print:hidden">To record cash or a transfer you saw in your bank app, use Dashboard, Bookings, Record payment.</p>}
        </>
      )}</Loaded>
    </div>
  );
}
