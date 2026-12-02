import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../lib/api';
import { useApp } from '../lib/context';
import { formatDate, formatTime, dayKey } from '../lib/format';
import { Alert, ConfirmButton, Spinner } from './ui';

// Used by customers (their own thread) and by the owner (any thread).
export default function ChatThread({ customerId, asAdmin = false, title }) {
  const { socket } = useApp();
  const [messages, setMessages] = useState(null);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState('');
  const [typing, setTyping] = useState(false);
  const [connected, setConnected] = useState(false);
  const [sending, setSending] = useState(false);
  const [editing, setEditing] = useState(null);
  const box = useRef(null);
  const typingSent = useRef(0);
  const base = asAdmin ? `/admin/chats/${customerId}` : '/chat';

  const markRead = useCallback(() => {
    if (document.visibilityState === 'visible') api.post(`${base}/read`).catch(() => {});
  }, [base]);
  const load = useCallback(async () => {
    try {
      const { data } = await api.get(`${base}/messages`);
      setMessages(data);
      markRead();
    } catch (err) { setError(err.userMessage); }
  }, [base, markRead]);
  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    if (!socket) return undefined;
    let timer;
    const mine = (m) => m.customerId === customerId;
    const add = (m) => {
      if (!mine(m)) return;
      setMessages((list) => (list && !list.some((x) => x.id === m.id) ? [...list, m] : list));
      setTyping(false);
      if (m.fromAdmin !== asAdmin) markRead();
    };
    const update = (m) => mine(m) && setMessages((l) => l?.map((x) => (x.id === m.id ? m : x)));
    const drop = (m) => mine(m) && setMessages((l) => l?.filter((x) => x.id !== m.id));
    const read = (r) => {
      if (mine(r) && r.byAdmin !== asAdmin) setMessages((l) => l?.map((x) => (x.fromAdmin === asAdmin ? { ...x, readAt: x.readAt || new Date().toISOString() } : x)));
    };
    const type = (t) => { if (mine(t)) { setTyping(true); clearTimeout(timer); timer = setTimeout(() => setTyping(false), 2500); } };
    const up = () => { setConnected(true); load(); };
    const down = () => setConnected(false);
    setConnected(socket.connected);
    const events = [['chat:message', add], ['chat:updated', update], ['chat:deleted', drop], ['chat:read', read], ['chat:typing', type], ['connect', up], ['disconnect', down]];
    events.forEach(([e, f]) => socket.on(e, f));
    document.addEventListener('visibilitychange', markRead);
    return () => { clearTimeout(timer); events.forEach(([e, f]) => socket.off(e, f)); document.removeEventListener('visibilitychange', markRead); };
  }, [socket, customerId, asAdmin, load, markRead]);

  useEffect(() => { if (box.current) box.current.scrollTop = box.current.scrollHeight; }, [messages?.length, typing]);

  const send = async (e) => {
    e?.preventDefault();
    const body = draft.trim();
    if (!body || sending) return;
    setSending(true);
    setError('');
    try {
      const res = await socket.timeout(8000).emitWithAck('chat:send', { body, ...(asAdmin && { customerId }) });
      if (res.error) throw new Error(res.error);
      setDraft('');
      setMessages((l) => (l && !l.some((x) => x.id === res.data.id) ? [...l, res.data] : l));
    } catch (err) {
      setError(err.message === 'operation has timed out' ? 'No reply from the server. Check the conversation before sending again.' : err.message);
    }
    setSending(false);
  };

  const saveEdit = async (e) => {
    e.preventDefault();
    try { await api.patch(`/admin/messages/${editing.id}`, { body: editing.body }); setEditing(null); await load(); } catch (err) { setError(err.userMessage); }
  };

  if (!messages) return error ? <Alert>{error}</Alert> : <Spinner label="Opening the conversation" />;
  const lastMine = [...messages].reverse().find((m) => m.fromAdmin === asAdmin);

  return (
    <div className="flex h-[min(68dvh,640px)] min-h-96 flex-col overflow-hidden rounded-xl border border-line bg-paper">
      {title && <div className="border-b border-line px-4 py-3 font-semibold">{title}</div>}
      <div ref={box} role="log" aria-label="Conversation" aria-live="polite" tabIndex={0} className="flex-1 space-y-2 overflow-y-auto bg-wall/60 p-4">
        {!messages.length && <p className="py-10 text-center text-muted">No messages yet. Say hello to start the conversation.</p>}
        {messages.map((m, i) => {
          const own = m.fromAdmin === asAdmin;
          const newDay = !i || dayKey(m.createdAt) !== dayKey(messages[i - 1].createdAt);
          return (
            <div key={m.id}>
              {newDay && <p className="py-2 text-center text-sm text-muted">{formatDate(m.createdAt)}</p>}
              <div className={`flex flex-col ${own ? 'items-end' : 'items-start'}`}>
                {editing?.id === m.id ? (
                  <form onSubmit={saveEdit} className="flex w-full gap-2">
                    <input className="input" aria-label="Edit message" value={editing.body} maxLength={2000} required autoFocus onChange={(e) => setEditing({ ...editing, body: e.target.value })} />
                    <button className="btn-primary btn-sm">Save</button><button type="button" className="btn-quiet btn-sm" onClick={() => setEditing(null)}>Cancel</button>
                  </form>
                ) : (
                  <div className={`max-w-[82%] whitespace-pre-wrap break-words rounded-2xl px-4 py-2 ${own ? 'bg-gold text-black' : 'border border-line bg-paper'}`}>
                    <span className="sr-only">{own ? 'You' : asAdmin ? 'Customer' : 'Studio'}: </span>{m.body}
                  </div>
                )}
                <div className="flex items-center gap-2 text-sm text-muted">
                  <span>{formatTime(m.createdAt)}{m.edited && ', edited'}{own && lastMine?.id === m.id && (m.readAt ? ', read' : ', sent')}</span>
                  {asAdmin && (
                    <>
                      {m.fromAdmin && <button type="button" className="underline" onClick={() => setEditing({ id: m.id, body: m.body })}>Edit</button>}
                      <ConfirmButton className="underline" onConfirm={async () => { await api.delete(`/admin/messages/${m.id}`); await load(); }}>Delete</ConfirmButton>
                    </>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
      <p className="h-6 px-4 text-sm text-muted" aria-live="polite">{typing ? `${asAdmin ? 'Customer' : 'Studio'} is typing…` : !connected ? 'Reconnecting…' : ''}</p>
      {error && <div className="px-3"><Alert>{error}</Alert></div>}
      <form onSubmit={send} className="flex items-end gap-2 p-3 pt-1">
        <textarea className="input max-h-32 resize-none" rows="1" aria-label="Message" placeholder="Write a message" maxLength={2000} value={draft}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) send(e); }}
          onChange={(e) => {
            setDraft(e.target.value);
            if (Date.now() - typingSent.current > 1500) { typingSent.current = Date.now(); socket?.emit('chat:typing', asAdmin ? { customerId } : {}); }
          }} />
        <button className="btn-primary" disabled={!connected || sending || !draft.trim()}>Send</button>
      </form>
    </div>
  );
}
