import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useApp } from '../lib/context';
import { useMeta } from '../lib/hooks';
import { contactDetails } from '../lib/contact';
import PriceTeaser from '../components/PriceTeaser';

const SHOOTS = [
  ['Convocation and graduation', 'Gown-and-cap portraits on campus or in a styled set, from the graduation shoot packages.'],
  ['Detty December and Christmas', 'Couple and family shoots for the festive season. Dates fill early, so book ahead.'],
  ['Weddings and events', 'Wedding, birthday, naming and corporate coverage, from 2 hours to a full day.'],
  ['Portraits and outdoor shoots', 'Solo, couple and creative location shoots at a place you choose in Lagos.'],
  ['Birthdays and maternity', 'Birthday and maternity shoots with themed or simple sets and clear direction.'],
];

const DESCRIPTION = 'Photographer for shoots in Lagos: convocation, Detty December, weddings, birthdays, maternity, couple and family portraits. See prices and book Fun Photography World online.';

export default function Lagos() {
  const { settings } = useApp();
  const contact = contactDetails(settings);
  useMeta('Photographer for Lagos shoots', DESCRIPTION, settings.studioName);
  useEffect(() => {
    const el = document.createElement('script');
    el.type = 'application/ld+json';
    el.textContent = JSON.stringify({
      '@context': 'https://schema.org', '@type': 'ProfessionalService', name: 'Fun Photography World', description: DESCRIPTION,
      telephone: contact.phone, url: window.location.origin, areaServed: [{ '@type': 'City', name: 'Lagos' }, { '@type': 'City', name: 'Ibadan' }],
      address: { '@type': 'PostalAddress', addressLocality: 'Ibadan', addressCountry: 'NG' }, sameAs: [contact.instagram, contact.tiktok].filter(Boolean),
    });
    document.head.append(el);
    return () => el.remove();
  }, [contact.phone, contact.instagram, contact.tiktok]);
  const wa = `${contact.whatsapp}?text=${encodeURIComponent('Hello, I would like a photo shoot in Lagos. Please share available dates.')}`;
  return (
    <>
      <header className="bg-deep">
        <div className="wrap py-14">
          <p className="text-lg text-gold">Fun Photography World in Lagos</p>
          <h1 className="mt-2 max-w-3xl !text-[clamp(2.5rem,6vw,4.25rem)] !font-extrabold">Photography in Lagos, planned around you</h1>
          <p className="mt-5 max-w-2xl text-xl text-muted">Funex is based in Ibadan and travels to Lagos for shoots. Pick a package, choose Lagos as your location, and we agree the place and time together.</p>
          <div className="mt-7 flex flex-wrap gap-3">
            <Link className="btn-primary" to="/booking?place=Lagos">Book a Lagos shoot</Link>
            <a className="btn-quiet" href={wa} target="_blank" rel="noopener noreferrer">Ask about dates on WhatsApp</a>
          </div>
        </div>
      </header>
      <section aria-labelledby="shoots" className="wrap pt-16">
        <h2 id="shoots">Popular shoots in Lagos</h2>
        <ul className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {SHOOTS.map(([title, text]) => <li key={title} className="panel"><h3>{title}</h3><p className="mt-2 text-muted">{text}</p></li>)}
        </ul>
      </section>
      <PriceTeaser heading="h2" title="Prices for Lagos shoots" place="Lagos" intro="The same price list applies in Lagos. A transport fee may apply depending on the location, and it is agreed with you before you pay." />
      <section aria-labelledby="how" className="wrap pt-16">
        <h2 id="how">How booking a Lagos shoot works</h2>
        <ol className="mt-6 grid gap-5 md:grid-cols-4">
          {[['Choose a package', 'See the prices and pick what suits the occasion.'], ['Say it is in Lagos', 'Choose Lagos as the location and tell us where you have in mind.'], ['Agree the details', 'Negotiate the price, date and transport with the photographer.'], ['Pay the deposit', `A ${settings.depositPercent || 50}% deposit secures your date. Pay the balance before your final pictures are delivered.`]].map(([t, d], i) => (
            <li key={t} className="border-t-4 border-gold pt-3"><p className="font-display text-3xl font-bold text-gold">{i + 1}</p><h3 className="!text-lg">{t}</h3><p className="text-muted">{d}</p></li>
          ))}
        </ol>
      </section>
      <section className="wrap py-16"><div className="panel flex flex-wrap items-center justify-between gap-4"><div><h2 className="!text-2xl">See the work first</h2><p className="text-muted">Browse finished projects, rate them and read what clients say.</p></div><Link className="btn-primary" to="/gallery">Open the gallery</Link></div></section>
    </>
  );
}
