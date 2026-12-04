import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api';
import { useFetch } from '../lib/hooks';
import { formatDateTime, money } from '../lib/format';
import { Loaded } from '../components/ui';
import { Action, Badge, EditModal, FilteredList, Title, useAdminList } from './shared';

const LABEL = { paid: 'received', pending: 'waiting', failed: 'not completed', rejected: 'not found' };

export default function Payments() {
  const state = useAdminList('/admin/payments');
  const settings = useFetch('/admin/settings');
  const catalogue = useFetch('/packages');
  const [rejecting, setRejecting] = useState(null);
  const bank = settings.data && settings.data.bankName && settings.data.accountName && settings.data.accountNumber;

  return (
    <>
      <Title>Payments</Title>
      <div className="mb-6 grid gap-3 sm:grid-cols-2">
        <div className="panel !p-4"><p className="font-semibold">Bank transfer</p><p className={bank ? 'text-ok' : 'text-amber'}>{settings.data ? (bank ? 'Ready: customers see your account details when they pay.' : 'Not set up yet.') : '…'}</p>{settings.data && !bank && <p className="mt-1"><Link className="link" to="/admin/content">Add your bank details in Site content</Link></p>}</div>
        <div className="panel !p-4"><p className="font-semibold">Online payment (Paystack)</p><p className={catalogue.data?.payOnline ? 'text-ok' : 'text-muted'}>{catalogue.data ? (catalogue.data.payOnline ? 'On: customers can pay by card, bank or USSD.' : 'Off. Add the PAYSTACK_SECRET_KEY setting on your server to switch it on.') : '…'}</p></div>
      </div>
      <Loaded state={state}>{(rows) => (
        <FilteredList rows={rows} statuses={['pending', 'paid', 'failed', 'rejected']} match={(p) => `${p.reference} ${p.User?.name || ''} ${p.Booking?.reference || ''} ${p.payerNote}`} empty="No payments yet. When a customer pays a deposit or reports a bank transfer, it appears here.">
          {(p) => (
            <li key={p.id} className="panel">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h2 className="!text-lg">{money(p.amount, p.currency)} <span className="text-muted">{p.kind}, {p.method === 'paystack' ? 'online' : p.method}</span></h2>
                  <p>{p.User?.name} for {p.Booking?.sessionName} <span className="text-muted">({p.Booking?.reference})</span></p>
                  <p className="text-sm text-muted">{p.reference}, {formatDateTime(p.paidAt || p.createdAt)}{p.payerNote && `. They said: ${p.payerNote}`}{p.note && `. Note: ${p.note}`}</p>
                </div>
                <Badge value={p.status === 'paid' ? 'approved' : p.status} />
                <span className="sr-only">{LABEL[p.status]}</span>
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                {p.status === 'pending' && p.method === 'transfer' && (
                  <>
                    <Action className="btn-primary btn-sm" run={async () => { await api.post(`/admin/payments/${p.id}/confirm`); await state.reload(); }}>I received it: confirm</Action>
                    <button className="btn-quiet btn-sm" onClick={() => setRejecting(p)}>I cannot find it</button>
                  </>
                )}
                {p.Booking && <Link className="btn-quiet btn-sm" to={`/invoice/${p.Booking.id}`}>View invoice</Link>}
              </div>
            </li>
          )}
        </FilteredList>
      )}</Loaded>
      {rejecting && (
        <EditModal title="Transfer not found" saveLabel="Tell the customer" onClose={() => setRejecting(null)} initial={{ note: '' }}
          fields={[{ name: 'note', label: 'Message to the customer (optional)', as: 'textarea', rows: 3, maxLength: 300, wide: true, hint: 'For example: please check the account number or send your receipt on WhatsApp.' }]}
          onSave={async (v) => { await api.post(`/admin/payments/${rejecting.id}/reject`, v); await state.reload(); }} />
      )}
    </>
  );
}
