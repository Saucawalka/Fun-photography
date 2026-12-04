import { useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useApp } from '../lib/context';
import { useFetch, useMeta } from '../lib/hooks';
import HeroCarousel from '../components/HeroCarousel';
import PriceTeaser from '../components/PriceTeaser';
import ProjectCard from '../components/ProjectCard';
import Promos from '../components/Promos';
import WhatsAppButton from '../components/WhatsAppButton';
import { Empty, Loaded } from '../components/ui';

// What signed-in visitors see as Home: current offers, the portfolio and booking.
export default function MemberHome() {
  const { settings, user, notes } = useApp();
  const isCustomer = user.role !== 'admin';
  const media = useFetch('/portfolio');
  const projects = useFetch('/projects');
  const promos = useFetch('/promos');
  const requests = useFetch(isCustomer ? '/requests' : null);
  const { hash, key } = useLocation();
  useMeta('Portfolio', settings.seoDescription, settings.studioName);

  const newest = notes.items[0]?.id;
  const reloadRequests = requests.reload;
  useEffect(() => { if (newest) reloadRequests(); }, [newest, reloadRequests]);

  // Content above the booking section loads late, so line it up again once it has arrived.
  const loading = media.loading || projects.loading || promos.loading;
  useEffect(() => {
    if (hash && !loading) document.getElementById(hash.slice(1))?.scrollIntoView({ behavior: 'instant' });
  }, [hash, key, loading]);

  const items = media.data || [];
  const featured = items.filter((i) => i.featured);
  const slides = (featured.length ? featured : items).slice(0, 8);
  const waiting = (requests.data || []).filter((r) => r.status === 'open' && r.waitingOn === 'customer').length;

  return (
    <>
      {waiting > 0 && (
        <div className="wrap pt-4">
          <p role="status" className="panel !border-gold">The studio has replied to your booking proposal. <Link className="link" to="/account#requests">See the new offer</Link></p>
        </div>
      )}
      <Promos promos={promos.data} />
      <div className="reel-band">
        <div className="wrap pb-8 pt-8 text-white sm:pt-10">
          <p className="mb-2 text-lg text-gold">Welcome, {user.name.split(' ')[0]}</p>
          <h1 className="max-w-5xl !text-[clamp(2.5rem,6vw,4.5rem)] !font-extrabold">{settings.heroHeading}</h1>
          <div className="mt-5 flex flex-wrap items-end justify-between gap-5">
            <p className="max-w-xl text-xl text-muted">{settings.heroText}</p>
            <div className="flex flex-wrap gap-3">
              <Link to="/booking" className="btn-amber">Book a session</Link>
              <Link to="/gallery" className="btn border-white/60 text-white hover:bg-white/10">Open the gallery</Link>
            </div>
          </div>
        </div>
        {slides.length > 0 ? <HeroCarousel items={slides} /> : <div className="h-36" />}
      </div>
      <section aria-labelledby="latest" className="wrap pt-12">
        <div className="flex flex-wrap items-baseline justify-between gap-4"><h2 id="latest">Latest projects</h2><Link className="link" to="/gallery">See every project</Link></div>
        <div className="mt-5">
          <Loaded state={projects}>{(list) => (list.length
            ? <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{list.slice(0, 6).map((p) => <ProjectCard key={p.id} project={p} heading="h3" />)}</ul>
            : <Empty>New work is on its way.</Empty>)}</Loaded>
        </div>
      </section>
      <PriceTeaser title="Prices and booking" />
      <section aria-labelledby="ready" className="wrap py-16"><div className="panel flex flex-wrap items-center justify-between gap-4 !border-gold"><div><h2 id="ready" className="!text-2xl">Ready to book?</h2><p className="text-muted">Pick a package, choose a date and pay a deposit. Or negotiate the price with the photographer.</p></div><Link className="btn-primary" to="/booking">Book a session</Link></div></section>
      <WhatsAppButton />
    </>
  );
}
