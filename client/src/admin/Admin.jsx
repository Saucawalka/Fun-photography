import { useEffect, useState } from 'react';
import { Link, NavLink, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { useApp } from '../lib/context';
import { useMeta } from '../lib/hooks';
import { Logo, NotificationBell, Toast, useRouteEffects } from '../components/Layout';
import Overview from './Overview';
import Projects, { ProjectEditor } from './Projects';
import Promos from './Promos';
import Requests from './Requests';
import { Availability, Bookings } from './Schedule';
import { Comments, Reviews, Testimonials } from './Moderation';
import Packages from './Packages';
import Payments from './Payments';
import Enquiries from './Enquiries';
import { AdminChat, Customers } from './People';
import { Security, SiteContent } from './Settings';

const PAGES = [
  ['', 'Overview', Overview], ['bookings', 'Bookings', Bookings], ['payments', 'Payments', Payments], ['requests', 'Booking requests', Requests], ['packages', 'Packages and prices', Packages], ['availability', 'Availability', Availability],
  ['chat', 'Chat', AdminChat], ['enquiries', 'Enquiries', Enquiries], ['projects', 'Projects', Projects], ['promos', 'Promos', Promos],
  ['reviews', 'Reviews', Reviews], ['testimonials', 'Reviews from messages', Testimonials], ['comments', 'Comments and ratings', Comments], ['customers', 'Customers', Customers],
  ['content', 'Site content', SiteContent], ['security', 'Security', Security],
];

export default function Admin() {
  const { settings, signOut } = useApp();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [menu, setMenu] = useState(false);
  useRouteEffects();
  useEffect(() => setMenu(false), [pathname]);
  const current = PAGES.find(([p]) => pathname.replace(/\/$/, '') === `/admin${p ? `/${p}` : ''}`)
    || (pathname.startsWith('/admin/projects/') ? ['projects', 'Project'] : null);
  useMeta(`${current?.[1] || 'Dashboard'}, dashboard`, undefined, settings.studioName);
  useEffect(() => {
    const robots = Object.assign(document.createElement('meta'), { name: 'robots', content: 'noindex' });
    document.head.append(robots);
    return () => robots.remove();
  }, []);

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[15rem_1fr]">
      <a href="#main" className="skip-link btn-amber">Skip to content</a>
      <header className="bg-deep p-4 text-white lg:sticky lg:top-0 lg:h-dvh lg:overflow-y-auto">
        <div className="flex items-center justify-between gap-2">
          <Logo name={settings.studioName} />
          <button className="btn btn-sm border-white/50 lg:hidden" aria-expanded={menu} aria-controls="admin-nav" onClick={() => setMenu(!menu)}>Menu</button>
        </div>
        <div id="admin-nav" className={`${menu ? 'block' : 'hidden'} lg:block`}>
          <nav aria-label="Dashboard" className="mt-4">
            <ul>{PAGES.map(([p, label]) => <li key={p}><NavLink to={`/admin${p ? `/${p}` : ''}`} end={p !== 'projects'} className={({ isActive }) => `block rounded-lg px-3 py-2 font-semibold ${isActive ? 'bg-gold text-black' : 'hover:bg-white/10'}`}>{label}</NavLink></li>)}</ul>
          </nav>
          <div className="mt-4 space-y-2 border-t border-white/25 pt-4">
            <Link className="block underline" to="/">View website</Link>
            <button className="underline" onClick={async () => { await signOut(); navigate('/admin/login'); }}>Sign out</button>
          </div>
        </div>
      </header>
      <div className="min-w-0">
        <div className="flex justify-end px-4 pt-4 sm:px-8"><NotificationBell /></div>
        <main id="main" tabIndex={-1} className="mx-auto max-w-6xl px-4 pb-16 pt-2 focus:outline-none sm:px-8">
          <Routes>
            {PAGES.map(([p, , Page]) => <Route key={p} path={p} element={<Page />} />)}
            <Route path="projects/:id" element={<ProjectEditor />} />
            <Route path="*" element={<p>Page not found. <Link className="link" to="/admin">Back to overview</Link></p>} />
          </Routes>
        </main>
      </div>
      <Toast />
    </div>
  );
}
