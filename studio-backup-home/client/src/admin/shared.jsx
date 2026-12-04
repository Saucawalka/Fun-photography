import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { useApp } from '../lib/context';
import { useFetch } from '../lib/hooks';
import { Alert, Field, Modal, useForm } from '../components/ui';

// A list from the API that refreshes itself when a related notification arrives.
export function useAdminList(url) {
  const state = useFetch(url);
  const { notes } = useApp();
  const newest = notes.items[0]?.id;
  const { reload } = state;
  useEffect(() => { if (newest) reload(); }, [newest, reload]);
  return state;
}

export const Title = ({ children, action }) => (
  <div className="mb-5 flex flex-wrap items-center justify-between gap-3"><h1 className="!text-3xl">{children}</h1>{action}</div>
);

const COLORS = {
  pending: 'bg-[#4a3706] text-[#ffe29a]', negotiating: 'bg-[#4a3706] text-[#ffe29a]', awaiting_payment: 'bg-[#4a3706] text-[#ffe29a]', partial: 'bg-[#4a3706] text-[#ffe29a]', awaiting: 'bg-[#4a3706] text-[#ffe29a]', paid: 'bg-[#12361f] text-ok', successful: 'bg-[#12361f] text-ok', new: 'bg-[#4a3706] text-[#ffe29a]', confirmed: 'bg-mist text-ink', booked: 'bg-mist text-ink',
  approved: 'bg-[#12361f] text-ok', completed: 'bg-[#12361f] text-ok', open: 'bg-[#12361f] text-ok', published: 'bg-[#12361f] text-ok', replied: 'bg-[#12361f] text-ok',
};
export const Badge = ({ value }) => <span className={`inline-block rounded-full px-2.5 py-0.5 text-sm font-semibold capitalize ${COLORS[value] || 'bg-wall text-muted'}`}>{String(value).replace('_', ' ')}</span>;

// Search box, status filter and paging used by the longer lists.
export function FilteredList({ rows, statuses, match, empty, children, field = 'status' }) {
  const [status, setStatus] = useState('');
  const [q, setQ] = useState('');
  const [limit, setLimit] = useState(20);
  const shown = rows.filter((r) => (!status || r[field] === status) && (!q || match(r).toLowerCase().includes(q.toLowerCase())));
  return (
    <>
      <div className="mb-4 flex flex-wrap gap-2">
        <input type="search" className="input !w-auto min-w-0 flex-1" placeholder="Search" aria-label="Search this list" value={q} onChange={(e) => setQ(e.target.value)} />
        {statuses && (
          <select className="input !w-auto capitalize" aria-label="Filter by status" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">All statuses</option>{statuses.map((s) => <option key={s}>{s}</option>)}
          </select>
        )}
      </div>
      {shown.length ? <ul className="space-y-3">{shown.slice(0, limit).map(children)}</ul> : <p className="panel text-muted">{rows.length ? 'Nothing matches these filters.' : empty}</p>}
      {shown.length > limit && <button className="btn-quiet mt-4" onClick={() => setLimit(limit + 20)}>Show more</button>}
    </>
  );
}

// A modal form described by a list of fields.
export function EditModal({ title, fields, initial, onSave, onClose, saveLabel = 'Save changes', children }) {
  const form = useForm(initial, async (values) => { await onSave(values); onClose(); });
  return (
    <Modal title={title} onClose={onClose}>
      <form onSubmit={form.onSubmit} className="grid gap-4 sm:grid-cols-2">
        {fields.map(({ name, options, wide, ...f }) => {
          const bound = form.bind(name);
          if (f.type === 'checkbox') return <Field key={name} {...f} name={name} checked={Boolean(form.values[name])} onChange={bound.onChange} />;
          return (
            <Field key={name} {...f} {...bound} as={options ? 'select' : f.as} className={wide || f.as === 'textarea' ? 'sm:col-span-2' : ''}>
              {options?.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </Field>
          );
        })}
        <div className="space-y-3 sm:col-span-2">
          {children?.(form)}
          <Alert>{form.error}</Alert>
          <button className="btn-primary" disabled={form.busy}>{form.busy ? 'Saving…' : saveLabel}</button>
        </div>
      </form>
    </Modal>
  );
}

export const patchAndReload = (state, url, body) => async () => { await api.patch(url, body); await state.reload(); };

// Quick action button that reports failures instead of hiding them.
export function Action({ run, children, className = 'btn-quiet btn-sm' }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return (
    <>
      <button type="button" className={className} disabled={busy} onClick={async () => {
        setBusy(true); setError('');
        try { await run(); } catch (err) { setError(err.userMessage || err.message); }
        setBusy(false);
      }}>{children}</button>
      {error && <span role="alert" className="text-danger">{error}</span>}
    </>
  );
}
