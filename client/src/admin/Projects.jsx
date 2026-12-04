import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../lib/api';
import { useApp } from '../lib/context';
import { useFetch } from '../lib/hooks';
import { formatDay } from '../lib/format';
import { Cover, contents } from '../components/ProjectCard';
import { Alert, ConfirmButton, Empty, Field, Loaded, Modal, Stars, useForm } from '../components/ui';
import { Action, Badge, EditModal, Title, useAdminList } from './shared';
import { MEDIA_TYPES, kindOf, uploadToCloudinary } from './uploads';

const projectFields = (categories) => [
  { name: 'title', label: 'Project title', required: true, maxLength: 150, wide: true, placeholder: 'e.g. Ada and Tunde, traditional wedding' },
  { name: 'category', label: 'Category', required: true, options: categories.map((c) => [c, c]), hint: 'Edit this list under Site content.' },
  { name: 'shotOn', label: 'Date of the shoot (optional)', type: 'date' },
  { name: 'location', label: 'Location (optional)', maxLength: 200, wide: true },
  { name: 'description', label: 'About this project (optional)', as: 'textarea', rows: 4, maxLength: 5000 },
  { name: 'published', label: 'Visible to signed-in clients', type: 'checkbox' },
];
const projectValues = (p, categories) => ({
  title: p?.title || '', category: p?.category || categories[0] || '', shotOn: p?.shotOn || '',
  location: p?.location || '', description: p?.description || '', published: p?.published ?? true,
});

function ProjectForm({ project, onClose, onSaved }) {
  const { settings } = useApp();
  const categories = [...new Set([...settings.categories, ...(project ? [project.category] : [])])];
  return (
    <EditModal title={project ? 'Edit project details' : 'New project'} saveLabel={project ? 'Save changes' : 'Create project'}
      fields={projectFields(categories)} initial={projectValues(project, categories)} onClose={onClose}
      onSave={async (v) => {
        const { data } = project ? await api.patch(`/admin/projects/${project.id}`, v) : await api.post('/admin/projects', v);
        await onSaved(data);
      }} />
  );
}

export default function Projects() {
  const state = useAdminList('/admin/projects');
  const navigate = useNavigate();
  const [adding, setAdding] = useState(false);
  return (
    <>
      <Title action={<button className="btn-primary" onClick={() => setAdding(true)}>New project</button>}>Projects</Title>
      <p className="mb-4 text-muted">A project is one job, such as a wedding or a birthday shoot. Clients see it as one card in the gallery, with all its photos and videos inside.</p>
      <Loaded state={state}>{(list) => (!list.length ? <Empty>No projects yet. Create your first one, then add its photos and videos.</Empty> : (
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {list.map((p) => (
            <li key={p.id} className="panel !p-3">
              <div className="aspect-[3/2] overflow-hidden rounded bg-deep"><Cover item={p.cover} width={480} /></div>
              <h2 className="mt-2 break-words !text-lg"><Link className="link" to={`/admin/projects/${p.id}`}>{p.title}</Link></h2>
              <p className="text-muted">{p.category}, {contents(p)}</p>
              <p className="text-muted">{p.ratingCount ? <><Stars value={p.ratingAverage} /> ({p.ratingCount})</> : 'Not rated yet'}</p>
              <Badge value={p.published ? 'published' : 'hidden'} />
              <div className="mt-3 flex flex-wrap gap-2">
                <Link className="btn-primary btn-sm" to={`/admin/projects/${p.id}`}>Photos and videos</Link>
                <Action run={async () => { await api.patch(`/admin/projects/${p.id}`, { published: !p.published }); await state.reload(); }}>{p.published ? 'Hide' : 'Publish'}</Action>
              </div>
            </li>
          ))}
        </ul>
      ))}</Loaded>
      {adding && <ProjectForm onClose={() => setAdding(false)} onSaved={(p) => navigate(`/admin/projects/${p.id}`)} />}
    </>
  );
}

// Chooses several files at once and sends them one after another.
function Uploader({ project, onSaved }) {
  const [progress, setProgress] = useState(null);
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  const send = async (input) => {
    const files = [...input.files];
    if (!files.length) return;
    setError(''); setDone('');
    const failed = [];
    for (const [i, file] of files.entries()) {
      const label = `Uploading ${i + 1} of ${files.length}: ${file.name}`;
      setProgress({ label, percent: 0 });
      try {
        const kind = kindOf(file);
        const uploaded = await uploadToCloudinary(file, kind, (percent) => setProgress({ label, percent }));
        const number = project.media.length + i + 1;
        await api.post('/admin/portfolio', {
          ProjectId: project.id, title: project.title, altText: `${kind === 'video' ? 'Video' : 'Photo'} ${number} from ${project.title}`.slice(0, 300),
          mediaType: kind, sortOrder: number, ...uploaded,
        });
      } catch (err) { failed.push(`${file.name}: ${err.userMessage || err.message}`); }
    }
    input.value = '';
    setProgress(null);
    if (failed.length) setError(failed.join(' '));
    if (files.length > failed.length) { setDone(`${files.length - failed.length} added.`); await onSaved(); }
  };
  return (
    <div className="space-y-3">
      <Field type="file" multiple disabled={Boolean(progress)} label="Upload photos and videos" accept={MEDIA_TYPES}
        hint="You can select many files at once. Photos up to 20 MB, videos up to 100 MB." onChange={(e) => send(e.target)} />
      {progress && <label className="block break-words">{progress.label} ({progress.percent}%)<progress className="w-full" max="100" value={progress.percent} /></label>}
      <Alert>{error}</Alert><Alert tone="ok">{done}</Alert>
    </div>
  );
}

function MediaForm({ item, project, projects, cloudinary, onSaved, onClose }) {
  const [file, setFile] = useState(null);
  const [percent, setPercent] = useState(null);
  const form = useForm(item ? { ...item } : {
    title: project.title, description: '', altText: '', mediaType: 'image', url: '', posterUrl: '',
    featured: false, published: true, sortOrder: project.media.length + 1, ProjectId: project.id,
  }, async (v) => {
    const body = {
      title: v.title, description: v.description, altText: v.altText, mediaType: v.mediaType, ProjectId: Number(v.ProjectId),
      featured: v.featured, published: v.published, sortOrder: Number(v.sortOrder) || 0,
    };
    if (file) {
      body.mediaType = kindOf(file);
      Object.assign(body, await uploadToCloudinary(file, body.mediaType, setPercent));
    } else if (!item || v.url !== item.url || v.posterUrl !== item.posterUrl) {
      Object.assign(body, { url: v.url || undefined, posterUrl: v.posterUrl });
    }
    if (item) await api.patch(`/admin/portfolio/${item.id}`, body);
    else await api.post('/admin/portfolio', body);
    await onSaved();
    onClose();
  });
  const check = (name, label) => <Field type="checkbox" label={label} name={name} checked={form.values[name]} onChange={form.bind(name).onChange} />;
  return (
    <Modal title={item ? 'Edit photo or video' : 'Add by media address'} onClose={onClose}>
      <form onSubmit={form.onSubmit} className="grid gap-4 sm:grid-cols-2">
        {item && cloudinary && <Field className="sm:col-span-2" type="file" label="Replace the file (optional)" accept={MEDIA_TYPES} onChange={(e) => setFile(e.target.files[0] || null)} />}
        {!file && (
          <>
            <Field className="sm:col-span-2" label="Media address" required={!item} placeholder="https://…" {...form.bind('url')} />
            <Field label="Media type" as="select" {...form.bind('mediaType')}><option value="image">Photo</option><option value="video">Video</option></Field>
            {form.values.mediaType === 'video' && <Field label="Video cover image address" {...form.bind('posterUrl')} />}
          </>
        )}
        <Field label="Title" required maxLength={150} {...form.bind('title')} />
        <Field className="sm:col-span-2" label="Description for screen readers (alt text)" required maxLength={300} hint="Say what is in the picture. This also helps search engines." {...form.bind('altText')} />
        <Field className="sm:col-span-2" label="Caption (optional)" as="textarea" rows="2" maxLength={2000} {...form.bind('description')} />
        <Field className="sm:col-span-2" label="Project" as="select" hint={item ? 'Choose another project to move this into it.' : undefined} {...form.bind('ProjectId')}>
          {projects.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
        </Field>
        <Field label="Display order" type="number" hint="Lower numbers come first." {...form.bind('sortOrder')} />
        <div>{check('featured', 'Show in the home carousel')}{check('published', 'Visible to clients')}</div>
        <div className="space-y-3 sm:col-span-2">
          {form.busy && percent !== null && <label className="block">Uploading: {percent}%<progress className="w-full" max="100" value={percent} /></label>}
          <Alert>{form.error}</Alert>
          <button className="btn-primary" disabled={form.busy}>{form.busy ? 'Saving…' : item ? 'Save changes' : 'Add to project'}</button>
        </div>
      </form>
    </Modal>
  );
}

export function ProjectEditor() {
  const { id } = useParams();
  const navigate = useNavigate();
  const state = useFetch(`/admin/projects/${Number(id) || 0}`);
  const projects = useFetch('/admin/projects');
  const media = useFetch('/admin/media/status');
  const [editing, setEditing] = useState(undefined);
  const [details, setDetails] = useState(false);
  const cloudinary = media.data?.cloudinary;
  const patch = (url, body) => async () => { await api.patch(url, body); await state.reload(); };

  return (
    <>
      <p className="mb-3"><Link className="link" to="/admin/projects">Back to all projects</Link></p>
      <Loaded state={state}>{(p) => (
        <>
          <Title action={<button className="btn-quiet" onClick={() => setDetails(true)}>Edit details</button>}>{p.title}</Title>
          <p className="text-muted">{[p.category, p.location, p.shotOn && formatDay(p.shotOn)].filter(Boolean).join(', ')}</p>
          {p.description && <p className="mt-1 whitespace-pre-line">{p.description}</p>}
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <Badge value={p.published ? 'published' : 'hidden'} />
            <Action run={patch(`/admin/projects/${p.id}`, { published: !p.published })}>{p.published ? 'Hide project' : 'Publish project'}</Action>
            {p.published && <a className="btn-quiet btn-sm" href={`/gallery/${p.id}`}>View as clients see it</a>}
          </div>

          <section className="panel my-5 space-y-3" aria-label="Add photos and videos">
            {media.data && (cloudinary
              ? <Uploader project={p} onSaved={state.reload} />
              : <Alert>File uploads are off until your Cloudinary keys are added to the server (see the README, “Uploads”). You can still add media by address.</Alert>)}
            <button className="btn-quiet btn-sm" onClick={() => setEditing(null)} disabled={!projects.data}>Add by media address</button>
          </section>

          {!p.media.length ? <Empty>This project is empty. Clients will not see it until it has at least one photo or video.</Empty> : (
            <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {p.media.map((m) => {
                const isCover = p.coverId === m.id;
                return (
                  <li key={m.id} className="panel !p-3">
                    <div className="aspect-[3/2] overflow-hidden rounded bg-deep"><Cover item={m} alt={m.altText} width={480} /></div>
                    <p className="mt-2 break-words font-semibold">{m.title}</p>
                    <p className="text-muted">{m.mediaType === 'video' ? 'Video' : 'Photo'}{isCover && ', cover'}{m.featured && ', in carousel'}</p>
                    <Badge value={m.published ? 'published' : 'hidden'} />
                    <div className="mt-3 flex flex-wrap gap-2">
                      <button className="btn-quiet btn-sm" onClick={() => setEditing(m)} disabled={!projects.data}>Edit or move</button>
                      {!isCover && <Action run={patch(`/admin/projects/${p.id}`, { coverId: m.id })}>Make cover</Action>}
                      <Action run={patch(`/admin/portfolio/${m.id}`, { featured: !m.featured })}>{m.featured ? 'Remove from carousel' : 'Add to carousel'}</Action>
                      <ConfirmButton onConfirm={async () => { await api.delete(`/admin/portfolio/${m.id}`); await state.reload(); }}>Delete</ConfirmButton>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}

          <section className="mt-10 rounded-xl border border-danger p-4" aria-label="Delete project">
            <p className="mb-2">Deleting a project also deletes its photos, videos, ratings and comments. To keep a photo, move it to another project first.</p>
            <ConfirmButton confirm="Yes, delete the whole project" onConfirm={async () => { await api.delete(`/admin/projects/${p.id}`); navigate('/admin/projects'); }}>Delete project</ConfirmButton>
          </section>

          {details && <ProjectForm project={p} onClose={() => setDetails(false)} onSaved={state.reload} />}
          {editing !== undefined && <MediaForm item={editing} project={p} projects={projects.data} cloudinary={cloudinary} onSaved={state.reload} onClose={() => setEditing(undefined)} />}
        </>
      )}</Loaded>
    </>
  );
}
