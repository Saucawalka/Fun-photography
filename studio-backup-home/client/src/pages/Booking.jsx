import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../lib/api';
import { useApp } from '../lib/context';
import { useFetch, useMeta } from '../lib/hooks';
import { dayKey, duration, formatDateTime, formatLongDate, formatTime, money, priceLabel, timeZone } from '../lib/format';
import { Alert, Empty, Field, Loaded, PageHead } from '../components/ui';

const CATEGORY_LABEL = { Portrait: 'Portraits', Outdoor: 'Outdoor', 'Special shoot': 'Special shoots', Event: 'Events' };

const Tick = () => <svg aria-hidden="true" viewBox="0 0 16 16" className="mt-1.5 size-3.5 shrink-0 text-gold" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="m3 8.5 3.2 3L13 4.5" /></svg>;

function PackageCard({ pkg, chosen, onChoose }) {
  return (
    <label className={`flex h-full cursor-pointer flex-col rounded-xl border-2 p-4 has-focus-visible:outline-3 has-focus-visible:outline-amber ${chosen ? 'border-gold bg-mist/50' : 'border-line bg-paper hover:border-gold/60'}`}>
      <input type="radio" name="package" className="sr-only" checked={chosen} onChange={onChoose} />
      <span className="font-display text-lg font-semibold leading-tight">{pkg.tier && pkg.groupName ? pkg.tier : pkg.name}</span>
      <span className="mt-1 font-display text-2xl font-bold text-gold">{priceLabel(pkg)}</span>
      <span className="text-sm text-muted">{duration(pkg.durationMinutes)} session{pkg.priceType !== 'fixed' && ', price agreed with the studio'}</span>
      {pkg.features.length > 0 && (
        <ul className="mt-3 space-y-1 text-[0.97rem]">{pkg.features.map((f) => <li key={f} className="flex gap-2"><Tick />{f}</li>)}</ul>
      )}
      {chosen && <span className="mt-auto pt-3 text-sm font-semibold text-gold">Selected</span>}
    </label>
  );
}

function Packages({ list, packageId, onChoose }) {
  const categories = useMemo(() => [...new Set(list.map((p) => p.category))], [list]);
  const current = list.find((p) => p.id === packageId);
  const [tab, setTab] = useState(current?.category || categories[0]);
  useEffect(() => { if (current) setTab(current.category); }, [current?.category]); // eslint-disable-line react-hooks/exhaustive-deps
  const shown = list.filter((p) => p.category === tab);
  const groups = [...new Set(shown.map((p) => p.groupName))];
  return (
    <>
      <div role="group" aria-label="Kind of session" className="mb-5 flex flex-wrap gap-2">
        {categories.map((c) => (
          <button key={c} type="button" aria-pressed={tab === c} onClick={() => setTab(c)} className={`btn btn-sm ${tab === c ? 'border-gold bg-gold text-black' : 'border-line bg-paper hover:border-gold'}`}>{CATEGORY_LABEL[c] || c}</button>
        ))}
      </div>
      <fieldset className="space-y-6">
        <legend className="sr-only">Package</legend>
        {groups.map((g) => (
          <div key={g || 'all'}>
            {g && <h3 className="mb-3">{g}</h3>}
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {shown.filter((p) => p.groupName === g).map((p) => <PackageCard key={p.id} pkg={p} chosen={p.id === packageId} onChoose={() => onChoose(p.id)} />)}
            </div>
          </div>
        ))}
      </fieldset>
    </>
  );
}

function Extras({ addOns, picked, setPicked }) {
  if (!addOns.length) return null;
  const set = (id, qty) => setPicked((p) => { const n = { ...p }; if (qty > 0) n[id] = qty; else delete n[id]; return n; });
  return (
    <ul className="grid gap-3 sm:grid-cols-2">
      {addOns.map((a) => (
        <li key={a.id} className="flex items-center justify-between gap-3 rounded-lg border border-line p-3">
          <div className="min-w-0">
            <p className="font-semibold">{a.name}</p>
            <p className="text-sm text-muted">{a.quoted ? `${a.priceNote}. The studio confirms the price.` : `${money(a.price, a.currency)} ${a.unit}`}</p>
          </div>
          {a.quoted ? (
            <label className="flex min-h-11 items-center gap-2"><input type="checkbox" className="size-5 accent-gold" checked={Boolean(picked[a.id])} onChange={(e) => set(a.id, e.target.checked ? 1 : 0)} /><span className="sr-only">Add {a.name}</span>Add</label>
          ) : (
            <div className="flex items-center gap-1" role="group" aria-label={`Quantity of ${a.name}`}>
              <button type="button" className="btn-quiet btn-sm !px-3" aria-label={`Fewer ${a.name}`} disabled={!picked[a.id]} onClick={() => set(a.id, (picked[a.id] || 0) - 1)}>−</button>
              <span className="w-8 text-center font-bold" aria-live="polite">{picked[a.id] || 0}</span>
              <button type="button" className="btn-quiet btn-sm !px-3" aria-label={`More ${a.name}`} disabled={(picked[a.id] || 0) >= 50} onClick={() => set(a.id, (picked[a.id] || 0) + 1)}>+</button>
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}

function Calendar({ days, selected, onSelect }) {
  const keys = Object.keys(days).sort();
  const parse = (k) => new Date(`${k}T12:00:00`);
  const start = parse(selected || keys[0]);
  const [month, setMonth] = useState(new Date(start.getFullYear(), start.getMonth(), 1));
  const first = (month.getDay() + 6) % 7; // week starts Monday
  const count = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const monthKey = dayKey(month).slice(0, 7);
  const shift = (n) => setMonth(new Date(month.getFullYear(), month.getMonth() + n, 1));
  return (
    <div>
      <div className="mb-3 flex items-center justify-between">
        <button type="button" className="btn-quiet btn-sm" onClick={() => shift(-1)} disabled={monthKey <= keys[0].slice(0, 7)}>Earlier</button>
        <p aria-live="polite" className="font-display text-lg font-semibold">{month.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</p>
        <button type="button" className="btn-quiet btn-sm" onClick={() => shift(1)} disabled={monthKey >= keys.at(-1).slice(0, 7)}>Later</button>
      </div>
      <div aria-hidden="true" className="grid grid-cols-7 text-center text-sm text-muted">{['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map((d) => <span key={d}>{d}</span>)}</div>
      <div className="mt-1 grid grid-cols-7 gap-1">
        {Array.from({ length: first }, (_, i) => <span key={`b${i}`} />)}
        {Array.from({ length: count }, (_, i) => {
          const key = `${monthKey}-${String(i + 1).padStart(2, '0')}`;
          const open = Boolean(days[key]);
          return (
            <button key={key} type="button" disabled={!open} aria-pressed={selected === key} onClick={() => onSelect(key)}
              aria-label={`${formatLongDate(parse(key))}${open ? `, ${days[key].length} times available` : ', unavailable'}`}
              className={`aspect-square min-h-9 rounded-lg text-center ${selected === key ? 'bg-gold font-bold text-black' : open ? 'border-2 border-gold bg-paper font-bold text-gold hover:bg-mist' : '!cursor-default text-[#7d765f]'}`}>
              {i + 1}
            </button>
          );
        })}
      </div>
      <p className="mt-2 text-sm text-muted">Outlined dates have open times.</p>
    </div>
  );
}

export default function Booking() {
  const { settings, user } = useApp();
  useMeta('Book a session', 'See every package and price, pick a time, then pay a deposit or make an offer.', settings.studioName);
  const navigate = useNavigate();
  const location = useLocation();
  const [params, setParams] = useSearchParams();
  const types = useFetch('/session-types');
  const extras = useFetch('/add-ons');
  const typeId = Number(params.get('package')) || null;
  const slotId = Number(params.get('time')) || null;
  const slots = useFetch(typeId ? `/availability?sessionTypeId=${typeId}` : null);
  const [day, setDay] = useState('');
  const [picked, setPicked] = useState({});
  const [mode, setMode] = useState('list');
  const [offer, setOffer] = useState({ amount: '', message: '' });
  const [details, setDetails] = useState({ notes: '', phone: undefined });
  const [state, setState] = useState({ busy: false, error: '' });

  const update = (changes) => setParams((old) => { const n = new URLSearchParams(old); for (const [k, v] of Object.entries(changes)) { if (v) n.set(k, v); else n.delete(k); } return n; }, { replace: true });
  const pkg = types.data?.find((t) => t.id === typeId);
  const slot = slots.data?.find((s) => s.id === slotId);
  const chosenExtras = (extras.data || []).filter((a) => picked[a.id]).map((a) => ({ ...a, qty: a.quoted ? 1 : picked[a.id] }));
  const extrasTotal = chosenExtras.reduce((sum, a) => sum + (a.quoted ? 0 : a.price * a.qty), 0);
  const listTotal = pkg ? pkg.price + extrasTotal : 0;
  const quoteOnly = Boolean(pkg && (pkg.priceType !== 'fixed' || chosenExtras.some((a) => a.quoted)));
  const useOffer = quoteOnly || mode === 'offer';
  const deposit = Math.ceil((listTotal * (settings.depositPercent || 50)) / 100);

  const byDay = {};
  for (const s of slots.data || []) (byDay[dayKey(s.startsAt)] ||= []).push(s);

  const choosePackage = (id) => { setDay(''); update({ package: String(id), time: '' }); };
  const submit = async (e) => {
    e.preventDefault();
    if (state.busy) return;
    const amount = Number(offer.amount || (quoteOnly ? listTotal : 0));
    if (useOffer && (!amount || amount < 1)) { setState({ busy: false, error: 'Enter the amount you would like to pay.' }); return; }
    setState({ busy: true, error: '' });
    try {
      const { data } = await api.post('/bookings', {
        slotId, sessionTypeId: typeId, notes: details.notes, phone: details.phone ?? user.phone,
        addOns: chosenExtras.map((a) => ({ id: a.id, qty: a.qty })),
        ...(useOffer && { offer: { amount, message: offer.message } }),
      });
      navigate(`/booking/${data.reference}`);
    } catch (err) {
      if (err.response?.status === 409) { update({ time: '' }); slots.reload(); }
      setState({ busy: false, error: err.userMessage });
    }
  };

  return (
    <>
      <PageHead title="Book a session">Choose a package, pick a time, then pay a {settings.depositPercent || 50}% deposit to secure your date. Want a different price? Make your own offer and agree it with the photographer.</PageHead>
      <div className="wrap grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start">
        <div className="min-w-0 space-y-6">
          <section className="panel" aria-labelledby="step1">
            <h2 id="step1" className="mb-4">1. Choose a package</h2>
            <Loaded state={types}>{(list) => (list.length ? <Packages list={list} packageId={typeId} onChoose={choosePackage} /> : <Empty>Online booking is not open yet. <Link className="link" to="/enquiry">Send an enquiry</Link> instead.</Empty>)}</Loaded>
          </section>

          {pkg && (
            <section className="panel" aria-labelledby="step2">
              <h2 id="step2" className="mb-1">2. Pick a date and time</h2>
              <p className="mb-4 text-muted">Times are shown in your time zone ({timeZone()}).</p>
              <Loaded state={slots}>{() => (Object.keys(byDay).length ? (
                <div className="grid gap-8 md:grid-cols-[minmax(0,24rem)_1fr]">
                  <Calendar key={typeId} days={byDay} selected={day || (slot ? dayKey(slot.startsAt) : '')} onSelect={(d) => { setDay(d); update({ time: '' }); }} />
                  <div aria-live="polite">
                    {byDay[day || (slot ? dayKey(slot.startsAt) : '')] ? (
                      <>
                        <h3 className="mb-3">{formatLongDate(`${day || dayKey(slot.startsAt)}T12:00:00`)}</h3>
                        <div className="flex flex-wrap gap-2">
                          {byDay[day || dayKey(slot.startsAt)].map((s) => <button key={s.id} type="button" aria-pressed={slotId === s.id} onClick={() => update({ time: String(s.id) })} className={`btn ${slotId === s.id ? 'bg-gold text-black' : 'border-line hover:border-gold'}`}>{formatTime(s.startsAt)}</button>)}
                        </div>
                      </>
                    ) : <p className="text-muted">Select a date to see its open times.</p>}
                  </div>
                </div>
              ) : <Empty>No open dates for this package right now. <Link className="link" to="/enquiry">Ask about other dates</Link>.</Empty>)}</Loaded>
            </section>
          )}

          {pkg && (extras.data || []).length > 0 && (
            <section className="panel" aria-labelledby="step3">
              <h2 id="step3" className="mb-1">3. Add extras (optional)</h2>
              <p className="mb-4 text-muted">Extras with a set price are added to your total. For the others the studio confirms the price with you.</p>
              <Extras addOns={extras.data} picked={picked} setPicked={setPicked} />
            </section>
          )}

          {pkg && slot && (
            <section className="panel" aria-labelledby="step4">
              <h2 id="step4" className="mb-3">4. Agree the price and book</h2>
              {!user ? (
                <div className="flex flex-wrap items-center gap-3">
                  <Link className="btn-primary" to="/login" state={{ from: location.pathname + location.search }}>Sign in to book</Link>
                  <Link className="link" to="/register" state={{ from: location.pathname + location.search }}>Create an account</Link>
                </div>
              ) : user.role === 'admin' ? <p>To book for a customer, use <Link className="link" to="/admin/bookings">Dashboard, Bookings</Link>.</p> : (
                <form onSubmit={submit} className="max-w-xl space-y-5">
                  <fieldset className="space-y-3">
                    <legend className="mb-1 font-semibold">How would you like to settle the price?</legend>
                    <label className={`block rounded-lg border-2 p-3 ${quoteOnly ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'} ${!useOffer ? 'border-gold bg-mist/40' : 'border-line'}`}>
                      <input type="radio" name="how" className="mr-2 accent-gold" disabled={quoteOnly} checked={!useOffer} onChange={() => setMode('list')} />
                      <strong>Book at the listed price: {money(listTotal, pkg.currency)}</strong>
                      <span className="mt-1 block text-muted">{quoteOnly ? 'Not available: part of this booking is priced with the studio, so send an offer below.' : `Pay a deposit of ${money(deposit, pkg.currency)} next to secure your date.`}</span>
                    </label>
                    <label className={`block cursor-pointer rounded-lg border-2 p-3 ${useOffer ? 'border-gold bg-mist/40' : 'border-line'}`}>
                      <input type="radio" name="how" className="mr-2 accent-gold" checked={useOffer} onChange={() => { setMode('offer'); setOffer((o) => ({ ...o, amount: o.amount || String(listTotal) })); }} />
                      <strong>Make your own offer</strong>
                      <span className="mt-1 block text-muted">Name your price. The photographer can accept, decline or reply with another amount, and you keep going until you agree. Your time is held for 48 hours.</span>
                    </label>
                  </fieldset>
                  {useOffer && (
                    <div className="space-y-4 rounded-lg border border-line p-4">
                      <Field label={`Your offer (${pkg.currency})`} type="number" inputMode="numeric" required value={offer.amount || (quoteOnly ? String(listTotal) : '')} onChange={(e) => setOffer({ ...offer, amount: e.target.value })}
                        hint={quoteOnly ? `The listed price starts at ${money(listTotal, pkg.currency)}. Tell us what you need, such as how many pictures.` : `The listed price is ${money(listTotal, pkg.currency)}.`} />
                      <Field as="textarea" rows="3" label="Message to the photographer (optional)" maxLength={1000} value={offer.message} onChange={(e) => setOffer({ ...offer, message: e.target.value })} />
                    </div>
                  )}
                  <Field label="Phone number (optional)" type="tel" autoComplete="tel" maxLength={40} value={details.phone ?? user.phone} onChange={(e) => setDetails({ ...details, phone: e.target.value })} />
                  <Field as="textarea" rows="3" label="Anything we should know? (optional)" maxLength={2000} value={details.notes} onChange={(e) => setDetails({ ...details, notes: e.target.value })} />
                  <Alert>{state.error}</Alert>
                  <button className="btn-primary" disabled={state.busy}>{state.busy ? 'Saving…' : useOffer ? 'Send my offer' : 'Book and continue to payment'}</button>
                </form>
              )}
            </section>
          )}
        </div>

        <aside aria-labelledby="summary" className="panel lg:sticky lg:top-4">
          <h2 id="summary" className="!text-xl">Your booking</h2>
          {!pkg ? <p className="mt-2 text-muted">Choose a package to see your total.</p> : (
            <dl className="mt-3 space-y-2">
              <div><dt className="text-sm text-muted">Package</dt><dd className="font-semibold">{pkg.name}</dd></div>
              <div><dt className="text-sm text-muted">When</dt><dd>{slot ? formatDateTime(slot.startsAt) : 'Not chosen yet'}</dd></div>
              {chosenExtras.length > 0 && (
                <div><dt className="text-sm text-muted">Extras</dt><dd><ul>{chosenExtras.map((a) => <li key={a.id}>{a.quoted ? `${a.name} (${a.priceNote})` : `${a.qty} × ${a.name}, ${money(a.price * a.qty, a.currency)}`}</li>)}</ul></dd></div>
              )}
              <div className="border-t border-line pt-2"><dt className="text-sm text-muted">{quoteOnly ? 'Listed price from' : 'Total'}</dt><dd className="font-display text-2xl font-bold text-gold">{money(listTotal, pkg.currency)}</dd></div>
              {!quoteOnly && <div><dt className="text-sm text-muted">Deposit to secure the date ({settings.depositPercent || 50}%)</dt><dd className="font-semibold">{money(deposit, pkg.currency)}</dd></div>}
            </dl>
          )}
          <p className="mt-4 border-t border-line pt-3 text-sm text-muted">{settings.bookingPolicy}</p>
        </aside>
      </div>
    </>
  );
}
