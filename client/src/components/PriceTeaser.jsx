import { Link } from 'react-router-dom';
import { useFetch } from '../lib/hooks';
import { money } from '../lib/format';
import { sections } from '../lib/packages';

const BLURB = {
  'Portrait photography': 'Mini, Classic, Premium and Luxury portrait sessions.',
  'Outdoor photography': 'Solo, couple and creative location shoots.',
  'Special shoots': 'Birthday, graduation, maternity, couple and family shoots.',
  'Event photography': 'Events from 2 hours to a full day, and weddings.',
};

// "From" prices for each kind of shoot, so visitors see what things cost without signing in.
export default function PriceTeaser({ heading = 'h2', title = 'Prices', intro, place }) {
  const state = useFetch('/packages');
  const H = heading;
  const parts = sections(state.data?.packages || []);
  const seasonal = [...new Map((state.data?.packages || []).filter((p) => p.inSeason).map((p) => [p.family || p.name, p])).values()];
  if (state.loading || !parts.length) return null;
  const query = (c) => `/booking?category=${encodeURIComponent(c)}${place ? `&place=${place}` : ''}#packages`;
  return (
    <section id="prices" tabIndex={-1} aria-labelledby="prices-title" className="wrap scroll-mt-6 pt-20 focus:outline-none">
      <H id="prices-title" className="text-2xl font-semibold sm:text-3xl">{title}</H>
      <p className="mt-2 max-w-2xl text-muted">{intro || 'Clear starting prices, and you can always negotiate with the photographer. A 50% deposit secures your date.'}</p>
      {seasonal.length > 0 && (
        <p className="mt-4 rounded-lg border border-gold bg-mist/40 px-4 py-3">
          <strong className="text-gold">On now:</strong> {seasonal.map((p) => `${p.family || p.name} (${p.season})`).join(', ')}.
        </p>
      )}
      <ul className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {parts.map((s) => (
          <li key={s.category} className="flex flex-col rounded-xl border border-line bg-paper p-5">
            <h3 className="!text-xl">{s.category}</h3>
            <p className="mt-1 text-sm text-muted">{BLURB[s.category] || ''}</p>
            <p className="mt-3 text-muted">from</p>
            <p className="font-display text-3xl font-bold text-gold">{money(s.from, 'NGN')}</p>
            <Link className="btn-quiet btn-sm mt-auto self-start" to={query(s.category)}>See packages<span className="sr-only"> for {s.category}</span></Link>
          </li>
        ))}
      </ul>
      <p className="mt-5"><Link className="btn-primary" to={`/booking${place ? `?place=${place}` : ''}`}>See the full price list and book</Link></p>
    </section>
  );
}
