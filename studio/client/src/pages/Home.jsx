import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useApp } from '../lib/context';
import { useFetch, useMeta } from '../lib/hooks';
import { contactDetails } from '../lib/contact';
import Photo from '../components/Photo';
import WhatsAppButton from '../components/WhatsAppButton';
import { Modal } from '../components/ui';

// To change the home page wording or pictures, edit the lists below.
// Picture files go in client/public/home.
const HERO = [
  ['hero-1.jpg', 'Newly called lawyer in wig and bib, smiling against a black backdrop'],
  ['hero-2.jpg', 'Woman in a blue and gold boubou standing in a cream arch'],
];

const SELECTED = [
  ['work-1.jpg', 'Newborn twins asleep side by side in pink knitted hats'],
  ['work-2.jpg', "Close-up of a bride's henna-painted hands, ring and the groom's watch"],
  ['work-3.jpg', 'Woman with blonde curls in a black sparkle jumpsuit'],
  ['work-4.jpg', 'Graduate in a black suit and striped tie for a career portrait'],
  ['work-5.jpg', 'Woman in a white gele and white damask seated in a cream arched studio'],
  ['work-6.jpg', 'Woman in an orange gele and blue lace'],
  ['work-7.jpg', 'Smiling baby boy beside a cream arch and a glowing half-birthday sign'],
  ['work-8.jpg', 'Bride in a gold sequinned gown with henna'],
  ['work-9.jpg', 'Woman with bantu knots in a white halter top and denim skirt'],
];

const SOCIAL = [
  ['insta-1.jpg', 'Woman with long braids among palm leaves'],
  ['insta-2.jpg', 'Twin babies celebrating six months'],
  ['insta-3.jpg', 'Graduate in convocation gown on a magenta backdrop'],
  ['insta-4.jpg', 'Woman with blonde curls holding a birthday cake'],
  ['insta-5.jpg', 'Woman in a striped gele and blue cord lace by a window'],
  ['insta-6.jpg', 'Newly called lawyer at a desk with law books'],
  ['insta-7.jpg', 'Couple in matching light blue on a dark backdrop'],
];

const SESSIONS = [
  { name: 'Babies & Birthdays', text: 'Newborn, half-birthday and birthday shoots on themed sets, styled around your little one.', picture: SELECTED[6] },
  { name: 'Graduation & Milestones', text: 'Convocation, NYSC, call to bar and career portraits that mark the work it took to get there.', picture: SELECTED[3] },
  { name: 'Portraits', text: 'Studio and outdoor portraits, from gele and agbada to quiet everyday elegance.', picture: SELECTED[4] },
  { name: 'Fashion & Beauty', text: 'Styled looks, hair and makeup showcases, and content for brands and creators.', picture: SELECTED[2] },
  { name: 'Couples & Weddings', text: 'Pre-wedding, engagement and wedding-day portraits of the two of you.', picture: SELECTED[7] },
  { name: 'Prints & Photobooks', text: 'Framed prints and printed photobooks of your favourite pictures from any shoot.', price: 'Priced by size and finish', picture: SELECTED[1], prints: true },
];

const enquire = (name) => `/enquiry?subject=${encodeURIComponent(`Enquiry about ${name}`)}`;

function Viewer({ index, onChange }) {
  const [file, alt] = SELECTED[index];
  const step = (n) => onChange((index + n + SELECTED.length) % SELECTED.length);
  return (
    <Modal title="Selected work" onClose={() => onChange(null)} wide>
      <div onKeyDown={(e) => { if (e.key === 'ArrowRight') step(1); if (e.key === 'ArrowLeft') step(-1); }}>
        <Photo key={file} file={file} alt={alt} eager className="mx-auto max-h-[65dvh] min-h-60 w-auto max-w-full rounded-md !object-contain" />
        <p className="mt-3" aria-live="polite">{alt}</p>
        <div className="mt-3 flex justify-between"><button className="btn-quiet btn-sm" onClick={() => step(-1)}>Previous photo</button><button className="btn-quiet btn-sm" onClick={() => step(1)}>Next photo</button></div>
      </div>
    </Modal>
  );
}

export default function Home() {
  const { settings, user } = useApp();
  const contact = contactDetails(settings);
  const counts = useFetch('/portfolio/counts').data || {};
  const [open, setOpen] = useState(null);
  useMeta('Home', 'Fun Photography World: portraits, babies, graduations and weddings in Ibadan and across Nigeria. Capture, create, preserve.', settings.studioName);

  return (
    <>
      <section className="bg-deep">
        <div className="wrap grid items-center gap-10 py-12 sm:py-16 lg:grid-cols-[1.1fr_1fr]">
          <div>
            <h1 className="!text-[clamp(2.75rem,6vw,4.5rem)] !font-extrabold text-ink">Every moment,<br />a story worth keeping.</h1>
            <p className="mt-5 max-w-xl text-xl text-muted">Portraits, babies, graduations and weddings, photographed in the studio or on location.</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link to="/booking" className="btn-primary">Book a session</Link>
              <Link to="/gallery" className="btn-quiet">View our work</Link>
            </div>
            {!user && <p className="mt-4 text-muted">Sign in to book and see every project. <Link className="link" to="/register">Create a free account</Link></p>}
          </div>
          <div className="grid grid-cols-2 items-start gap-3 sm:gap-5">
            {HERO.map(([file, alt], i) => <Photo key={file} file={file} alt={alt} eager className={`aspect-[3/4.4] w-full rounded-t-full rounded-b-lg border border-gold ${i ? 'mt-10' : ''}`} />)}
          </div>
        </div>
      </section>

      <section aria-labelledby="studio" className="wrap max-w-3xl pt-20 text-center">
        <h2 id="studio">A studio for life&apos;s dressed-up days</h2>
        <p className="mt-5 text-xl">From a baby&apos;s first six months to a call to bar, a convocation or a wedding, each shoot is planned around you: the set, the light, the poses and the final edit.</p>
        <p className="mt-4 text-xl text-muted">You arrive as yourself. You leave with photographs you&apos;ll want to print, frame and keep.</p>
        <p className="mt-6"><Link className="btn-quiet" to="/about">Meet the photographer</Link></p>
      </section>

      <section aria-labelledby="selected" className="wrap pt-20">
        <h2 id="selected">Selected work</h2>
        <p className="mt-2 max-w-2xl text-muted">A few favourites from recent shoots. Tap any photo to see it full size, or <Link className="link" to="/gallery">see every project</Link>.</p>
        <ul className="mt-7 grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3">
          {SELECTED.map(([file, alt], i) => (
            <li key={file}>
              <button type="button" onClick={() => setOpen(i)} className="group block w-full overflow-hidden rounded-md" aria-label={`See full size: ${alt}`}>
                <Photo file={file} alt={alt} className="aspect-[4/5] w-full transition-transform duration-500 group-hover:scale-105" />
              </button>
            </li>
          ))}
        </ul>
        {open !== null && <Viewer index={open} onChange={setOpen} />}
      </section>

      <section id="services" aria-labelledby="sessions" tabIndex={-1} className="wrap scroll-mt-6 pt-20">
        <h2 id="sessions">Sessions</h2>
        <p className="mt-2 max-w-2xl text-muted">Choose the kind of shoot you&apos;re planning. Send an enquiry and we&apos;ll reply with packages and available dates.</p>
        <ul className="mt-7 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {SESSIONS.map((s) => (
            <li key={s.name} className="flex flex-col overflow-hidden rounded-xl border border-line bg-paper">
              <Photo file={s.picture[0]} alt={s.picture[1]} className="aspect-[3/2] w-full" />
              <div className="flex flex-1 flex-col p-5">
                {counts[s.name] > 0 && <p className="text-gold">{counts[s.name]} photo{counts[s.name] > 1 ? 's' : ''}</p>}
                <h3>{s.name}</h3>
                <p className="mt-2">{s.text}</p>
                <p className="mt-3 font-semibold text-amber">{s.price || 'Packages on request'}</p>
                <div className="mt-auto flex flex-wrap gap-2 pt-4">
                  {!s.prints && <Link className="btn-quiet btn-sm" to={`/gallery?category=${encodeURIComponent(s.name)}`}>See samples<span className="sr-only"> of {s.name}</span></Link>}
                  <Link className="btn-primary btn-sm" to={enquire(s.name)}>Enquire<span className="sr-only"> about {s.name}</span></Link>
                </div>
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="clients" className="wrap pt-20">
        <div className="panel flex flex-wrap items-center justify-between gap-4">
          <div><h2 id="clients">What clients say</h2><p className="mt-2 text-muted">Had a shoot with Funex? Your review helps the next client decide.</p></div>
          <Link className="btn-primary" to="/reviews">Rate your shoot</Link>
        </div>
      </section>

      <section aria-labelledby="instagram" className="wrap pt-20">
        <h2 id="instagram">On Instagram</h2>
        <p className="mt-2 text-muted">New shoots go up there first. Follow <a className="link" href={contact.instagram} target="_blank" rel="noopener noreferrer">@fun_photography_world</a></p>
        <ul className="mt-6 flex snap-x gap-3 overflow-x-auto pb-3">
          {SOCIAL.map(([file, alt]) => (
            <li key={file} className="w-44 shrink-0 snap-start sm:w-52">
              <a href={contact.instagram} target="_blank" rel="noopener noreferrer" className="block overflow-hidden rounded-md" aria-label={`${alt}. Open Instagram in a new tab`}>
                <Photo file={file} alt={alt} className="aspect-square w-full" />
              </a>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="cta" className="mt-20 border-y border-gold bg-deep py-16 text-center">
        <div className="wrap max-w-3xl">
          <h2 id="cta" className="!text-4xl text-gold">Let&apos;s create beautiful memories together</h2>
          <p className="mt-4 text-lg">Tell us the occasion, your preferred date and where you&apos;d like to shoot. We&apos;ll reply on WhatsApp or email to confirm availability before anything is booked.</p>
          <div className="mt-7 flex flex-wrap justify-center gap-3">
            <Link className="btn-primary" to="/booking">Book a session</Link>
            <a className="btn-quiet" href={contact.whatsapp} target="_blank" rel="noopener noreferrer">Chat on WhatsApp</a>
          </div>
        </div>
      </section>
      <WhatsAppButton />
    </>
  );
}
