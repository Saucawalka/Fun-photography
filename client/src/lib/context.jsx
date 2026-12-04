import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { io } from 'socket.io-client';
import { API_URL, api, getToken, setToken } from './api';

const Ctx = createContext(null);
export const useApp = () => useContext(Ctx);

const fallbackSettings = {
  studioName: '', photographerName: '', tagline: '', heroHeading: '', heroText: '', categories: [], achievements: [],
  aboutHeading: '', biography: '', portraitUrl: '', email: '', phone: '', address: '', instagram: '', facebook: '', tiktok: '', depositPercent: 50, bankTransfer: false,
  bookingLocation: '', bookingPolicy: '', seoDescription: '', emailEnabled: false,
};

export function AppProvider({ children }) {
  const [settings, setSettings] = useState(fallbackSettings);
  const [user, setUser] = useState(null);
  const [ready, setReady] = useState(!getToken());
  const [socket, setSocket] = useState(null);
  const [online, setOnline] = useState(true);
  const [notes, setNotes] = useState({ unread: 0, items: [] });
  const [toast, setToast] = useState(null);

  const loadSettings = useCallback(() => api.get('/settings').then((r) => setSettings(r.data)).catch(() => {}), []);
  useEffect(() => { loadSettings(); }, [loadSettings]);

  useEffect(() => {
    if (getToken()) api.get('/auth/me').then((r) => setUser(r.data.user)).catch(() => {}).finally(() => setReady(true));
    const out = () => setUser(null);
    // Keeps tabs in step when someone signs in or out elsewhere.
    const sync = (e) => { if (e.key === 'studio.token') window.location.reload(); };
    window.addEventListener('studio:signed-out', out);
    window.addEventListener('storage', sync);
    return () => { window.removeEventListener('studio:signed-out', out); window.removeEventListener('storage', sync); };
  }, []);

  const loadNotes = useCallback(() => api.get('/notifications').then((r) => setNotes(r.data)).catch(() => {}), []);

  const userId = user?.id;
  useEffect(() => {
    if (!userId) { setNotes({ unread: 0, items: [] }); return undefined; }
    const s = io(API_URL, { auth: (cb) => cb({ token: getToken() }) });
    s.on('connect', () => { loadNotes(); s.emit('presence:get', {}, (r) => setOnline(Boolean(r?.data?.online))); });
    s.on('presence', (p) => setOnline(p.online));
    s.on('notification', (n) => {
      setNotes((old) => ({ unread: old.unread + 1, items: [n, ...old.items].slice(0, 30) }));
      setToast(n);
    });
    // A server-side disconnect means the session was revoked; confirm with the API.
    s.on('disconnect', (reason) => { if (reason === 'io server disconnect') api.get('/auth/me').then(() => s.connect()).catch(() => {}); });
    setSocket(s);
    return () => { s.disconnect(); setSocket(null); };
  }, [userId, loadNotes]);

  useEffect(() => {
    if (!toast) return undefined;
    const t = setTimeout(() => setToast(null), 6000);
    return () => clearTimeout(t);
  }, [toast]);

  const signIn = ({ token, user: u }) => { setToken(token); setUser(u); };
  const signOut = async () => {
    try { await api.post('/auth/logout'); } catch { /* the local session is cleared regardless */ }
    setToken(null);
    setUser(null);
  };
  const markNotesRead = async () => {
    await api.post('/notifications/read');
    setNotes((n) => ({ unread: 0, items: n.items.map((i) => ({ ...i, readAt: i.readAt || new Date().toISOString() })) }));
  };
  const dismissNote = async (id) => { await api.delete(`/notifications/${id}`); await loadNotes(); };

  return (
    <Ctx.Provider value={{ settings, loadSettings, user, setUser, ready, signIn, signOut, socket, online, notes, markNotesRead, dismissNote, toast, setToast }}>
      {children}
    </Ctx.Provider>
  );
}
