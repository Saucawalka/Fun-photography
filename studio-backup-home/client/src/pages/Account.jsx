import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api';
import { useApp } from '../lib/context';
import { useFetch, useMeta } from '../lib/hooks';
import { PAYMENT, STATUS, downloadIcs, formatDate, formatDateTime, money } from '../lib/format';
import { Alert, ConfirmButton, Empty, Field, Loaded, Modal, PageHead, StarInput, Stars, useForm } from '../components/ui';

function ReviewForm({ booking, onDone, onClose }) {
  const existing = booking.review;
  const form = useForm({ rating: existing?.rating || 0, comment: existing?.comment || '' }, async (v) => {
    if (existing) await api.patch(`/reviews/${existing.id}`, v);
    else await api.post('/reviews', { ...v, bookingId: booking.id });
    await onDone();
    onClose();
  });
  return (
    <Modal title={`Review your ${booking.sessionName.toLowerCase()}`} onClose={onClose}>
      <form onSubmit={form.onSubmit} className="space-y-4">
        <StarInput value={form.values.rating} onChange={(rating) => form.setValues((v) => ({ ...v, rating }))} />
        <Field as="textarea" rows="5" label="Your comments" required minLength={10} maxLength={2000} hint="At least 10 characters. Reviews appear after the studio approves them." {...form.bind('comment')} />
        <Alert>{form.error}</Alert>
        <button className="btn-primary" disabled={form.busy || !form.values.rating}>{existing ? 'Save review' : 'Send review'}</button>
      </form>
    </Modal>
  );
}

function Profile() {
  const { user, setUser, signIn } = useApp();
  const profile = useForm({ name: user.name, phone: user.phone }, async (v) => { setUser((await api.patch('/auth/me', v)).data.user); return 'Details saved.'; });
  const pass = useForm({ currentPassword: '', newPassword: '' }, async (v) => {
    signIn((await api.post('/auth/password', v)).data);
    pass.setValues({ currentPassword: '', newPassword: '' });
    return 'Password changed. Other devices have been signed out.';
  });
  return (
    <div className="grid gap-6 md:grid-cols-2">
      <form onSubmit={profile.onSubmit} className="panel space-y-4">
        <h2>Your details</h2>
        <Field label="Full name" required maxLength={100} {...profile.bind('name')} />
        <Field label="Phone" type="tel" maxLength={40} {...profile.bind('phone')} />
        <Alert>{profile.error}</Alert><Alert tone="ok">{profile.done}</Alert>
        <button className="btn-primary" disabled={profile.busy}>Save details</button>
      </form>
      <form onSubmit={pass.onSubmit} className="panel space-y-4">
        <h2>Password</h2>
        <Field label="Current password" type="password" required autoComplete="current-password" {...pass.bind('currentPassword')} />
        <Field label="New password" type="password" required minLength={10} autoComplete="new-password" {...pass.bind('newPassword')} />
        <Alert>{pass.error}</Alert><Alert tone="ok">{pass.done}</Alert>
        <button className="btn-primary" disabled={pass.busy}>Change password</button>
      </form>
    </div>
  );
}

export default function Account() {
  const { user, settings, notes } = useApp();
  useMeta('My account', undefined, settings.studioName);
  const bookings = useFetch('/bookings');
  const enquiries = useFetch('/my/enquiries');
  const [reviewing, setReviewing] = useState(null);
  const newest = notes.items[0]?.id;
  useEffect(() => { if (newest) { bookings.reload(); enquiries.reload(); } }, [newest]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <>
      <PageHead title={`Hello, ${user.name.split(' ')[0]}`}>Your bookings, reviews and enquiries.</PageHead>
      <div className="wrap space-y-10">
        <section aria-labelledby="mine">
          <h2 id="mine" className="mb-4">Bookings</h2>
          <Loaded state={bookings}>{(list) => (!list.length ? <Empty>You have no bookings yet. <Link className="link" to="/booking">Book a session</Link></Empty> : (
            <ul className="space-y-3">
              {list.map((b) => {
                const upcoming = ['pending', 'negotiating', 'awaiting_payment', 'confirmed'].includes(b.status) && new Date(b.startsAt) > new Date();
                return (
                  <li key={b.id} className="panel flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <h3>{b.sessionName}</h3>
                      <p>{formatDateTime(b.startsAt)}, {money(b.price, b.currency)}</p>
                      <p className="text-muted">{b.reference}: <strong>{STATUS[b.status]}</strong>{b.status !== 'cancelled' && b.status !== 'negotiating' && <>, {PAYMENT[b.paymentStatus]}</>}. {b.location}</p>
                      {b.review && <p className="mt-1"><Stars value={b.review.rating} /> <span className="text-muted">Your review is {b.review.status}.</span></p>}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Link className="btn-primary btn-sm" to={`/booking/${b.reference}`}>{b.status === 'negotiating' ? 'Open negotiation' : b.paymentStatus === 'paid' || b.status === 'cancelled' ? 'Details' : 'Pay or manage'}</Link>
                      {!['negotiating', 'cancelled'].includes(b.status) && <Link className="btn-quiet btn-sm" to={`/invoice/${b.reference}`}>Invoice</Link>}
                      {upcoming && b.status === 'confirmed' && <button className="btn-quiet btn-sm" onClick={() => downloadIcs(b, settings.studioName)}>Add to calendar</button>}
                      {b.status === 'completed' && <button className="btn-primary btn-sm" onClick={() => setReviewing(b)}>{b.review ? 'Edit review' : 'Write a review'}</button>}
                      {b.review && <ConfirmButton onConfirm={async () => { await api.delete(`/reviews/${b.review.id}`); await bookings.reload(); }}>Delete review</ConfirmButton>}
                    </div>
                  </li>
                );
              })}
            </ul>
          ))}</Loaded>
        </section>
        <section aria-labelledby="enq">
          <h2 id="enq" className="mb-4">Enquiries</h2>
          <Loaded state={enquiries}>{(list) => (!list.length ? <Empty>No enquiries yet. <Link className="link" to="/enquiry">Ask a question</Link></Empty> : (
            <ul className="space-y-3">
              {list.map((e) => (
                <li key={e.id} className="panel">
                  <h3>{e.subject}</h3>
                  <p className="text-sm text-muted">Sent {formatDate(e.createdAt)}</p>
                  <p className="mt-2 whitespace-pre-line">{e.message}</p>
                  {[...e.replies].sort((a, b) => a.id - b.id).map((r) => <div key={r.id} className="mt-3 border-l-4 border-gold pl-4"><p className="font-semibold">Studio, {formatDate(r.createdAt)}</p><p className="whitespace-pre-line">{r.body}</p></div>)}
                </li>
              ))}
            </ul>
          ))}</Loaded>
        </section>
        <Profile />
      </div>
      {reviewing && <ReviewForm booking={reviewing} onDone={bookings.reload} onClose={() => setReviewing(null)} />}
    </>
  );
}
