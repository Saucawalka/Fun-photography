import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useApp } from '../lib/context';
import { useFetch, useMeta } from '../lib/hooks';
import { imageUrl } from '../lib/media';
import HeroCarousel from '../components/HeroCarousel';
import WhatsAppButton from '../components/WhatsAppButton';
import { Lightbox, Tile } from '../components/Gallery';
import { Empty, Loaded } from '../components/ui';

export default function Home() {
  const { settings } = useApp();
  const state = useFetch('/portfolio');
  const [open, setOpen] = useState(null);
  useMeta('Portfolio', settings.seoDescription, settings.studioName);
  const items = state.data || [];
  const featured = items.filter((i) => i.featured);
  const slides = (featured.length ? featured : items).slice(0, 8);
  const videos = items.filter((i) => i.mediaType === 'video').slice(0, 2);

  return (
    <>
      <div className="reel-band">
        <div className="wrap pb-8 pt-8 text-white sm:pt-10">
          <h1 className="max-w-5xl !text-[clamp(2.5rem,6vw,4.5rem)] !font-extrabold">{settings.heroHeading}</h1>
          <div className="mt-5 flex flex-wrap items-end justify-between gap-5">
            <p className="max-w-xl text-xl text-muted">{settings.heroText}</p>
            <div className="flex gap-3">
              <Link to="/booking" className="btn-amber">Book a session</Link>
              <Link to="/gallery" className="btn border-white/60 text-white hover:bg-white/10">View the gallery</Link>
            </div>
          </div>
        </div>
        {slides.length > 0 ? <HeroCarousel items={slides} /> : <div className="h-36" />}
      </div>
      <div className="wrap">
        <Loaded state={state}>{() => (!items.length ? <Empty>New work is on its way.</Empty> : (
          <>
            <section aria-labelledby="by-type" className="pt-10">
              <h2 id="by-type">Browse by occasion</h2>
              <ul className="mt-5 grid gap-5 sm:grid-cols-3">
                {settings.categories.map((c) => {
                  const cover = items.find((i) => i.category === c && (i.mediaType === 'image' || i.posterUrl));
                  return cover && (
                    <li key={c}>
                      <Link to={`/gallery?category=${encodeURIComponent(c)}`} className="group relative block aspect-[4/5] overflow-hidden rounded-md bg-deep">
                        <img src={imageUrl(cover.mediaType === 'video' ? cover.posterUrl : cover.url, 800)} alt="" loading="lazy" className="size-full object-cover transition-transform duration-700 group-hover:scale-105" />
                        <span className="absolute inset-x-0 bottom-0 bg-linear-to-t from-black/85 to-transparent p-4 pt-14 font-display text-2xl font-semibold text-white">{c}</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </section>
            <section aria-labelledby="recent" className="pt-16">
              <div className="flex items-baseline justify-between gap-4"><h2 id="recent">Recent work</h2><Link className="link" to="/gallery">See all work</Link></div>
              <div className="mt-5 gap-4 sm:columns-2 lg:columns-3">{items.slice(0, 6).map((i) => <Tile key={i.id} item={i} onOpen={() => setOpen(i.id)} />)}</div>
            </section>
            {videos.length > 0 && (
              <section aria-labelledby="motion" className="pt-12">
                <h2 id="motion">In motion</h2>
                <div className="mt-5 grid gap-5 md:grid-cols-2">{videos.map((i) => <Tile key={i.id} item={i} onOpen={() => setOpen(i.id)} />)}</div>
              </section>
            )}
          </>
        ))}</Loaded>
        {open && <Lightbox items={items} id={open} onChange={setOpen} />}
      </div>
      <WhatsAppButton />
    </>
  );
}
