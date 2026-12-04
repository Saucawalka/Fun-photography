import { Link } from 'react-router-dom';
import { formatDay } from '../lib/format';
import { imageUrl, srcSet } from '../lib/media';

export function PromoCard({ promo, preview = false }) {
  return (
    <article className="overflow-hidden rounded-xl border-2 border-gold bg-paper sm:flex">
      {promo.imageUrl && (
        <img src={imageUrl(promo.imageUrl, 800)} srcSet={srcSet(promo.imageUrl)} sizes="(min-width:640px) 40vw, 100vw" alt=""
          className="max-h-72 w-full bg-deep object-contain sm:h-72 sm:w-2/5 sm:self-center" />
      )}
      <div className="flex min-w-0 flex-1 flex-col items-start justify-center gap-2 p-5 sm:p-7">
        {promo.offer && <p className="rounded-full bg-gold px-4 py-1 font-display text-xl font-bold text-black">{promo.offer}</p>}
        <h2 className="break-words !text-2xl sm:!text-3xl">{promo.title}</h2>
        {promo.message && <p className="whitespace-pre-line break-words">{promo.message}</p>}
        {promo.code && <p>Quote the code <strong className="rounded border border-dashed border-gold px-2 py-0.5 text-gold">{promo.code}</strong> when you book.</p>}
        {promo.endsOn && <p className="text-muted">Offer ends {formatDay(promo.endsOn)}.</p>}
        {!preview && <Link to="/booking" className="btn-primary mt-1">Book with this offer</Link>}
      </div>
    </article>
  );
}

export default function Promos({ promos }) {
  if (!promos?.length) return null;
  return (
    <section aria-label="Current offers" className="wrap space-y-4 py-5">
      {promos.map((p) => <PromoCard key={p.id} promo={p} />)}
    </section>
  );
}
