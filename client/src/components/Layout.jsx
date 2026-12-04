import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useApp } from '../lib/context';
import Footer from './Footer';
import { api } from '../lib/api';
import { formatDateTime } from '../lib/format';

// [address, label]. Everything is open to browse; booking, paying, rating and commenting need an account.
const GUEST_NAV = [['/', 'Home'], ['/gallery', 'Gallery'], ['/booking', 'Prices and booking'], ['/prints', 'Prints'], ['/reviews', 'Reviews'], ['/about', 'About'], ['/#contact', 'Contact']];
const MEMBER_NAV = [['/', 'Home'], ['/gallery', 'Gallery'], ['/booking', 'Prices and booking'], ['/prints', 'Prints'], ['/reviews', 'Reviews'], ['/about', 'About'], ['/chat', 'Chat'], ['/enquiry', 'Contact']];

// The studio logo. To change it, replace client/public/logo.png.
export const Logo = ({ name, className = 'h-14' }) => (
  <img src="/logo.png" alt={name || 'Fun Photography World'} width="238" height="91" className={`w-auto ${className}`} />
);

export function NotificationBell() {
  const { notes, markNotesRead, dismissNote } = useApp();
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const location = useLocation();
  useEffect(() => setOpen(false), [location]);
  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => { if (e.key === 'Escape' || (e.type === 'pointerdown' && !ref.current.contains(e.target))) setOpen(false); };
    window.addEventListener('keydown', close);
    window.addEventListener('pointerdown', close);
    return () => { window.removeEventListener('keydown', close); window.removeEventListener('pointerdown', close); };
  }, [open]);
  return (
    <div ref={ref} className="relative">
      <button className="btn-quiet btn-sm" aria-expanded={open} onClick={() => setOpen(!open)}>
        Alerts{notes.unread > 0 && <span className="rounded-full bg-gold px-2 text-black">{notes.unread}<span className="sr-only"> unread</span></span>}
      </button>
      {open && (
        <div className="fixed inset-x-3 top-16 z-40 max-h-[70dvh] overflow-y-auto rounded-xl border border-line bg-paper p-3 text-ink shadow-xl sm:absolute sm:inset-x-auto sm:right-0 sm:top-12 sm:w-96">
          <div className="flex items-center justify-between pb-2"><strong>Notifications</strong>{notes.unread > 0 && <button className="link" onClick={markNotesRead}>Mark all read</button>}</div>
          {!notes.items.length && <p className="text-muted">Nothing new.</p>}
          <ul>
            {notes.items.map((n) => (
              <li key={n.id} className={`flex gap-2 border-t border-line py-2 ${n.readAt ? '' : 'font-semibold'}`}>
                <Link to={n.link || '/account'} className="min-w-0 flex-1" onClick={() => setOpen(false)}>
                  <span className="block">{n.title}</span>
                  <span className="block truncate text-sm font-normal text-muted">{n.body}</span>
                  <span className="block text-sm font-normal text-muted">{formatDateTime(n.createdAt)}</span>
                </Link>
                <button className="self-start text-sm font-normal underline" onClick={() => dismissNote(n.id)}>Dismiss<span className="sr-only"> {n.title}</span></button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

export function Toast() {
  const { toast, setToast } = useApp();
  return (
    <div role="status" aria-live="polite" className="fixed bottom-4 right-4 z-50 max-w-[calc(100%-2rem)] sm:max-w-sm">
      {toast && (
        <div className="rounded-xl border border-gold bg-deep p-4 text-white shadow-xl">
          <Link to={toast.link || '/account'} className="block font-semibold underline underline-offset-4" onClick={() => setToast(null)}>{toast.title}</Link>
          <p className="line-clamp-2 text-muted">{toast.body}</p>
          <button className="mt-1 text-sm underline" onClick={() => setToast(null)}>Dismiss</button>
        </div>
      )}
    </div>
  );
}

// On navigation: scroll up and move focus to the new content, and count the visit.
export function useRouteEffects() {
  const { pathname, hash, key } = useLocation();
  const { ready } = useApp();
  const first = useRef(true);
  const counted = useRef('');
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    window.scrollTo(0, 0);
    document.getElementById('main')?.focus({ preventScroll: true });
  }, [pathname]);
  // Links such as /#services scroll to that part of the page.
  useEffect(() => {
    if (!hash) return undefined;
    const timer = setTimeout(() => {
      const el = document.getElementById(hash.slice(1));
      el?.scrollIntoView();
      el?.focus({ preventScroll: true });
    }, 50);
    return () => clearTimeout(timer);
  }, [hash, key]);
  useEffect(() => {
    if (!ready || counted.current === pathname || pathname.startsWith('/admin') || pathname === '/reset-password') return;
    counted.current = pathname;
    api.post('/analytics/view', { path: pathname }).catch(() => {});
  }, [pathname, ready]);
}

export default function Layout() {
  const { settings, user, signOut } = useApp();
  const [menu, setMenu] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  useRouteEffects();
  useEffect(() => setMenu(false), [location.key]);
  const linkClass = ({ isActive }) => `block rounded-full px-3 py-2 font-semibold ${isActive ? 'bg-gold text-black' : 'text-white hover:bg-white/10'}`;

  return (
    <div className="flex min-h-dvh flex-col">
      <a href="#main" className="skip-link btn-amber">Skip to content</a>
      <header className="relative z-30 border-b border-line bg-deep text-white">
        <div className="wrap !max-w-7xl flex flex-wrap items-center gap-x-3 py-3">
          <Link to="/" className="mr-auto"><Logo name={settings.studioName} /></Link>
          <button className="btn btn-sm border-white/50 xl:hidden" aria-expanded={menu} aria-controls="site-nav" onClick={() => setMenu(!menu)}>Menu</button>
          <nav id="site-nav" aria-label="Main" className={`${menu ? 'block' : 'hidden'} order-last w-full pt-3 xl:order-none xl:block xl:w-auto xl:pt-0`}>
            <ul className="xl:flex">
              {(user ? MEMBER_NAV : GUEST_NAV).map(([to, label]) => (
                <li key={label}>
                  {to.includes('#')
                    ? <Link to={to} className={linkClass({ isActive: false })}>{label}</Link>
                    : <NavLink to={to} end={to === '/'} className={linkClass}>{label}</NavLink>}
                </li>
              ))}
            </ul>
          </nav>
          <div className={`${menu ? 'flex' : 'hidden'} order-last w-full flex-wrap items-center gap-2 py-2 xl:order-none xl:flex xl:w-auto xl:py-0`}>
            {user ? (
              <>
                <Link className="btn-quiet btn-sm" to={user.role === 'admin' ? '/admin' : '/account'}>{user.role === 'admin' ? 'Dashboard' : 'My account'}</Link>
                <NotificationBell />
                <button className="btn btn-sm text-white underline" onClick={() => { navigate('/'); signOut(); }}>Sign out</button>
              </>
            ) : (
              <><Link className="btn btn-sm border-white/50" to="/login">Sign in</Link><Link className="btn-quiet btn-sm" to="/register">Create account</Link></>
            )}
            {user?.role !== 'admin' && <Link className="btn-primary btn-sm" to="/booking">Book a session</Link>}
          </div>
        </div>
      </header>
      <main id="main" tabIndex={-1} className="flex-1 focus:outline-none"><Outlet /></main>
      <Footer logo={<Logo name={settings.studioName} className="h-20" />} />
      <Toast />
    </div>
  );
}
