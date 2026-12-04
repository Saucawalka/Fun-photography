import { useSearchParams } from 'react-router-dom';
import { useApp } from '../lib/context';
import { useFetch, useMeta } from '../lib/hooks';
import ProjectCard from '../components/ProjectCard';
import { Empty, Loaded, PageHead } from '../components/ui';

export default function GalleryPage() {
  const { settings } = useApp();
  const state = useFetch('/projects');
  const [params, setParams] = useSearchParams();
  const category = params.get('category') || '';
  const search = params.get('q') || '';
  useMeta(category ? `${category} projects` : 'Gallery', `Browse ${category ? category.toLowerCase() : 'our'} photography and video projects.`, settings.studioName);

  const set = (key, value) => setParams((p) => { const next = new URLSearchParams(p); if (value) next.set(key, value); else next.delete(key); return next; }, { replace: true, preventScrollReset: true });
  const projects = state.data || [];
  const shown = projects.filter((p) => (!category || p.category === category)
    && (!search || `${p.title} ${p.description} ${p.location}`.toLowerCase().includes(search.toLowerCase())));
  const categories = [...new Set([...settings.categories, ...projects.map((p) => p.category)])];
  const chip = (on) => `btn btn-sm ${on ? 'bg-gold text-black' : 'border-line bg-paper hover:border-gold'}`;

  return (
    <>
      <PageHead title="Gallery">Every project we have completed. Open one to see all its photos and videos, then rate it and leave a comment.</PageHead>
      <div className="wrap">
        <div className="flex flex-wrap items-end justify-between gap-4 pb-6">
          <div role="group" aria-label="Filter by category" className="flex flex-wrap gap-2">
            {['', ...categories].map((c) => <button key={c || 'all'} className={chip(category === c)} aria-pressed={category === c} onClick={() => set('category', c)}>{c || 'All projects'}</button>)}
          </div>
          <input className="input !w-full sm:!w-64" type="search" aria-label="Search projects" placeholder="Search projects" value={search} onChange={(e) => set('q', e.target.value)} />
        </div>
        <Loaded state={state}>{() => (
          <>
            <p role="status" className="sr-only">{shown.length} projects shown</p>
            {shown.length
              ? <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{shown.map((p) => <ProjectCard key={p.id} project={p} />)}</ul>
              : <Empty>{projects.length ? <><p>No projects match these filters.</p><button className="btn-quiet mt-3" onClick={() => setParams({})}>Clear filters</button></> : 'New projects are on the way.'}</Empty>}
          </>
        )}</Loaded>
      </div>
    </>
  );
}
