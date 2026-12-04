import { useState } from 'react';
import { api } from '../lib/api';
import { useApp } from '../lib/context';
import { formatDate } from '../lib/format';
import { Alert, ConfirmButton, Field, Loaded, useForm } from '../components/ui';
import { Badge, EditModal, FilteredList, Title, useAdminList } from './shared';

const base = [
  { name: 'name', label: 'Name', required: true }, { name: 'email', label: 'Email', type: 'email', required: true },
  { name: 'phone', label: 'Phone' }, { name: 'subject', label: 'Subject', required: true },
  { name: 'message', label: 'Message', as: 'textarea', rows: 4, required: true, minLength: 10 },
];

function Reply({ enquiry, onSent }) {
  const [note, setNote] = useState('');
  const form = useForm({ body: '' }, async (v) => {
    const { data } = await api.post(`/admin/enquiries/${enquiry.id}/replies`, v);
    form.setValues({ body: '' });
    setNote(data.emailed ? 'Reply saved and emailed.' : data.visibleInAccount
      ? 'Reply saved. The customer can read it in their account. No email was sent.'
      : 'Reply saved, but NOT delivered: email is not set up and this person sent the enquiry without an account. Use "Open in your email app".');
    await onSent();
  });
  return (
    <form onSubmit={form.onSubmit} className="mt-3 space-y-2">
      <Field as="textarea" rows="3" label={`Reply to ${enquiry.name}`} required maxLength={5000} {...form.bind('body')} />
      <Alert>{form.error}</Alert><Alert tone="ok">{note}</Alert>
      <div className="flex flex-wrap gap-2">
        <button className="btn-primary btn-sm" disabled={form.busy}>Send reply</button>
        <a className="btn-quiet btn-sm" href={`mailto:${enquiry.email}?subject=${encodeURIComponent(`Re: ${enquiry.subject}`)}&body=${encodeURIComponent(form.values.body)}`}>Open in your email app</a>
      </div>
    </form>
  );
}

export default function Enquiries() {
  const state = useAdminList('/admin/enquiries');
  const { settings } = useApp();
  const [editing, setEditing] = useState(undefined);
  const [replyEdit, setReplyEdit] = useState(null);
  return (
    <>
      <Title action={<button className="btn-primary" onClick={() => setEditing(null)}>Log an enquiry</button>}>Enquiries</Title>
      {!settings.emailEnabled && <p className="mb-4 rounded-lg border-l-4 border-amber bg-paper px-4 py-3">Email is not set up, so replies are only visible to signed-in customers. Add SMTP settings on the server to send email.</p>}
      <Loaded state={state}>{(rows) => (
        <FilteredList rows={rows} statuses={['new', 'replied', 'closed']} match={(e) => `${e.name} ${e.email} ${e.subject} ${e.message}`} empty="No enquiries yet.">
          {(e) => (
            <li key={e.id} className="panel">
              <div className="flex flex-wrap justify-between gap-2"><h2 className="!text-lg">{e.subject}</h2><Badge value={e.status} /></div>
              <p className="break-words text-muted">{e.name}, <a className="underline" href={`mailto:${e.email}`}>{e.email}</a>{e.phone && `, ${e.phone}`}, {formatDate(e.createdAt)}{!e.UserId && ', no linked account'}</p>
              <p className="mt-2 whitespace-pre-line break-words">{e.message}</p>
              {[...e.replies].sort((a, b) => a.id - b.id).map((r) => (
                <div key={r.id} className="mt-3 border-l-4 border-mist pl-3">
                  <p className="whitespace-pre-line">{r.body}</p>
                  <p className="text-sm text-muted">{formatDate(r.createdAt)}, {r.emailed ? 'emailed' : 'not emailed'}{' '}
                    <button className="underline" onClick={() => setReplyEdit(r)}>Edit</button>{' '}
                    <ConfirmButton className="underline" onConfirm={async () => { await api.delete(`/admin/enquiry-replies/${r.id}`); await state.reload(); }}>Delete</ConfirmButton></p>
                </div>
              ))}
              <details className="mt-3"><summary className="link">Write a reply</summary><Reply enquiry={e} onSent={state.reload} /></details>
              <div className="mt-3 flex flex-wrap gap-2">
                <button className="btn-quiet btn-sm" onClick={() => setEditing(e)}>Edit</button>
                <ConfirmButton onConfirm={async () => { await api.delete(`/admin/enquiries/${e.id}`); await state.reload(); }}>Delete</ConfirmButton>
              </div>
            </li>
          )}
        </FilteredList>
      )}</Loaded>
      {editing !== undefined && (
        <EditModal title={editing ? 'Edit enquiry' : 'Log an enquiry'} onClose={() => setEditing(undefined)}
          fields={editing ? [...base, { name: 'status', label: 'Status', options: ['new', 'replied', 'closed'].map((s) => [s, s]) }] : base}
          initial={editing ? Object.fromEntries(['name', 'email', 'phone', 'subject', 'message', 'status'].map((k) => [k, editing[k]])) : { name: '', email: '', phone: '', subject: '', message: '' }}
          onSave={async (v) => { if (editing) await api.patch(`/admin/enquiries/${editing.id}`, v); else await api.post('/admin/enquiries', v); await state.reload(); }} />
      )}
      {replyEdit && <EditModal title="Edit reply" onClose={() => setReplyEdit(null)} initial={{ body: replyEdit.body }}
        fields={[{ name: 'body', label: 'Reply (editing does not resend any email)', as: 'textarea', rows: 5, required: true }]}
        onSave={async (v) => { await api.patch(`/admin/enquiry-replies/${replyEdit.id}`, v); await state.reload(); }} />}
    </>
  );
}
