import { useEffect } from 'react';
import { imageUrl, srcSet, videoUrl } from '../lib/media';
import { Modal } from './ui';

export function Tile({ item, onOpen }) {
  const still = item.mediaType === 'video' ? item.posterUrl : item.url;
  return (
    <button type="button" onClick={onOpen} className="group mb-4 block w-full break-inside-avoid text-left">
      <span className="relative block overflow-hidden rounded-md bg-deep">
        {still
          ? <img src={imageUrl(still, 800)} srcSet={srcSet(still)} sizes="(min-width:1024px) 360px, (min-width:640px) 50vw, 100vw" alt={item.altText}
              width={item.width} height={item.height} loading="lazy" decoding="async" className="h-auto w-full transition-transform duration-500 group-hover:scale-[1.04]" />
          : <video src={item.url} preload="metadata" muted playsInline aria-label={item.altText} className="w-full" />}
        {item.mediaType === 'video' && <span className="absolute bottom-3 left-3 rounded-full bg-black px-3 py-1 text-sm font-semibold text-gold">▶ Video</span>}
      </span>
    </button>
  );
}

// Full-size viewer for the photos and videos of one project.
export function Lightbox({ items, id, title, onChange }) {
  const index = items.findIndex((i) => i.id === id);
  const item = items[index];
  const step = (d) => onChange(items[(index + d + items.length) % items.length].id);
  useEffect(() => {
    const key = (e) => {
      if (/input|textarea|video/i.test(e.target.tagName)) return;
      if (e.key === 'ArrowRight') step(1);
      if (e.key === 'ArrowLeft') step(-1);
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });
  if (!item) return null;
  return (
    <Modal title={title} onClose={() => onChange(null)} wide>
      <div className="flex justify-center overflow-hidden rounded-md bg-deep">
        {item.mediaType === 'video'
          ? <video key={item.id} src={videoUrl(item.url)} poster={item.posterUrl || undefined} controls playsInline preload="metadata" aria-label={item.altText} className="max-h-[68dvh] w-full" />
          : <img key={item.id} src={imageUrl(item.url, 1800)} alt={item.altText} className="max-h-[68dvh] w-auto max-w-full object-contain" />}
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
        <p aria-live="polite" className="text-muted">{index + 1} of {items.length}</p>
        {items.length > 1 && (
          <div className="flex gap-2">
            <button className="btn-quiet btn-sm" onClick={() => step(-1)}>Previous</button>
            <button className="btn-quiet btn-sm" onClick={() => step(1)}>Next</button>
          </div>
        )}
      </div>
      {item.description && <p className="mt-2 text-muted">{item.description}</p>}
    </Modal>
  );
}
