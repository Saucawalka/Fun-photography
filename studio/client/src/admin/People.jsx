import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../lib/api';
import { useApp } from '../lib/context';
import { useFetch } from '../lib/hooks';
import { formatDate } from '../lib/format';
import ChatThread from '../components/ChatThread';
import { ConfirmButton, Loaded } from '../components/ui';
import { Action, Badge, EditModal, FilteredList, Title, useAdminList } from './shared';

export function AdminChat() {
  const { socket } = useApp();
  const [params, setParams] = useSearchParams();
  const selected = Number(params.get('c')) || null;
  const state = useFetch('/admin/chats');
  const [q, setQ] = useState('');
  const { reload } = state;
  useEffect(() => {
    if (!socket) return undefined;
    const events = ['chat:message', 'chat:read', 'chat:updated', 'chat:deleted', 'connect'];
    events.forEach((e) => socket.on(e, reload));
    return () => events.forEach((e) => socket.off(e, reload));
  }, [socket, reload]);
  return (
    <>
      <Title>Chat</Title>
      <Loaded state={state}>{(threads) => {
        const current = threads.find((t) => t.customer.id === selected);
        const shown = threads.filter((t) => `${t.customer.name} ${t.customer.email}`.toLowerCase().includes(q.toLowerCase()));
        return (
          <div className="grid gap-4 lg:grid-cols-[18rem_1fr]">
            <div className={current ? 'hidden lg:block' : ''}>
              <input type="search" className="input mb-2" placeholder="Find a customer" aria-label="Find a customer" value={q} onChange={(e) => setQ(e.target.value)} />
              <ul className="max-h-[65dvh] overflow-y-auto rounded-xl border border-line bg-paper">
                {!shown.length && <li className="p-4 text-muted">No customers found.</li>}
                {shown.map((t) => (
                  <li key={t.customer.id} className="border-b border-line">
                    <button className={`block w-full px-4 py-3 text-left ${selected === t.customer.id ? 'bg-mist' : 'hover:bg-wall'}`} aria-current={selected === t.customer.id} onClick={() => setParams({ c: t.customer.id })}>
                      <span className="flex justify-between gap-2"><strong className="truncate">{t.customer.name}</strong>{t.unread > 0 && <span className="rounded-full bg-amber px-2 text-sm font-bold">{t.unread}<span className="sr-only"> unread</span></span>}</span>
                      <span className="block truncate text-muted">{t.last ? t.last.body : 'No messages yet'}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
            <div>
              {current ? (
                <>
                  <button className="btn-quiet btn-sm mb-2 lg:hidden" onClick={() => setParams({})}>All conversations</button>
                  <ChatThread key={current.customer.id} customerId={current.customer.id} asAdmin title={`${current.customer.name} (${current.customer.email})`} />
                </>
              ) : <p className="panel hidden text-muted lg:block">Choose a customer to open the conversation.</p>}
            </div>
          </div>
        );
      }}</Loaded>
    </>
  );
}

export function Customers() {
  const state = useAdminList('/admin/users');
  const navigate = useNavigate();
  const [editing, setEditing] = useState(null);
  return (
    <>
      <Title>Customers</Title>
      <Loaded state={state}>{(rows) => (
        <FilteredList rows={rows} match={(u) => `${u.name} ${u.email} ${u.phone}`} empty="No customer accounts yet.">
          {(u) => (
            <li key={u.id} className="panel">
              <div className="flex flex-wrap justify-between gap-2"><h2 className="!text-lg">{u.name}</h2>{u.disabled && <Badge value="disabled" />}</div>
              <p className="break-words text-muted">{u.email}{u.phone && `, ${u.phone}`}. Joined {formatDate(u.createdAt)}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button className="btn-quiet btn-sm" onClick={() => navigate(`/admin/chat?c=${u.id}`)}>Message</button>
                <button className="btn-quiet btn-sm" onClick={() => setEditing(u)}>Edit</button>
                <Action run={async () => { await api.patch(`/admin/users/${u.id}`, { disabled: !u.disabled }); await state.reload(); }}>{u.disabled ? 'Enable account' : 'Disable account'}</Action>
                <ConfirmButton confirm="Delete account and its history" onConfirm={async () => { await api.delete(`/admin/users/${u.id}`); await state.reload(); }}>Delete</ConfirmButton>
              </div>
            </li>
          )}
        </FilteredList>
      )}</Loaded>
      {editing && <EditModal title="Edit customer" onClose={() => setEditing(null)} initial={{ name: editing.name, phone: editing.phone }}
        fields={[{ name: 'name', label: 'Name', required: true, wide: true }, { name: 'phone', label: 'Phone', wide: true }]}
        onSave={async (v) => { await api.patch(`/admin/users/${editing.id}`, v); await state.reload(); }} />}
    </>
  );
}
