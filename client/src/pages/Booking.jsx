import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../lib/api';
import { useApp } from '../lib/context';
import { useFetch, useMeta } from '../lib/hooks';
import { contactDetails } from '../lib/contact';
import { dayKey, duration, formatDateTime, formatLongDate, formatTime, money, timeZone } from '../lib/format';
import { depositOf, extraPriceLabel, isFixed, priceLabel, quote, sections, seasonDates, whatsappText } from '../lib/packages';
import Calendar from '../components/Calendar';
import { NewRequestModal } from '../components/Negotiation';
import { Alert, Empty, Field, Loaded, PageHead, useForm } from '../components/ui';

const STORE = 'studio.booking';
const load = () => { try { return JSON.parse(sessionStorage.getItem(STORE)) || {}; } catch { return {}; } };
const save = (value) => { try { sessionStorage.setItem(STORE, JSON.stringify(value)); } catch { /* private window: nothing to remember */ } };

const PLACES = [['Ibadan', 'Ibadan (studio or a location we agree)'], ['Lagos', 'Lagos (location to be agreed)'], ['Other', 'Somewhere else']];

function Inclusions({ text }) {
  const lines = (text || '').split('\n').map((l) => l.trim()).filter(Boolean);
  if (!lines.length) return null;
  return <ul className="mt-2 space-y-0.5 text-[0.97rem]">{lines.map((l) => <li key={l} className="flex gap-2"><span aria-hidden="true" className="text-gold">✓</span>{l}</li>)}</ul>;
}

const Season = ({ p }) => (p.season ? (
  <span className={`inline-block rounded-full px-3 py-0.5 text-sm font-semibold ${p.inSeason ? 'bg-gold text-black' : 'border border-line text-muted'}`}>
    {p.inSeason ? 'On now: ' : 'Season: '}{p.season}{seasonDates(p) && ` (${seasonDates(p)})`}
  </span>
) : null);

const pickStyle = (on) => `cursor-pointer rounded-xl border-2 p-4 has-focus-visible:outline-3 has-focus-visible:outline-amber ${on ? 'border-gold bg-mist/50' : 'border-line bg-paper hover:border-gold/60'}`;

function SinglePackage({ p, chosen, onPick }) {
  return (
    <label className={`flex flex-col ${pickStyle(chosen === p.id)}`}>
      <input type="radio" name="package" className="sr-only" checked={chosen === p.id} onChange={() => onPick(p.id)} />
      <span className="font-display text-xl font-semibold">{p.name}</span>
      <span className="mt-1 text-xl font-bold text-gold">{priceLabel(p)}</span>
      <span className="text-muted">{duration(p.durationMinutes)}{p.pricing !== 'fixed' && ', price agreed with the photographer'}</span>
      <Season p={p} />
      <Inclusions text={p.inclusions} />
      {p.description && <span className="mt-2 text-muted">{p.description}</span>}
    </label>
  );
}

function FamilyPackage({ card, chosen, onPick }) {
  return (
    <fieldset className="rounded-xl border-2 border-line bg-paper p-4 sm:col-span-2 lg:col-span-1">
      <legend className="px-1 font-display text-xl font-semibold">{card.family}</legend>
      <Season p={card.tiers[0]} />
      <div className="mt-3 grid gap-2">
        {card.tiers.map((t) => (
          <label key={t.id} className={`flex items-center justify-between gap-3 ${pickStyle(chosen === t.id)} !p-3`}>
            <input type="radio" name="package" className="sr-only" checked={chosen === t.id} onChange={() => onPick(t.id)} />
            <span><strong>{t.tier}</strong><span className="block text-sm text-muted">{duration(t.durationMinutes)}</span></span>
            <span className="text-lg font-bold text-gold">{priceLabel(t)}</span>
          </label>
        ))}
      </div>
      <Inclusions text={card.tiers[0].inclusions} />
    </fieldset>
  );
}

function QuickRequest({ summary, user }) {
  const [sent, setSent] = useState(false);
  const form = useForm({ name: user?.name || '', email: user?.email || '', phone: user?.phone || '', message: '', website: '' }, async (v) => {
    await api.post('/enquiries', {
      name: v.name, email: v.email, phone: v.phone, website: v.website,
      subject: `Booking request: ${summary.split('\n')[1]?.replace('Package: ', '') || 'photo session'}`.slice(0, 150),
      message: `${summary}\n\n${v.message}`.trim().slice(0, 5000),
    });
    setSent(true);
  });
  if (sent) return <p role="status" className="rounded-lg border border-ok p-3 text-ok">Request sent. We will reply by phone, WhatsApp or email to agree the details.</p>;
  return (
    <form onSubmit={form.onSubmit} className="space-y-3">
      <Field label="Your name" required maxLength={100} autoComplete="name" {...form.bind('name')} />
      <Field label="Email" type="email" required maxLength={190} autoComplete="email" {...form.bind('email')} />
      <Field label="Phone or WhatsApp number" type="tel" required maxLength={40} autoComplete="tel" {...form.bind('phone')} />
      <Field as="textarea" rows="3" label="Anything else? (optional)" maxLength={2000} {...form.bind('message')} />
      <div className="absolute -left-[9999px]" aria-hidden="true"><label>Leave this empty<input tabIndex={-1} autoComplete="off" {...(({ error, ...p }) => p)(form.bind('website'))} /></label></div>
      <Alert>{form.error}</Alert>
      <button className="btn-quiet w-full" disabled={form.busy}>{form.busy ? 'Sending…' : 'Send request without an account'}</button>
    </form>
  );
}

export default function Booking() {
  const { settings, user } = useApp();
  const navigate = useNavigate();
  const contact = contactDetails(settings);
  useMeta('Prices and booking', 'See the full price list for portrait, outdoor, birthday, graduation, maternity, couple, family and event photography in Ibadan and Lagos. Book, pay a deposit and get your invoice online.', settings.studioName);
  const [params] = useSearchParams();
  const catalogue = useFetch('/packages');
  const saved = useRef(load()).current;
  const [pkgId, setPkgId] = useState(Number(params.get('package')) || saved.pkgId || null);
  const [picks, setPicks] = useState(saved.picks || {});
  const [category, setCategory] = useState(params.get('category') || saved.category || '');
  const [place, setPlace] = useState(params.get('place') || saved.place || 'Ibadan');
  const [other, setOther] = useState(saved.other || '');
  const [notes, setNotes] = useState('');
  const [phone, setPhone] = useState(undefined);
  const [day, setDay] = useState('');
  const [slot, setSlot] = useState(null);
  const [talk, setTalk] = useState(null); // the negotiation window: null, or { sessionType? }
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const packages = catalogue.data?.packages;
  const extras = catalogue.data?.addOns || [];
  const depositPercent = catalogue.data?.depositPercent ?? settings.depositPercent ?? 50;
  const parts = useMemo(() => sections(packages || []), [packages]);
  const pkg = packages?.find((p) => p.id === pkgId) || null;
  const q = pkg ? quote(pkg, extras, picks) : null;
  const shownCategory = parts.find((s) => s.category === category) || parts.find((s) => pkg && s.cards.some((c) => c.single?.id === pkg.id || c.tiers?.some((t) => t.id === pkg.id))) || parts[0];

  useEffect(() => { save({ pkgId, picks, category: shownCategory?.category || category, place, other }); }, [pkgId, picks, category, place, other, shownCategory]);
  // A saved choice for a package that no longer exists is dropped.
  useEffect(() => { if (packages && pkgId && !pkg) { setPkgId(null); setPicks({}); } }, [packages, pkgId, pkg]);

  const slots = useFetch(pkg ? `/availability?sessionTypeId=${pkg.id}` : null);
  const byDay = {};
  for (const s of slots.data || []) (byDay[dayKey(s.startsAt)] ||= []).push(s);

  const choose = (id) => { setPkgId(id); setDay(''); setSlot(null); setError(''); };
  const setQty = (id, qty) => setPicks((old) => { const next = { ...old }; if (qty > 0) next[id] = qty; else delete next[id]; return next; });

  const place2 = place === 'Other' ? other.trim() : PLACES.find(([k]) => k === place)[1];
  const addOnPicks = Object.entries(picks).filter(([, n]) => n > 0).map(([id, qty]) => ({ id: Number(id), qty }));
  const isCustomer = user && user.role !== 'admin';
  const whenText = slot ? formatDateTime(slot.startsAt) : '';
  const summaryText = pkg ? whatsappText({ pkg, lines: q.lines, total: q.total, estimate: q.estimate, when: whenText, where: place2 }) : '';
  const wa = `${contact.whatsapp}?text=${encodeURIComponent(summaryText || 'Hello, I would like to book a session with Fun Photography World.')}`;
  const termsText = q && q.lines.length > 1 ? `Includes: ${q.lines.slice(1).map((l) => `${l.label}${l.qty > 1 ? ` x${l.qty}` : ''}`).join(', ')}` : '';

  const bookNow = async () => {
    setBusy(true); setError('');
    try {
      const { data } = await api.post('/bookings', {
        slotId: slot.id, sessionTypeId: pkg.id, notes, phone: phone ?? user.phone, addOns: addOnPicks, location: place2,
      });
      save({});
      navigate(`/invoice/${data.id}?new=1`);
    } catch (err) {
      if (err.response?.status === 409) { setSlot(null); slots.reload(); }
      setError(err.userMessage || err.message);
      setBusy(false);
    }
  };

  const signInState = { from: '/booking' };

  return (
    <>
      <PageHead title="Prices and booking">
        Choose a package, add any extras, pick a date and book. A {depositPercent}% deposit secures your date and you pay the balance before your final pictures are delivered.
        Prices are a fair starting point: you can always negotiate with the photographer.
      </PageHead>
      <div className="wrap pb-16">
        <Loaded state={catalogue}>{() => (!parts.length ? <Empty>The price list is not online yet. <Link className="link" to="/enquiry">Send an enquiry</Link> or <a className="link" href={contact.whatsapp}>chat on WhatsApp</a>.</Empty> : (
          <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_23rem]">
            <div className="space-y-8">
              {packages.some((p) => p.inSeason) && (
                <section aria-labelledby="seasonal" className="panel !border-gold">
                  <h2 id="seasonal" className="!text-2xl text-gold">Seasonal shoots on now</h2>
                  <ul className="mt-3 flex flex-wrap gap-2">
                    {[...new Map(packages.filter((p) => p.inSeason).map((p) => [p.family || p.name, p])).values()].map((p) => (
                      <li key={p.id}><button type="button" className="btn-quiet btn-sm" onClick={() => { setCategory(p.category); document.getElementById('packages')?.scrollIntoView(); }}>{p.family || p.name}<span className="text-muted"> for {p.season}</span></button></li>
                    ))}
                  </ul>
                </section>
              )}

              <section id="packages" tabIndex={-1} aria-labelledby="s1" className="scroll-mt-4 focus:outline-none">
                <h2 id="s1" className="!text-3xl">1. Choose a package</h2>
                <div role="group" aria-label="Kind of shoot" className="mt-4 flex flex-wrap gap-2">
                  {parts.map((s) => (
                    <button key={s.category} type="button" aria-pressed={shownCategory.category === s.category} onClick={() => setCategory(s.category)}
                      className={`btn btn-sm ${shownCategory.category === s.category ? 'bg-gold text-black' : 'border-line bg-paper hover:border-gold'}`}>
                      {s.category}<span className="font-normal opacity-80"> from {money(s.from, 'NGN')}</span>
                    </button>
                  ))}
                </div>
                <div className="mt-5 grid gap-4 sm:grid-cols-2">
                  {shownCategory.cards.map((card) => (card.single
                    ? <SinglePackage key={card.single.id} p={card.single} chosen={pkgId} onPick={choose} />
                    : <FamilyPackage key={card.family} card={card} chosen={pkgId} onPick={choose} />))}
                </div>
              </section>

              {pkg && (
                <section aria-labelledby="s2">
                  <h2 id="s2" className="!text-3xl">2. Add extras (optional)</h2>
                  <ul className="mt-4 divide-y divide-line rounded-xl border border-line bg-paper">
                    {extras.map((e) => (
                      <li key={e.id} className="flex flex-wrap items-center gap-3 p-4">
                        <label className="flex min-w-0 flex-1 basis-60 items-start gap-3">
                          <input type="checkbox" className="mt-1 size-5 accent-gold" checked={Boolean(picks[e.id])} onChange={(ev) => setQty(e.id, ev.target.checked ? 1 : 0)} />
                          <span><strong>{e.name}</strong><span className="block text-muted">{e.description}</span></span>
                        </label>
                        <span className="font-semibold text-gold">{extraPriceLabel(e)}</span>
                        {picks[e.id] > 0 && (
                          <label className="flex items-center gap-2 text-sm">Quantity
                            <input type="number" className="input !w-20" min="1" max="50" value={picks[e.id]} onChange={(ev) => setQty(e.id, Math.max(1, Math.min(50, Number(ev.target.value) || 1)))} />
                          </label>
                        )}
                      </li>
                    ))}
                  </ul>
                  <p className="mt-2 text-sm text-muted">Prices shown as a range, &quot;from&quot; or &quot;by quote&quot; are settled with the photographer. Prints and albums are priced by size and type.</p>
                </section>
              )}

              {pkg && (
                <section aria-labelledby="s3">
                  <h2 id="s3" className="!text-3xl">3. Pick a date and time</h2>
                  <p className="mb-4 mt-1 text-muted">Times are shown in your time zone ({timeZone()}).</p>
                  <Loaded state={slots}>{() => (Object.keys(byDay).length ? (
                    <div className="panel grid gap-8 md:grid-cols-[minmax(0,24rem)_1fr]">
                      <Calendar key={pkg.id} days={byDay} selected={day} onSelect={(d) => { setDay(d); setSlot(null); }} />
                      <div aria-live="polite">
                        {byDay[day] ? (
                          <>
                            <h3 className="mb-3 !text-xl">{formatLongDate(`${day}T12:00:00`)}</h3>
                            <div className="flex flex-wrap gap-2">
                              {byDay[day].map((s) => <button key={s.id} type="button" aria-pressed={slot?.id === s.id} onClick={() => setSlot(s)} className={`btn ${slot?.id === s.id ? 'bg-gold text-black' : 'border-line hover:border-gold'}`}>{formatTime(s.startsAt)}</button>)}
                            </div>
                          </>
                        ) : <p className="text-muted">Select a date to see its open times.</p>}
                      </div>
                    </div>
                  ) : <Empty>No open dates are listed for this package right now. You can still <strong>propose a date</strong> with the button on the right, or <a className="link" href={wa} target="_blank" rel="noopener noreferrer">ask on WhatsApp</a>.</Empty>)}</Loaded>
                </section>
              )}

              {pkg && (
                <section aria-labelledby="s4" className="panel space-y-4">
                  <h2 id="s4" className="!text-3xl">4. Where and anything to know</h2>
                  <Field as="select" label="Where is the shoot?" value={place} onChange={(e) => setPlace(e.target.value)}>
                    {PLACES.map(([k, label]) => <option key={k} value={k}>{label}</option>)}
                  </Field>
                  {place === 'Other' && <Field label="Which city or place?" required maxLength={150} value={other} onChange={(e) => setOther(e.target.value)} />}
                  {place === 'Lagos' && <p className="text-muted">We travel to Lagos for shoots. A transport fee may apply and is agreed before you pay.</p>}
                  {isCustomer && <Field label="Phone number (optional)" type="tel" autoComplete="tel" maxLength={40} value={phone ?? user.phone ?? ''} onChange={(e) => setPhone(e.target.value)} />}
                  <Field as="textarea" rows="3" label="Notes for the photographer (optional)" maxLength={1500} value={notes} onChange={(e) => setNotes(e.target.value)} hint="Outfits, theme, number of people, anything we should plan for." />
                </section>
              )}

              <section aria-labelledby="own" className="panel flex flex-wrap items-center justify-between gap-4">
                <div className="min-w-0 flex-1 basis-72">
                  <h2 id="own" className="!text-2xl">Need something different?</h2>
                  <p className="text-muted">Propose your own date, price and terms for any kind of shoot. You and the photographer go back and forth until you agree, and the agreement becomes your booking and invoice.</p>
                </div>
                {user?.role === 'admin' ? null : isCustomer
                  ? <button className="btn-primary" onClick={() => setTalk({})}>Propose your own terms</button>
                  : <Link className="btn-primary" to="/login" state={signInState}>Sign in to propose terms</Link>}
              </section>

              <section aria-labelledby="policy">
                <h2 id="policy" className="!text-2xl">Booking policy</h2>
                <ul className="mt-3 grid gap-x-8 gap-y-1 sm:grid-cols-2">
                  {(settings.bookingPolicy || '').split('\n').filter(Boolean).map((l) => <li key={l} className="flex gap-2"><span aria-hidden="true" className="text-gold">✓</span>{l}</li>)}
                </ul>
              </section>
            </div>

            <aside aria-label="Your booking" className="panel space-y-4 lg:sticky lg:top-4">
              <h2 className="!text-2xl">Your booking</h2>
              {!pkg ? <p className="text-muted">Choose a package to see your total, deposit and the next steps.</p> : (
                <>
                  <div>
                    <p className="font-display text-xl font-semibold">{pkg.name}</p>
                    <p className="text-muted">{duration(q.minutes)}{place2 && `, ${place === 'Other' ? place2 : place}`}</p>
                    {slot && <p>{formatDateTime(slot.startsAt)}</p>}
                  </div>
                  <ul className="divide-y divide-line">
                    {q.lines.map((l, i) => (
                      <li key={`${l.label}-${i}`} className="flex justify-between gap-3 py-1.5">
                        <span>{l.label}{l.qty > 1 && ` x${l.qty}`}</span>
                        <span className="whitespace-nowrap">{l.estimate && l.amount === 0 ? 'quote' : `${l.estimate ? 'from ' : ''}${money(l.amount, pkg.currency)}`}</span>
                      </li>
                    ))}
                  </ul>
                  <div className="border-t border-gold pt-3">
                    <p className="flex justify-between text-xl font-bold"><span>{q.estimate ? 'Estimated total' : 'Total'}</span><span className="text-gold">{money(q.total, pkg.currency)}</span></p>
                    {q.estimate
                      ? <p className="mt-1 text-sm text-muted">This price is agreed with the photographer first. Tell us what you would like to pay and we will settle it together.</p>
                      : <p className="mt-1 text-muted">Deposit to secure your date: <strong className="text-ink">{money(depositOf(q.total, depositPercent), pkg.currency)}</strong> ({depositPercent}%)</p>}
                  </div>

                  {user?.role === 'admin' && <p>To book for a customer, use <Link className="link" to="/admin/bookings">Dashboard, Bookings</Link>.</p>}
                  <Alert>{error}</Alert>
                  {isCustomer && (
                    <div className="space-y-2">
                      {!q.estimate && (
                        <button className="btn-primary w-full" disabled={!slot || busy || (place === 'Other' && !other.trim())} onClick={bookNow}>
                          {busy ? 'Booking…' : slot ? `Book and pay ${depositPercent}% deposit` : 'Pick a date to book'}
                        </button>
                      )}
                      <button className={`${q.estimate ? 'btn-primary' : 'btn-quiet'} w-full`} onClick={() => setTalk({ sessionType: { ...pkg, price: q.total, durationMinutes: q.minutes, location: place2, terms: termsText }, startsAt: slot?.startsAt })}>
                        {q.estimate ? 'Agree the price with the photographer' : 'Negotiate the price'}
                      </button>
                    </div>
                  )}
                  {!user && (
                    <div className="space-y-2">
                      <Link className="btn-primary w-full" to="/login" state={signInState}>Sign in to book and pay</Link>
                      <Link className="btn-quiet w-full" to="/register" state={signInState}>Create a free account</Link>
                      <p className="text-sm text-muted">An account lets you pay online, negotiate, and keep your invoices.</p>
                    </div>
                  )}
                  {user?.role !== 'admin' && (
                    <div className="space-y-2 border-t border-line pt-4">
                      <a className="btn w-full border-[#25D366] text-[#25D366] hover:bg-[#25D366]/10" href={wa} target="_blank" rel="noopener noreferrer">Book on WhatsApp</a>
                      <details className="rounded-lg border border-line p-3">
                        <summary className="font-semibold">{user ? 'Send a quick request instead' : 'No account? Send a quick request'}</summary>
                        <div className="mt-3"><QuickRequest key={user?.id || 'guest'} summary={summaryText} user={user} /></div>
                      </details>
                    </div>
                  )}
                </>
              )}
            </aside>
          </div>
        ))}</Loaded>
      </div>
      {talk && <NewRequestModal {...talk} addOns={talk.sessionType ? addOnPicks : []} onClose={() => setTalk(null)} />}
    </>
  );
}
