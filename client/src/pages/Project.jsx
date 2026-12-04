import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../lib/api';
import { useApp } from '../lib/context';
import { useFetch, useMeta } from '../lib/hooks';
import { formatDate, formatDay, plural } from '../lib/format';
import { Lightbox, Tile } from '../components/Gallery';
import { contents } from '../components/ProjectCard';
import { Alert, ConfirmButton, Empty, Field, Loaded, StarInput, Stars, useForm } from '../components/ui';

// Sharing sends friends to this project, which brings new visitors to the studio.
function Share({ title }) {
  const [copied, setCopied] = useState(false);
  const link = window.location.href;
  const share = async () => {
    if (navigator.share) { try { await navigator.share({ title, url: link }); } catch { /* cancelled */ } return; }
    try { await navigator.clipboard.writeText(link); setCopied(true); } catch { window.prompt('Copy this link', link); }
  };
  return (
    <>
      <button className="btn-quiet btn-sm" onClick={share}>{copied ? 'Link copied' : 'Share this project'}</button>
      <a className="btn-quiet btn-sm" href={`https://wa.me/?text=${encodeURIComponent(`${title}: ${link}`)}`} target="_blank" rel="noopener noreferrer">Share on WhatsApp</a>
    </>
  );
}

function Rating({ project, reload }) {
  const { user } = useApp();
  const [error, setError] = useState('');
  const [saved, setSaved] = useState('');
  const rate = async (rating) => {
    setError(''); setSaved('');
    try {
      if (rating) await api.put(`/projects/${project.id}/rating`, { rating });
      else await api.delete(`/projects/${project.id}/rating`);
      await reload();
      setSaved(rating ? 'Your rating is saved.' : 'Your rating was removed.');
    } catch (err) { setError(err.userMessage); }
  };
  return (
    <section aria-labelledby="rating" className="panel space-y-3">
      <h2 id="rating" className="!text-2xl">Rating</h2>
      {project.ratingCount
        ? <p><span className="font-display text-3xl font-bold">{project.ratingAverage.toFixed(1)}</span> <Stars value={project.ratingAverage} /> <span className="text-muted">from {plural(project.ratingCount, 'rating')}</span></p>
        : <p className="text-muted">No ratings yet.</p>}
      {!user && <p><Link className="link" to="/login" state={{ from: `/gallery/${project.id}` }}>Sign in</Link> or <Link className="link" to="/register" state={{ from: `/gallery/${project.id}` }}>create a free account</Link> to rate this project.</p>}
      {user && user.role !== 'admin' && (
        <>
          <StarInput value={project.myRating} onChange={rate} />
          {project.myRating > 0 && <button className="link" onClick={() => rate(0)}>Remove my rating</button>}
        </>
      )}
      <Alert>{error}</Alert><Alert tone="ok">{saved}</Alert>
    </section>
  );
}

function Comments({ projectId }) {
  const { user } = useApp();
  const state = useFetch(`/projects/${projectId}/comments`);
  const form = useForm({ body: '' }, async (v) => {
    const { data } = await api.post(`/projects/${projectId}/comments`, v);
    form.setValues({ body: '' });
    if (data.status === 'approved') { await state.reload(); return 'Comment posted.'; }
    return 'Thank you. Your comment will appear once the studio approves it.';
  });
  return (
    <section aria-labelledby="comments" className="panel space-y-3">
      <h2 id="comments" className="!text-2xl">Comments</h2>
      <Loaded state={state}>{(list) => (list.length ? (
        <ul className="space-y-3">
          {list.map((c) => (
            <li key={c.id} className="border-b border-line pb-2">
              <p className="whitespace-pre-line break-words">{c.body}</p>
              <p className="text-sm text-muted">{c.author}{c.fromStudio && ' (studio)'}, {formatDate(c.createdAt)}{c.editedByStudio && '. Edited by the studio'}</p>
              {c.mine && <ConfirmButton className="link text-sm" onConfirm={async () => { await api.delete(`/project-comments/${c.id}`); await state.reload(); }}>Delete my comment</ConfirmButton>}
            </li>
          ))}
        </ul>
      ) : <p className="text-muted">No comments yet.</p>)}</Loaded>
      {user ? (
        <form onSubmit={form.onSubmit} className="space-y-3">
          <Field as="textarea" rows="3" label="Add a comment" required minLength={2} maxLength={1000} {...form.bind('body')} />
          <Alert>{form.error}</Alert><Alert tone="ok">{form.done}</Alert>
          <button className="btn-primary btn-sm" disabled={form.busy}>Post comment</button>
        </form>
      ) : <p><Link className="link" to="/login" state={{ from: `/gallery/${projectId}` }}>Sign in</Link> to join the conversation.</p>}
    </section>
  );
}

export default function Project() {
  const { id } = useParams();
  const { settings } = useApp();
  const state = useFetch(`/projects/${Number(id) || 0}`);
  const [open, setOpen] = useState(null);
  useMeta(state.data?.title || 'Project', state.data?.description || undefined, settings.studioName);

  return (
    <div className="wrap pt-8">
      <p><Link className="link" to="/gallery">Back to the gallery</Link></p>
      {state.error && !state.data
        ? <div className="mt-6"><Empty><p>This project could not be loaded. It may have been removed.</p><button className="btn-quiet mt-3" onClick={state.reload}>Try again</button></Empty></div>
        : (
          <Loaded state={state}>{(p) => (
            <>
              <header className="py-5">
                <h1>{p.title}</h1>
                <p className="mt-2 text-muted">{[p.category, p.location, p.shotOn && formatDay(p.shotOn), contents({ photos: p.media.filter((m) => m.mediaType === 'image').length, videos: p.media.filter((m) => m.mediaType === 'video').length })].filter(Boolean).join(', ')}</p>
                {p.description && <p className="mt-3 max-w-3xl whitespace-pre-line text-lg">{p.description}</p>}
              </header>
              {p.media.length
                ? <div className="gap-4 sm:columns-2 lg:columns-3">{p.media.map((m) => <Tile key={m.id} item={m} onOpen={() => setOpen(m.id)} />)}</div>
                : <Empty>Photos for this project are coming soon.</Empty>}
              <div className="mt-8 grid items-start gap-6 lg:grid-cols-[22rem_1fr]">
                <Rating project={p} reload={state.reload} />
                <Comments key={p.id} projectId={p.id} />
              </div>
              <div className="mt-8 flex flex-wrap items-center gap-3">
                <p>Like this style?</p>
                <Link className="btn-primary btn-sm" to="/booking">See prices and book</Link>
                <Share title={p.title} />
              </div>
              {open && <Lightbox items={p.media} id={open} title={p.title} onChange={setOpen} />}
            </>
          )}</Loaded>
        )}
    </div>
  );
}
