import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useApp } from '../lib/context';
import { useMeta } from '../lib/hooks';
import { imageUrl } from '../lib/media';

// To change the About page wording, edit the text below.
const TIMELINE = [
  ['2014', 'Starts learning photography'],
  ['2016', 'Completes her training in December'],
  ['2017–2018', 'Photo editor in a photo lab, with hands-on studio experience'],
  ['2019–2023', 'Furthers her education'],
  ['2023', 'Starts out as a mobile photographer: portraits and framing'],
  ['Today', 'Professional photographer and founder of Fun Photography World'],
];

const STORY = [
  'Every great journey begins with a dream, a passion, and the courage to take the first step.',
  'The story of the CEO and founder of Fun Photography World began in 2014, when she started learning the art of photography. Her learning journey continued until December 2016, when she had gained the foundational skills and knowledge needed to pursue her passion.',
  'After completing her training, she began working as a photo editor in a photo lab, while also gaining practical experience working in a photography studio. She spent two years building her skills, gaining experience, and understanding the art of capturing and creating beautiful memories.',
  'In 2019, she decided to further her education, embarking on an academic journey that lasted until 2023. Even while pursuing her education, her passion for photography remained alive.',
  'After completing her studies, she began her photography journey as a mobile photographer, specializing in portrait photography and framing. What started with a passion, determination, and the little resources available gradually grew into something bigger.',
  'Today, that journey has taken another beautiful turn. From learning photography, working as an editor, gaining studio experience, pursuing education, and starting out as a mobile photographer, she has now upgraded into a professional photographer.',
  'Fun Photography World is more than just a photography brand; it is a story of growth, passion, consistency, courage, and the willingness to evolve.',
  'And this is only the beginning. Her journey continues, with bigger dreams, greater creativity, and a vision to capture beautiful moments and turn them into timeless memories.',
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

const DESCRIPTION = 'Meet Funex (Ishola Taiwo), the photographer behind Fun Photography World. Based in Ibadan and travelling across Nigeria.';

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
            <Link className="btn-primary" to="/booking">Book a session</Link>
            <Link className="btn-quiet" to="/gallery">View our work</Link>
          </div>
        </header>
        {s.portraitUrl && <img src={imageUrl(s.portraitUrl, 800)} alt="Portrait of Ishola Taiwo, known as Funex" className="w-full rounded-md object-cover" />}
      </div>

      <section aria-labelledby="story" className="wrap pt-20">
        <h2 id="story">The story behind Fun Photography World</h2>
        <div className="mt-8 grid items-start gap-12 lg:grid-cols-[1fr_1.4fr]">
          <ol className="border-l-2 border-gold">
            {TIMELINE.map(([year, event]) => (
              <li key={year} className="relative pb-7 pl-6 last:pb-0">
                <span aria-hidden="true" className="absolute -left-[7px] top-2 size-3 rounded-full bg-gold" />
                <p className="font-display text-2xl font-bold text-gold">{year}</p>
                <p>{event}</p>
              </li>
            ))}
          </ol>
          <div className="max-w-prose space-y-4">
            {STORY.map((paragraph, i) => <p key={paragraph} className={i === 0 ? 'font-display text-2xl font-semibold leading-snug' : ''}>{paragraph}</p>)}
          </div>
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
            <p>Based in Ibadan, Nigeria</p>
          </address>
          <Link className="btn-quiet mt-5" to="/enquiry">Send an enquiry</Link>
        </section>
      </div>
    </>
  );
}
