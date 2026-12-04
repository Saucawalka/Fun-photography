import { useState } from 'react';
import { api } from '../lib/api';
import { formatDate } from '../lib/format';
import { ConfirmButton, Loaded, Stars } from '../components/ui';
import { Action, Badge, EditModal, FilteredList, Title, patchAndReload, useAdminList } from './shared';

function Moderate({ path, title, intro, empty, match, render, fields, initial }) {
  const state = useAdminList(`/admin/${path}`);
  const [editing, setEditing] = useState(null);
  return (
    <>
      <Title>{title}</Title>
      <p className="mb-4 text-muted">{intro}</p>
      <Loaded state={state}>{(rows) => (
        <FilteredList rows={rows} statuses={['pending', 'approved', 'rejected']} match={match} empty={empty}>
          {(r) => (
            <li key={r.id} className="panel">
              <div className="flex flex-wrap items-start justify-between gap-2"><div className="min-w-0 flex-1">{render(r)}</div><Badge value={r.status} /></div>
              <div className="mt-3 flex flex-wrap gap-2">
                {r.status !== 'approved' && <Action className="btn-primary btn-sm" run={patchAndReload(state, `/admin/${path}/${r.id}`, { status: 'approved' })}>Approve</Action>}
                {r.status !== 'rejected' && <Action run={patchAndReload(state, `/admin/${path}/${r.id}`, { status: 'rejected' })}>Reject</Action>}
                <button className="btn-quiet btn-sm" onClick={() => setEditing(r)}>{path === 'reviews' ? 'Reply or edit' : 'Edit'}</button>
                <ConfirmButton onConfirm={async () => { await api.delete(`/admin/${path}/${r.id}`); await state.reload(); }}>Delete</ConfirmButton>
              </div>
            </li>
          )}
        </FilteredList>
      )}</Loaded>
      {editing && <EditModal title="Edit" fields={fields} initial={initial(editing)} onClose={() => setEditing(null)}
        onSave={async (v) => { await api.patch(`/admin/${path}/${editing.id}`, v); await state.reload(); }} />}
    </>
  );
}

export const Reviews = () => (
  <Moderate path="reviews" title="Reviews" empty="No reviews yet."
    intro="Reviews come only from customers with completed sessions. You can approve, reject, reply or delete. Star ratings cannot be changed, and edited text is labelled publicly."
    match={(r) => `${r.User.name} ${r.comment} ${r.Booking.reference}`}
    render={(r) => (
      <>
        <p><Stars value={r.rating} /> <strong>{r.User.name}</strong></p>
        <p className="text-sm text-muted">{r.Booking.sessionName} ({r.Booking.reference}), {formatDate(r.createdAt)}</p>
        <p className="mt-2 whitespace-pre-line break-words">{r.comment}</p>
        {r.ownerReply && <p className="mt-2 border-l-4 border-gold pl-3">Your reply: {r.ownerReply}</p>}
      </>
    )}
    fields={[{ name: 'ownerReply', label: 'Public reply', as: 'textarea', rows: 4, maxLength: 2000 }, { name: 'comment', label: 'Review text (edit only to remove private or offensive details)', as: 'textarea', rows: 5, required: true, maxLength: 2000 }]}
    initial={(r) => ({ ownerReply: r.ownerReply, comment: r.comment })} />
);

function Ratings() {
  const state = useAdminList('/admin/project-ratings');
  return (
    <section className="mt-10" aria-labelledby="ratings">
      <h2 id="ratings" className="mb-1 !text-2xl">Project ratings</h2>
      <p className="mb-4 text-muted">Each client can rate a project once. You can remove a rating but cannot add or change one.</p>
      <Loaded state={state}>{(rows) => (
        <FilteredList rows={rows} match={(r) => `${r.User.name} ${r.Project.title}`} empty="No ratings yet.">
          {(r) => (
            <li key={r.id} className="panel flex flex-wrap items-center justify-between gap-3 !p-4">
              <p className="min-w-0 break-words"><Stars value={r.rating} /> <strong>{r.User.name}</strong> on <a className="link" href={`/gallery/${r.Project.id}`}>{r.Project.title}</a>, {formatDate(r.updatedAt)}</p>
              <ConfirmButton onConfirm={async () => { await api.delete(`/admin/project-ratings/${r.id}`); await state.reload(); }}>Delete rating</ConfirmButton>
            </li>
          )}
        </FilteredList>
      )}</Loaded>
    </section>
  );
}

export const Comments = () => (
  <>
    <Moderate path="comments" title="Comments and ratings" empty="No comments yet." intro="Comments on your projects appear to other clients once approved. To reply, open the project in the gallery and comment there."
      match={(c) => `${c.User.name} ${c.body} ${c.Project.title}`}
      render={(c) => (
        <>
          <p><strong>{c.User.name}</strong> on <a className="link" href={`/gallery/${c.Project.id}`}>{c.Project.title}</a></p>
          <p className="text-sm text-muted">{formatDate(c.createdAt)}</p>
          <p className="mt-2 whitespace-pre-line break-words">{c.body}</p>
        </>
      )}
      fields={[{ name: 'body', label: 'Comment', as: 'textarea', rows: 4, required: true, maxLength: 1000 }]}
      initial={(c) => ({ body: c.body })} />
    <Ratings />
  </>
);

const SOURCES = ['', 'WhatsApp', 'Instagram', 'TikTok', 'Facebook', 'In person', 'Email'];
const noteFields = [
  { name: 'name', label: 'Client name', required: true, maxLength: 100, hint: 'Only the first name and last initial are shown publicly.' },
  { name: 'session', label: 'Which shoot? (optional)', maxLength: 100 },
  { name: 'rating', label: 'Stars (1 to 5)', type: 'number', min: 1, max: 5, required: true },
  { name: 'source', label: 'Where did they say it?', options: SOURCES.map((s) => [s, s || 'Not stated']) },
  { name: 'comment', label: 'Their words', as: 'textarea', rows: 5, required: true, minLength: 10, maxLength: 2000, wide: true },
  { name: 'published', label: 'Show on the website', type: 'checkbox' },
];

// Kind words clients sent on WhatsApp, Instagram and so on. Only add reviews the client agreed to share, worded as they wrote them.
export function Testimonials() {
  const state = useAdminList('/admin/testimonials');
  const [editing, setEditing] = useState(undefined);
  return (
    <>
      <Title action={<button className="btn-primary" onClick={() => setEditing(null)}>Add a review</button>}>Reviews from messages</Title>
      <p className="mb-4 text-muted">Clients often send kind words on WhatsApp or Instagram. With their permission, add them here so visitors can see them. Type what they actually wrote and give the star rating they meant. These appear on the Reviews page and the home page beside reviews written on the site.</p>
      <Loaded state={state}>{(rows) => (rows.length ? (
        <ul className="space-y-3">
          {rows.map((t) => (
            <li key={t.id} className="panel">
              <div className="flex flex-wrap items-start justify-between gap-2"><div className="min-w-0 flex-1"><p><Stars value={t.rating} /> <strong>{t.name}</strong>{t.session && <span className="text-muted">, {t.session}</span>}</p><p className="mt-2 whitespace-pre-line break-words">{t.comment}</p><p className="mt-1 text-sm text-muted">{t.source || 'Source not stated'}, {formatDate(t.createdAt)}</p></div><Badge value={t.published ? 'published' : 'hidden'} /></div>
              <div className="mt-3 flex flex-wrap gap-2">
                <Action run={async () => { await api.patch(`/admin/testimonials/${t.id}`, { published: !t.published }); await state.reload(); }}>{t.published ? 'Hide' : 'Show'}</Action>
                <button className="btn-quiet btn-sm" onClick={() => setEditing(t)}>Edit</button>
                <ConfirmButton onConfirm={async () => { await api.delete(`/admin/testimonials/${t.id}`); await state.reload(); }}>Delete</ConfirmButton>
              </div>
            </li>
          ))}
        </ul>
      ) : <p className="panel text-muted">Nothing here yet. Add the first review a client sent you.</p>)}</Loaded>
      {editing !== undefined && (
        <EditModal title={editing ? 'Edit review' : 'Add a review'} fields={noteFields} onClose={() => setEditing(undefined)}
          initial={editing || { name: '', session: '', rating: 5, source: 'WhatsApp', comment: '', published: true }}
          onSave={async (v) => {
            const body = { name: v.name, session: v.session, rating: Number(v.rating), source: v.source, comment: v.comment, published: Boolean(v.published) };
            if (editing) await api.patch(`/admin/testimonials/${editing.id}`, body); else await api.post('/admin/testimonials', body);
            await state.reload();
          }} />
      )}
    </>
  );
}
