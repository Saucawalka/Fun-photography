import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useApp } from '../lib/context';
import { useMeta } from '../lib/hooks';
import { imageUrl } from '../lib/media';
import { PageHead } from '../components/ui';

export default function About() {
  const { settings: s } = useApp();
  useMeta('About', `About ${s.photographerName} of ${s.studioName}: biography, achievements and contact details.`, s.studioName);
  // Structured data helps search engines show the studio's details.
  useEffect(() => {
    const el = document.createElement('script');
    el.type = 'application/ld+json';
    el.textContent = JSON.stringify({
      '@context': 'https://schema.org', '@type': 'ProfessionalService', name: s.studioName, description: s.seoDescription,
      email: s.email, telephone: s.phone || undefined, address: s.address || undefined, url: window.location.origin,
      founder: { '@type': 'Person', name: s.photographerName }, sameAs: [s.instagram, s.facebook].filter(Boolean),
    });
    document.head.append(el);
    return () => el.remove();
  }, [s]);
  return (
    <>
      <PageHead title={s.aboutHeading} />
      <div className="wrap grid items-start gap-10 md:grid-cols-[1fr_1.4fr]">
        {s.portraitUrl
          ? <img src={imageUrl(s.portraitUrl, 800)} alt={`Portrait of ${s.photographerName}`} className="w-full rounded-md object-cover" />
          : <div className="flex aspect-[4/5] items-center justify-center rounded-md bg-deep p-6 text-center text-mist">The photographer's portrait will appear here.</div>}
        <div className="space-y-10">
          <section aria-labelledby="bio"><h2 id="bio">{s.photographerName}</h2><p className="mt-3 max-w-prose whitespace-pre-line">{s.biography}</p></section>
          {s.achievements.length > 0 && (
            <section aria-labelledby="ach"><h2 id="ach">Achievements</h2><ul className="mt-3 list-disc space-y-1 pl-5 marker:text-cyan">{s.achievements.map((a) => <li key={a}>{a}</li>)}</ul></section>
          )}
          <section aria-labelledby="contact">
            <h2 id="contact">Contact</h2>
            <address className="mt-3 space-y-1 not-italic">
              {s.email && <p>Email: <a className="link" href={`mailto:${s.email}`}>{s.email}</a></p>}
              {s.phone && <p>Phone: <a className="link" href={`tel:${s.phone.replace(/\s/g, '')}`}>{s.phone}</a></p>}
              {s.address && <p>Based in: {s.address}</p>}
            </address>
            <div className="mt-5 flex flex-wrap gap-3"><Link className="btn-primary" to="/booking">Book a session</Link><Link className="btn-quiet" to="/enquiry">Send an enquiry</Link></div>
          </section>
        </div>
      </div>
    </>
  );
}
