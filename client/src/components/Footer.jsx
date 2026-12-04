import { Link } from 'react-router-dom';
import { useApp } from '../lib/context';
import { contactDetails } from '../lib/contact';

const Out = ({ href, children }) => <a className="underline underline-offset-4" href={href} target="_blank" rel="noopener noreferrer">{children}</a>;

export default function Footer({ logo }) {
  const { settings } = useApp();
  const c = contactDetails(settings);
  const heading = 'mb-3 !text-lg text-gold';
  return (
    <footer className="border-t border-line bg-deep pb-24 pt-12 text-muted">
      <div className="wrap grid gap-8 sm:grid-cols-2 lg:grid-cols-[1.5fr_1fr_1.2fr_1.3fr]">
        <div>
          {logo}
          <p className="mt-3 font-semibold text-ink">Fun Photography World: Capture, Create, Preserve</p>
          <p className="mt-2">Portrait, baby, milestone and wedding photography. Based in Ibadan. Shoots across most states in Nigeria, especially Lagos.</p>
        </div>
        <nav aria-labelledby="f-explore">
          <h2 id="f-explore" className={heading}>Explore</h2>
          <ul className="space-y-1">
            {[['/gallery', 'Gallery'], ['/booking', 'Prices and booking'], ['/prints', 'Prints and photobooks'], ['/lagos', 'Photography in Lagos'], ['/about', 'About'], ['/reviews', 'Reviews'], ['/enquiry', 'Send an enquiry']].map(([to, label]) => <li key={to}><Link className="hover:text-gold" to={to}>{label}</Link></li>)}
          </ul>
        </nav>
        <div id="contact" tabIndex={-1}>
          <h2 className={heading}>Contact</h2>
          <address className="space-y-1 not-italic">
            <p><a className="underline underline-offset-4" href={`tel:${c.phone}`}>{c.phoneLabel}</a></p>
            <p className="break-all"><a className="underline underline-offset-4" href={`mailto:${c.email}`}>{c.email}</a></p>
            <p>{c.address}</p>
          </address>
        </div>
        <div>
          <h2 className={heading}>Follow</h2>
          <ul className="space-y-2">
            <li>Instagram: <Out href={c.instagram}>@fun_photography_world</Out></li>
            <li>TikTok: <Out href={c.tiktok}>@fun_photography_world1</Out></li>
            <li>Facebook: {c.facebook ? <Out href={c.facebook}>Funex Photographic World</Out> : 'Funex Photographic World'}</li>
            <li>WhatsApp: <Out href={c.whatsapp}>{c.phoneLabel}</Out></li>
          </ul>
        </div>
      </div>
      <p className="wrap mt-10 border-t border-line pt-5 text-[0.95rem]">© {new Date().getFullYear()} Fun Photography World. All rights reserved. Photographs may not be reused without permission.</p>
    </footer>
  );
}
