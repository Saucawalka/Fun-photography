import { Link } from 'react-router-dom';
import { plural } from '../lib/format';
import { imageUrl, srcSet } from '../lib/media';
import { Stars } from './ui';

export const contents = (p) => [p.photos && plural(p.photos, 'photo'), p.videos && plural(p.videos, 'video')].filter(Boolean).join(' and ') || 'No photos yet';

export function Cover({ item, alt = '', width = 800 }) {
  if (!item) return null;
  const still = item.mediaType === 'video' ? item.posterUrl : item.url;
  return still
    ? <img src={imageUrl(still, width)} srcSet={srcSet(still)} sizes="(min-width:1024px) 360px, (min-width:640px) 50vw, 100vw" alt={alt} loading="lazy" decoding="async" className="size-full object-cover transition-transform duration-500 group-hover:scale-[1.04]" />
    : <video src={item.url} preload="metadata" muted playsInline aria-hidden="true" className="size-full object-cover" />;
}

// One card stands for a whole project; the title link covers the entire card.
export default function ProjectCard({ project: p, heading: Heading = 'h2' }) {
  return (
    <li className="group relative overflow-hidden rounded-xl border border-line bg-paper hover:border-gold has-focus-visible:outline-3 has-focus-visible:outline-gold">
      <div className="relative aspect-[4/3] overflow-hidden bg-deep">
        <Cover item={p.cover} />
        <span className="absolute bottom-3 left-3 rounded-full bg-black/85 px-3 py-1 text-sm font-semibold text-gold">{contents(p)}</span>
      </div>
      <div className="p-4">
        <Heading className="!text-xl"><Link to={`/gallery/${p.id}`} className="after:absolute after:inset-0 focus-visible:outline-none">{p.title}</Link></Heading>
        <p className="text-muted">{p.category}</p>
        <p className="mt-2 flex flex-wrap items-center gap-x-4">
          {p.ratingCount ? <span><Stars value={p.ratingAverage} /> <span className="text-muted">{p.ratingAverage.toFixed(1)} ({plural(p.ratingCount, 'rating')})</span></span> : <span className="text-muted">Not rated yet</span>}
          <span className="text-muted">{plural(p.commentCount, 'comment')}</span>
        </p>
      </div>
    </li>
  );
}
