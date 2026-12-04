import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useApp } from '../lib/context';
import { useFetch, useMeta } from '../lib/hooks';
import { formatDate } from '../lib/format';
import { Empty, Loaded, PageHead, Stars } from '../components/ui';

export default function Reviews() {
  const { settings, user } = useApp();
  useMeta('Ratings and reviews', `Ratings and comments from clients of ${settings.studioName}.`, settings.studioName);
  const state = useFetch('/reviews');
  const [filter, setFilter] = useState(0);
  return (
    <>
      <PageHead title="Ratings and reviews">What clients say about their shoots. Clients with a completed session can leave a review, and the studio approves each one before it appears.</PageHead>
      <div className="wrap">
        <p className="mb-8">
          <Link className="btn-primary" to={user ? '/account' : '/login'} state={{ from: '/account' }}>{user ? 'Review a completed session' : 'Sign in to review your session'}</Link>
        </p>
        <Loaded state={state}>{(d) => (!d.count ? <Empty><p>No reviews have been published yet. Had a shoot with Funex? Be the first to leave one.</p><p className="mt-3"><Link className="btn-quiet" to="/gallery">See the work in the meantime</Link></p></Empty> : (
          <div className="grid items-start gap-8 md:grid-cols-[18rem_1fr]">
            <aside className="panel" aria-label="Rating summary">
              <p className="font-display text-5xl font-bold">{d.average.toFixed(1)}</p>
              <Stars value={d.average} className="text-2xl" />
              <p className="text-muted">{d.count} review{d.count > 1 ? 's' : ''}</p>
              <ul className="mt-3">
                {[5, 4, 3, 2, 1].map((n) => (
                  <li key={n}>
                    <button className={`flex w-full items-center gap-2 rounded px-1 py-1 ${filter === n ? 'bg-mist' : ''}`} aria-pressed={filter === n} onClick={() => setFilter(filter === n ? 0 : n)}>
                      <span className="w-14 text-left">{n} star</span>
                      <span aria-hidden="true" className="h-2 flex-1 overflow-hidden rounded bg-wall"><span className="block h-full bg-gold" style={{ width: `${(d.distribution[n - 1] / d.count) * 100}%` }} /></span>
                      <span className="w-6 text-right">{d.distribution[n - 1]}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </aside>
            <ul className="space-y-4">
              {d.reviews.filter((r) => !filter || r.rating === filter).map((r) => (
                <li key={r.id} className="panel">
                  <Stars value={r.rating} />
                  <blockquote className="mt-2 whitespace-pre-line break-words text-lg">{r.comment}</blockquote>
                  <p className="mt-2 text-muted">{r.author}, {r.session}, {formatDate(r.createdAt)}{r.editedByStudio && '. Text edited by the studio'}</p>
                  {r.ownerReply && <div className="mt-3 border-l-4 border-gold pl-4"><p className="font-semibold">Reply from the studio</p><p className="whitespace-pre-line">{r.ownerReply}</p></div>}
                </li>
              ))}
              {filter > 0 && !d.distribution[filter - 1] && <li><Empty>No {filter}-star reviews.</Empty></li>}
            </ul>
          </div>
        ))}</Loaded>
      </div>
    </>
  );
}
