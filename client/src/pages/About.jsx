import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useApp } from '../lib/context';
import { useMeta } from '../lib/hooks';
import { imageUrl } from '../lib/media';

// To change the About page wording, edit the text below.
const STORY = [
  'Funex began learning photography in 2014 and finished her training in December 2016. She then worked as a photo editor in a photo lab and gained hands-on experience in a photography studio.',
  'After furthering her education from 2019 to 2023, she started out as a mobile photographer in 2023, specialising in portraits and framing. With passion, consistency and very little equipment, it grew into Fun Photography World.',
  'Today she is a professional photographer with bigger dreams, and a simple aim: to capture beautiful moments and turn them into timeless memories.',
];

const APPROACH = [
  ['Sets built for the occasion', "Themed sets for babies and birthdays, cream arches and flower walls for portraits, chosen to suit what you're celebrating."],
  ['Direction on the day', 'Clear guidance through the shoot, so you never have to wonder where to stand or what to do with your hands.'],
  ['Retouched with care', 'Your photos are edited for light, colour and skin, while still looking like you.'],
];

const PROMISE = [
  ['Capture', "The real moment: the laugh between poses, a baby's first grin, the look between two people."],
  ['Create', 'The look around it: set, light, pose and edit, planned so the picture feels like the occasion.'],
  ['Preserve', 'Something to keep: framed prints and photobooks that last beyond the phone screen.'],
];

const DESCRIPTION = 'Meet Funex (Ishola Taiwo), the photographer behind Fun Photography World. Based in Ibadan and shooting in Lagos and across Nigeria.';

export default function About() {
  const { settings: s } = useApp();
  useMeta('Meet Funex', DESCRIPTION, s.studioName);
  const achievements = s.achievements.filter((a) => !a.startsWith('Placeholder'));
  const email = s.email.endsWith('@example.com') ? '' : s.email;

  // Structured data helps search engines show the studio's details.
  useEffect(() => {
    const el = document.createElement('script');
    el.type = 'application/ld+json';
    el.textContent = JSON.stringify({
      '@context': 'https://schema.org', '@type': 'ProfessionalService', name: 'Fun Photography World', description: DESCRIPTION,
      email: email || undefined, telephone: s.phone || undefined, url: window.location.origin,
      address: { '@type': 'PostalAddress', addressLocality: 'Ibadan', addressCountry: 'NG' },
      founder: { '@type': 'Person', name: 'Ishola Taiwo', alternateName: 'Funex' },
      sameAs: [s.instagram, s.facebook].filter(Boolean),
    });
    document.head.append(el);
    return () => el.remove();
  }, [s, email]);

  return (
    <>
      <div className={`wrap grid items-center gap-10 pt-10 sm:pt-16 ${s.portraitUrl ? 'md:grid-cols-[1.3fr_1fr]' : ''}`}>
        <header>
          <h1 className="!text-5xl sm:!text-6xl">Meet Funex</h1>
          <div className="mt-5 max-w-2xl space-y-4 text-xl">
            <p>Ishola Taiwo, known to her clients as Funex, is the photographer behind Fun Photography World.</p>
            <p>She&apos;s based in Ibadan and travels for shoots across most states in Nigeria, especially Lagos. Her work covers babies and birthdays, graduations and call to bar, portraits, fashion and weddings.</p>
          </div>
          <div className="mt-7 flex flex-wrap gap-3">
            <Link className="btn-primary" to="/booking">See prices and book</Link>
            <Link className="btn-quiet" to="/gallery">View our work</Link>
          </div>
        </header>
        {s.portraitUrl && <img src={imageUrl(s.portraitUrl, 800)} alt="Portrait of Ishola Taiwo, known as Funex" className="w-full rounded-md object-cover" />}
      </div>

      <section aria-labelledby="story" className="wrap max-w-3xl pt-16">
        <h2 id="story">The story behind Fun Photography World</h2>
        <div className="mt-5 space-y-4 text-lg">
          {STORY.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
        </div>
      </section>

      <section aria-labelledby="approach" className="wrap pt-20">
        <h2 id="approach">Approach and style</h2>
        <p className="mt-2 text-lg text-muted">Every session is planned around the occasion and the people in it.</p>
        <ul className="mt-8 grid gap-8 md:grid-cols-3">
          {APPROACH.map(([title, text]) => <li key={title} className="border-t-4 border-gold pt-4"><h3>{title}</h3><p className="mt-2">{text}</p></li>)}
        </ul>
      </section>

      <section aria-labelledby="promise" className="mt-20 bg-deep py-14 text-white">
        <div className="wrap">
          <h2 id="promise">Capture, create, preserve</h2>
          <p className="mt-2 text-lg text-muted">The three words under the Fun Photography World name describe what every shoot is for.</p>
          <ul className="mt-8 grid gap-8 md:grid-cols-3">
            {PROMISE.map(([title, text]) => <li key={title}><h3 className="!text-3xl text-amber">{title}</h3><p className="mt-2">{text}</p></li>)}
          </ul>
        </div>
      </section>

      <div className="wrap grid gap-10 pt-16 md:grid-cols-2">
        {achievements.length > 0 && (
          <section aria-labelledby="ach"><h2 id="ach">Achievements</h2><ul className="mt-3 list-disc space-y-1 pl-5 marker:text-gold">{achievements.map((a) => <li key={a}>{a}</li>)}</ul></section>
        )}
        <section aria-labelledby="contact">
          <h2 id="contact">Contact Funex</h2>
          <address className="mt-3 space-y-1 not-italic">
            {email && <p>Email: <a className="link" href={`mailto:${email}`}>{email}</a></p>}
            {s.phone && <p>Phone: <a className="link" href={`tel:${s.phone.replace(/\s/g, '')}`}>{s.phone}</a></p>}
            <p>Based in Ibadan. Shooting in Lagos too.</p>
          </address>
          <Link className="btn-quiet mt-5" to="/enquiry">Send an enquiry</Link>
        </section>
      </div>
    </>
  );
}
