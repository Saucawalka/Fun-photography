import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { api } from '../lib/api';
import { useApp } from '../lib/context';
import { useFetch } from '../lib/hooks';
import { imageUrl, srcSet, videoUrl } from '../lib/media';
import { formatDate } from '../lib/format';
import { Alert, Field, Loaded, Modal, useForm } from './ui';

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
      <span className="mt-2 block font-semibold">{item.title}</span>
      <span className="block text-[0.95rem] text-muted">{item.category}</span>
    </button>
  );
}

function Comments({ item }) {
  const { user } = useApp();
  const location = useLocation();
  const state = useFetch(`/portfolio/${item.id}/comments`);
  const form = useForm({ body: '' }, async (v) => {
    const { data } = await api.post(`/portfolio/${item.id}/comments`, v);
    form.setValues({ body: '' });
    if (data.status === 'approved') { await state.reload(); return 'Comment posted.'; }
    return 'Thank you. Your comment will appear once the studio approves it.';
  });
  return (
    <section aria-label="Comments" className="space-y-3">
      <h3>Comments</h3>
      <Loaded state={state}>{(list) => (list.length ? (
        <ul className="space-y-3">
          {list.map((c) => (
            <li key={c.id} className="border-b border-line pb-2">
              <p className="whitespace-pre-line break-words">{c.body}</p>
              <p className="text-sm text-muted">{c.author}{c.fromStudio && ' (studio)'}, {formatDate(c.createdAt)}{c.editedByStudio && '. Edited by the studio'}</p>
            </li>
          ))}
        </ul>
      ) : <p className="text-muted">No comments yet.</p>)}</Loaded>
      {user ? (
        <form onSubmit={form.onSubmit} className="space-y-3">
          <Field as="textarea" rows="3" label="Add a comment" required maxLength={1000} {...form.bind('body')} />
          <Alert>{form.error}</Alert><Alert tone="ok">{form.done}</Alert>
          <button className="btn-primary btn-sm" disabled={form.busy}>Post comment</button>
        </form>
      ) : <p><Link className="link" to="/login" state={{ from: `${location.pathname}?work=${item.id}` }}>Sign in to comment</Link></p>}
    </section>
  );
}

export function Lightbox({ items, id, onChange }) {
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
    <Modal title={item.title} onClose={() => onChange(null)} wide>
      <div className="grid gap-6 lg:grid-cols-[1.7fr_1fr]">
        <div>
          <div className="flex justify-center overflow-hidden rounded-md bg-deep">
            {item.mediaType === 'video'
              ? <video key={item.id} src={videoUrl(item.url)} poster={item.posterUrl || undefined} controls playsInline preload="metadata" aria-label={item.altText} className="max-h-[65dvh] w-full" />
              : <img key={item.id} src={imageUrl(item.url, 1800)} alt={item.altText} className="max-h-[65dvh] w-auto max-w-full object-contain" />}
          </div>
          {items.length > 1 && (
            <div className="mt-3 flex justify-between">
              <button className="btn-quiet btn-sm" onClick={() => step(-1)}>Previous work</button>
              <button className="btn-quiet btn-sm" onClick={() => step(1)}>Next work</button>
            </div>
          )}
          {item.description && <p className="mt-3 text-muted">{item.description}</p>}
        </div>
        <Comments key={item.id} item={item} />
      </div>
    </Modal>
  );
}
