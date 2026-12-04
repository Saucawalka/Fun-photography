import { useSearchParams } from 'react-router-dom';
import { useApp } from '../lib/context';
import { useFetch, useMeta } from '../lib/hooks';
import { Lightbox, Tile } from '../components/Gallery';
import { Empty, Loaded, PageHead } from '../components/ui';

export default function GalleryPage() {
  const { settings } = useApp();
  const state = useFetch('/portfolio');
  const [params, setParams] = useSearchParams();
  const category = params.get('category') || '';
  const type = params.get('type') || '';
  const search = params.get('q') || '';
  const work = Number(params.get('work')) || null;
  useMeta(category ? `${category} photography` : 'Gallery', `Browse ${category ? category.toLowerCase() : 'wedding, portrait and event'} photography and video.`, settings.studioName);

  const set = (key, value) => setParams((p) => { const next = new URLSearchParams(p); if (value) next.set(key, value); else next.delete(key); return next; }, { replace: true, preventScrollReset: true });
  const items = state.data || [];
  const shown = items.filter((i) => (!category || i.category === category) && (!type || i.mediaType === type)
    && (!search || `${i.title} ${i.description}`.toLowerCase().includes(search.toLowerCase())));
  const categories = [...new Set([...settings.categories, ...items.map((i) => i.category)])];
  const chip = (on) => `btn btn-sm ${on ? 'bg-deep text-white' : 'border-line bg-paper hover:border-cyan'}`;

  return (
    <>
      <PageHead title="Gallery">Filter by occasion or format. Open any piece to see it larger and leave a comment.</PageHead>
      <div className="wrap">
        <div className="flex flex-wrap items-end justify-between gap-4 pb-6">
          <div role="group" aria-label="Filter by category" className="flex flex-wrap gap-2">
            {['', ...categories].map((c) => <button key={c || 'all'} className={chip(category === c)} aria-pressed={category === c} onClick={() => set('category', c)}>{c || 'All work'}</button>)}
          </div>
          <div className="flex w-full flex-wrap gap-2 sm:w-auto">
            <select className="input !w-auto" aria-label="Format" value={type} onChange={(e) => set('type', e.target.value)}>
              <option value="">Photos and video</option><option value="image">Photos</option><option value="video">Video</option>
            </select>
            <input className="input !w-auto min-w-0 flex-1" type="search" aria-label="Search the gallery" placeholder="Search" value={search} onChange={(e) => set('q', e.target.value)} />
          </div>
        </div>
        <Loaded state={state}>{() => (
          <>
            <p role="status" className="sr-only">{shown.length} works shown</p>
            {shown.length
              ? <div className="gap-4 sm:columns-2 lg:columns-3">{shown.map((i) => <Tile key={i.id} item={i} onOpen={() => set('work', String(i.id))} />)}</div>
              : <Empty><p>No work matches these filters.</p><button className="btn-quiet mt-3" onClick={() => setParams({})}>Clear filters</button></Empty>}
          </>
        )}</Loaded>
        {work && items.some((i) => i.id === work) && <Lightbox items={shown.some((i) => i.id === work) ? shown : items} id={work} onChange={(id) => set('work', id ? String(id) : '')} />}
      </div>
    </>
  );
}
