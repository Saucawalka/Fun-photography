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

export const Comments = () => (
  <Moderate path="comments" title="Comments" empty="No comments yet." intro="Comments on your portfolio appear publicly once approved. To reply, open the work in the gallery and comment there."
    match={(c) => `${c.User.name} ${c.body} ${c.PortfolioItem.title}`}
    render={(c) => (
      <>
        <p><strong>{c.User.name}</strong> on <a className="link" href={`/gallery?work=${c.PortfolioItem.id}`}>{c.PortfolioItem.title}</a></p>
        <p className="text-sm text-muted">{formatDate(c.createdAt)}</p>
        <p className="mt-2 whitespace-pre-line break-words">{c.body}</p>
      </>
    )}
    fields={[{ name: 'body', label: 'Comment', as: 'textarea', rows: 4, required: true, maxLength: 1000 }]}
    initial={(c) => ({ body: c.body })} />
);
