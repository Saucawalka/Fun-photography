import { Link, useParams } from 'react-router-dom';
import { useApp } from '../lib/context';
import { useFetch, useMeta } from '../lib/hooks';
import { duration, formatDate, formatDateTime, money } from '../lib/format';
import { Loaded } from '../components/ui';

// Printed pages are white whatever the site theme, so the invoice sets its own colours.
export default function Invoice() {
  const { reference } = useParams();
  const { settings, user } = useApp();
  useMeta(`Invoice for ${reference}`, undefined, settings.studioName);
  const state = useFetch(`/invoices/${reference}`);
  return (
    <div className="wrap max-w-3xl pt-8">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link className="link" to={user?.role === 'admin' ? '/admin/bookings' : `/booking/${reference}`}>Back to the booking</Link>
        <button className="btn-primary" onClick={() => window.print()}>Print or save as PDF</button>
      </div>
      <Loaded state={state}>{(inv) => {
        const c = inv.currency;
        return (
          <article className="rounded-xl bg-white p-6 text-[#1a1a1a] sm:p-10 print:rounded-none print:p-0" aria-label={`Invoice ${inv.number}`}>
            <header className="flex flex-wrap justify-between gap-6 border-b-2 border-[#b8921f] pb-6">
              <div>
                <h1 className="!text-3xl !text-[#1a1a1a]">{inv.from.studioName}</h1>
                <p>{inv.from.address}</p><p>{inv.from.phone}</p><p>{inv.from.email}</p>
              </div>
              <div className="text-right">
                <p className="font-display text-2xl font-bold">Invoice</p>
                <p className="font-semibold">{inv.number}</p>
                <p>Issued {formatDate(inv.issuedAt)}</p>
                <p className={`mt-2 inline-block rounded-full px-3 py-0.5 font-bold ${inv.status === 'Paid' ? 'bg-[#d8f1e0] text-[#0d5a2a]' : 'bg-[#fbeec2] text-[#6b4e00]'}`}>{inv.status}</p>
              </div>
            </header>
            <section className="grid gap-6 py-6 sm:grid-cols-2">
              <div><h2 className="!text-base !text-[#555]">Billed to</h2><p className="font-semibold">{inv.billTo.name}</p><p>{inv.billTo.email}</p><p>{inv.billTo.phone}</p></div>
              <div><h2 className="!text-base !text-[#555]">Session</h2><p className="font-semibold">{inv.session.name}</p><p>{formatDateTime(inv.session.startsAt)}</p><p>{duration(inv.session.durationMinutes)}, {inv.session.location}</p><p>Booking {inv.bookingReference}</p></div>
            </section>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[28rem] text-left">
                <thead><tr className="border-b border-[#ccc] text-[#555]"><th className="py-2 font-semibold">Item</th><th className="py-2 text-right font-semibold">Qty</th><th className="py-2 text-right font-semibold">Amount</th></tr></thead>
                <tbody>
                  {inv.lines.map((l, i) => (
                    <tr key={i} className="border-b border-[#eee] align-top"><td className="py-2">{l.description}{l.detail && <span className="block text-sm text-[#666]">{l.detail}</span>}</td><td className="py-2 text-right">{l.qty}</td><td className="py-2 text-right">{money(l.amount, c)}</td></tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr><td colSpan="2" className="pt-3 text-right font-bold">Total</td><td className="pt-3 text-right font-bold">{money(inv.total, c)}</td></tr>
                  <tr><td colSpan="2" className="text-right">Paid</td><td className="text-right">{money(inv.paid, c)}</td></tr>
                  <tr><td colSpan="2" className="py-1 text-right font-bold">Balance due</td><td className="py-1 text-right font-bold">{money(inv.balance, c)}</td></tr>
                  {inv.paid < inv.deposit && <tr><td colSpan="2" className="text-right text-sm text-[#666]">Deposit to secure the date</td><td className="text-right text-sm text-[#666]">{money(inv.deposit, c)}</td></tr>}
                </tfoot>
              </table>
            </div>
            {inv.payments.length > 0 && (
              <section className="mt-6"><h2 className="!text-base !text-[#555]">Payments received</h2>
                <ul>{inv.payments.map((p) => <li key={p.reference} className="flex justify-between border-b border-[#eee] py-1"><span>{formatDate(p.date)}, {p.method === 'paystack' ? 'card or bank' : p.method}, {p.reference}</span><span>{money(p.amount, c)}</span></li>)}</ul>
              </section>
            )}
            {inv.balance > 0 && inv.from.bankAccountNumber && (
              <section className="mt-6 rounded-lg bg-[#f6f1e4] p-4"><h2 className="!text-base">Pay by bank transfer</h2><p>{inv.from.bankName}, {inv.from.bankAccountName}, <strong>{inv.from.bankAccountNumber}</strong>. Use {inv.bookingReference} as the narration.</p></section>
            )}
            {inv.from.note && <p className="mt-6 text-sm text-[#555]">{inv.from.note}</p>}
          </article>
        );
      }}</Loaded>
    </div>
  );
}
