import { useState } from 'react';
import { Link } from 'react-router-dom';
import { formatDate, money } from '../lib/format';
import { Loaded, Stars } from '../components/ui';
import { Title, useAdminList } from './shared';

const shortDay = (d) => new Date(`${d}T12:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });

function DataTable({ caption, head, rows }) {
  return (
    <details className="mt-3">
      <summary className="text-gold underline">View as table</summary>
      <div className="max-h-64 overflow-auto">
        <table className="mt-2 w-full text-left text-[0.95rem]">
          <caption className="sr-only">{caption}</caption>
          <thead><tr>{head.map((h) => <th key={h} scope="col" className="border-b border-line py-1">{h}</th>)}</tr></thead>
          <tbody>{rows.map((r) => <tr key={r[0]}>{r.map((c, i) => <td key={i} className="border-b border-line py-1 tabular-nums">{c}</td>)}</tr>)}</tbody>
        </table>
      </div>
    </details>
  );
}

// One measure per chart, so every chart has a single scale and needs no legend.
function Columns({ title, data, field, unit }) {
  const [hover, setHover] = useState(null);
  const max = Math.max(1, ...data.map((d) => d[field]));
  const total = data.reduce((s, d) => s + d[field], 0);
  const active = hover === null ? null : data[hover];
  return (
    <figure className="panel min-w-0">
      <figcaption>
        <h2 className="!text-xl">{title}</h2>
        <p className="h-6 text-muted" aria-live="off">{active ? `${shortDay(active.date)}: ${active[field]} ${active[field] === 1 ? unit.slice(0, -1) : unit}` : `${total} ${total === 1 ? unit.slice(0, -1) : unit} in this period`}</p>
      </figcaption>
      <div className="mt-3 flex gap-2" aria-hidden="true">
        <div className="flex h-40 flex-col justify-between text-right text-sm tabular-nums text-muted"><span>{max}</span><span>0</span></div>
        <div className="flex h-40 min-w-0 flex-1 items-end border-b border-[#8a8065] border-t border-t-line" onMouseLeave={() => setHover(null)}>
          {data.map((d, i) => (
            <div key={d.date} className="flex h-full min-w-0 flex-1 items-end justify-center px-px" onMouseEnter={() => setHover(i)} onClick={() => setHover(i)}>
              <div className={`w-full max-w-6 rounded-t ${hover === i ? 'bg-ink' : 'bg-gold'}`} style={{ height: `${(d[field] / max) * 100}%`, minHeight: d[field] ? 3 : 0 }} />
            </div>
          ))}
        </div>
      </div>
      <div className="mt-1 flex justify-between pl-7 text-sm text-muted" aria-hidden="true"><span>{shortDay(data[0].date)}</span><span>{shortDay(data.at(-1).date)}</span></div>
      <DataTable caption={title} head={['Day', title]} rows={data.map((d) => [shortDay(d.date), d[field]])} />
    </figure>
  );
}

function Bars({ title, data, empty, capitalise = false }) {
  const max = Math.max(1, ...data.map((d) => d.total));
  return (
    <section className="panel min-w-0">
      <h2 className="mb-3 !text-xl">{title}</h2>
      {data.some((d) => d.total) ? (
        <ul className="space-y-2">
          {data.map((d) => (
            <li key={d.label}>
              <div className="flex justify-between gap-3"><span className={`truncate ${capitalise ? 'capitalize' : ''}`}>{d.label}</span><span className="tabular-nums">{d.total}</span></div>
              <div aria-hidden="true" className="h-2"><div className="h-full rounded-r bg-gold" style={{ width: `${(d.total / max) * 100}%` }} /></div>
            </li>
          ))}
        </ul>
      ) : <p className="text-muted">{empty}</p>}
    </section>
  );
}

export default function Overview() {
  const [days, setDays] = useState(30);
  const state = useAdminList(`/admin/analytics?days=${days}`);
  const upcoming = useAdminList('/admin/bookings');
  const next = (upcoming.data || []).filter((b) => ['pending', 'confirmed'].includes(b.status) && new Date(b.startsAt) > new Date()).sort((a, b) => new Date(a.startsAt) - new Date(b.startsAt)).slice(0, 5);
  return (
    <>
      <Title action={(
        <select className="input !w-auto" aria-label="Reporting period" value={days} onChange={(e) => setDays(Number(e.target.value))}>
          <option value={7}>Last 7 days</option><option value={30}>Last 30 days</option><option value={90}>Last 90 days</option>
        </select>
      )}>Overview</Title>
      <Loaded state={state}>{(a) => (
        <div className="space-y-5">
          <section aria-label="Needs your attention" className="grid gap-3 sm:grid-cols-3 xl:grid-cols-5">
            {[['Bookings to confirm', a.totals.pendingBookings, 'bookings'], ['Proposals to answer', a.totals.requestsWaiting, 'requests'], ['Comments to approve', a.totals.pendingComments, 'comments'], ['New enquiries', a.totals.newEnquiries, 'enquiries'], ['Reviews to approve', a.totals.pendingReviews, 'reviews']].map(([label, n, to]) => (
              <Link key={label} to={`/admin/${to}`} className={`panel block hover:border-gold ${n ? '!border-l-4 !border-l-amber' : ''}`}><span className="block font-display text-3xl font-bold">{n}</span>{label}</Link>
            ))}
          </section>
          <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {[
              ['Bookings made', a.totals.bookings],
              ['Confirmed and completed value', Object.entries(a.bookedValue).map(([c, v]) => money(v, c)).join(' + ') || '0'],
              ['Page views', a.totals.views],
              ['Daily visitors, summed', a.totals.visitorDays],
            ].map(([k, v]) => <div key={k} className="panel !p-4"><dt className="text-muted">{k}</dt><dd className="break-words font-display text-2xl font-bold">{v}</dd></div>)}
          </dl>
          <div className="grid gap-5 xl:grid-cols-2">
            <Columns title="Page views per day" data={a.series} field="views" unit="views" />
            <Columns title="Bookings made per day" data={a.series} field="bookings" unit="bookings" />
          </div>
          <div className="grid gap-5 md:grid-cols-2">
            <Bars capitalise title="Bookings by status" data={a.byStatus} empty="No bookings in this period." />
            <Bars title="Bookings by session type" data={a.bySession} empty="No bookings in this period." />
            <section className="panel">
              <h2 className="!text-xl">Ratings, all time</h2>
              {a.ratings.count ? (
                <>
                  <p className="mt-2"><span className="font-display text-3xl font-bold">{a.ratings.average.toFixed(1)}</span> <Stars value={a.ratings.average} /> from {a.ratings.count} published</p>
                  <ul className="mt-2">{a.ratings.distribution.map((d) => <li key={d.label} className="flex items-center gap-2"><span className="w-14">{d.label}</span><span aria-hidden="true" className="h-2 flex-1"><span className="block h-full rounded-r bg-gold" style={{ width: `${(d.total / a.ratings.count) * 100}%` }} /></span><span>{d.total}</span></li>)}</ul>
                </>
              ) : <p className="mt-2 text-muted">No published reviews yet.</p>}
            </section>
            <Bars title="Most viewed pages" data={a.topPages} empty="No visits recorded yet." />
          </div>
          <section className="panel">
            <h2 className="!text-xl">Next sessions</h2>
            {next.length ? <ul className="mt-2">{next.map((b) => <li key={b.id} className="border-t border-line py-2"><strong>{formatDate(b.startsAt)}</strong>: {b.sessionName} with {b.User.name} ({b.status})</li>)}</ul> : <p className="mt-2 text-muted">No upcoming sessions.</p>}
          </section>
        </div>
      )}</Loaded>
    </>
  );
}
