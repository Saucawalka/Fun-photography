import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useReducedMotion } from '../lib/hooks';
import { imageUrl, srcSet, videoUrl } from '../lib/media';

export default function HeroCarousel({ items }) {
  const [active, setActive] = useState(0);
  const reduced = useReducedMotion();
  const [playing, setPlaying] = useState(!reduced);
  const [held, setHeld] = useState(false); // pointer or keyboard focus is inside
  const start = useRef(null);
  const n = items.length;
  const go = (step) => setActive((a) => (a + step + n) % n);

  useEffect(() => { if (reduced) setPlaying(false); }, [reduced]);
  useEffect(() => {
    if (!playing || held || n < 2) return undefined;
    const t = setTimeout(() => go(1), 6000);
    return () => clearTimeout(t);
  });

  if (!n) return null;
  const current = items[Math.min(active, n - 1)];
  const half = Math.floor(n / 2);

  return (
    <section aria-roledescription="carousel" aria-label="Featured work" className="overflow-hidden"
      onMouseEnter={() => setHeld(true)} onMouseLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)} onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setHeld(false); }}
      onKeyDown={(e) => { if (e.key === 'ArrowRight') go(1); if (e.key === 'ArrowLeft') go(-1); }}>
      <div className="reel"
        onPointerDown={(e) => { start.current = e.clientX; }}
        onPointerUp={(e) => { const dx = e.clientX - (start.current ?? e.clientX); if (Math.abs(dx) > 40) go(dx < 0 ? 1 : -1); start.current = null; }}>
        {items.map((item, i) => {
          const offset = ((i - active + half + n) % n) - half;
          const near = Math.abs(offset) <= 1;
          return (
            <div key={item.id} className="reel-slide" role="group" aria-roledescription="slide" aria-label={`${i + 1} of ${n}`}
              aria-hidden={offset !== 0} inert={offset !== 0}
              style={{ '--offset': offset, '--scale': offset ? 0.92 : 1, '--alpha': offset === 0 ? 1 : near ? 0.5 : 0 }}>
              {item.mediaType === 'video' && offset === 0 ? (
                <video className="reel-media" src={videoUrl(item.url)} poster={item.posterUrl || undefined} muted loop playsInline autoPlay={playing} controls={!playing} aria-label={item.altText} />
              ) : near && (
                <>
                <img className="reel-backdrop" draggable="false" alt="" aria-hidden="true" loading="lazy"
                  src={imageUrl(item.mediaType === 'video' ? item.posterUrl : item.url, 480)} />
                <img className="reel-media" draggable="false"
                  src={imageUrl(item.mediaType === 'video' ? item.posterUrl : item.url, 1800)}
                  srcSet={srcSet(item.mediaType === 'video' ? item.posterUrl : item.url)} sizes="(min-width: 1180px) 1060px, 90vw"
                  alt={item.altText} fetchPriority={offset === 0 ? 'high' : 'low'} />
                </>
              )}
            </div>
          );
        })}
      </div>
      <div className="wrap flex flex-wrap items-center justify-between gap-3 py-4">
        <p aria-live={playing ? 'off' : 'polite'} className="min-w-0">
          <Link className="link" to={`/gallery/${current.ProjectId}`}>{current.title}</Link>
          <span className="ml-3 text-muted">{current.category}</span>
        </p>
        {n > 1 && (
          <div className="flex items-center gap-2">
            <button className="btn-quiet btn-sm" onClick={() => go(-1)}>Previous</button>
            <button className="btn-quiet btn-sm min-w-20" onClick={() => setPlaying((p) => !p)}>{playing ? 'Pause' : 'Play'}</button>
            <button className="btn-quiet btn-sm" onClick={() => go(1)}>Next</button>
          </div>
        )}
      </div>
    </section>
  );
}
