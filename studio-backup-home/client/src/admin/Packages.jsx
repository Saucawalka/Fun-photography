import { useState } from 'react';
import { api } from '../lib/api';
import { duration, priceLabel, money } from '../lib/format';
import { Alert, ConfirmButton, Loaded } from '../components/ui';
import { Action, Badge, EditModal, Title, useAdminList } from './shared';

const CATEGORIES = ['Portrait', 'Outdoor', 'Special shoot', 'Event'];
const PRICE_TYPES = [['fixed', 'Fixed price'], ['range', 'Range (price depends on pictures)'], ['from', 'Starting price (depends on the job)']];

const packageFields = [
  { name: 'name', label: 'Name', required: true, maxLength: 100, wide: true },
  { name: 'category', label: 'Group on the booking page', options: CATEGORIES.map((c) => [c, c]) },
  { name: 'groupName', label: 'Sub-heading (special shoots, e.g. Birthday Photoshoot)', maxLength: 60 },
  { name: 'tier', label: 'Tier (Mini, Classic, Premium)', maxLength: 40 },
  { name: 'priceType', label: 'How the price works', options: PRICE_TYPES },
  { name: 'price', label: 'Price, or lowest price', type: 'number', min: 0, required: true },
  { name: 'priceMax', label: 'Highest price (ranges only)', type: 'number', min: 0 },
  { name: 'durationMinutes', label: 'Session length in minutes (blocks this time)', type: 'number', min: 15, max: 1440, required: true },
  { name: 'currency', label: 'Currency code', maxLength: 3, required: true },
  { name: 'sortOrder', label: 'Order (lower shows first)', type: 'number' },
  { name: 'featuresText', label: 'What is included (one line each)', as: 'textarea', rows: 5 },
  { name: 'active', label: 'Open for booking', type: 'checkbox' },
];
const addOnFields = [
  { name: 'name', label: 'Name', required: true, maxLength: 100, wide: true },
  { name: 'quoted', label: 'The studio prices this case by case', type: 'checkbox' },
  { name: 'price', label: 'Price (leave 0 when quoted)', type: 'number', min: 0 },
  { name: 'unit', label: 'Per what (e.g. per photo)', maxLength: 30 },
  { name: 'priceNote', label: 'Price note shown when quoted', maxLength: 80, wide: true },
  { name: 'active', label: 'Available', type: 'checkbox' },
];

export default function Packages() {
  const types = useAdminList('/admin/session-types');
  const extras = useAdminList('/admin/add-ons');
  const [pkg, setPkg] = useState(undefined);
  const [extra, setExtra] = useState(undefined);
  const [loaded, setLoaded] = useState('');
  const toForm = (t) => ({ ...t, featuresText: (t.features || []).join('\n') });
  const savePkg = async (v) => {
    const body = {
      name: v.name, category: v.category, groupName: v.groupName || '', tier: v.tier || '', priceType: v.priceType, price: Number(v.price), priceMax: Number(v.priceMax) || 0,
      durationMinutes: Number(v.durationMinutes), currency: v.currency, sortOrder: Number(v.sortOrder) || 0, active: v.active, description: v.description || '',
      features: String(v.featuresText || '').split('\n').map((l) => l.trim()).filter(Boolean),
    };
    if (pkg) await api.patch(`/admin/session-types/${pkg.id}`, body); else await api.post('/admin/session-types', body);
    await types.reload();
  };
  const saveExtra = async (v) => {
    const body = { name: v.name, quoted: Boolean(v.quoted), price: Number(v.price) || 0, unit: v.unit || '', priceNote: v.priceNote || '', active: Boolean(v.active) };
    if (extra) await api.patch(`/admin/add-ons/${extra.id}`, body); else await api.post('/admin/add-ons', { ...body, currency: 'NGN' });
    await extras.reload();
  };

  return (
    <>
      <Title action={<div className="flex gap-2"><button className="btn-primary" onClick={() => setPkg(null)}>Add package</button></div>}>Packages and prices</Title>
      <div className="panel mb-6 flex flex-wrap items-center gap-3">
        <p className="mr-auto max-w-xl">Load the full Fun Photography World price list: every portrait, outdoor, special shoot and event package, plus the extras. Running it again updates prices and never duplicates.</p>
        <Action className="btn-quiet" run={async () => { const { data } = await api.post('/admin/price-list/load'); await types.reload(); await extras.reload(); setLoaded(`Done: ${data.created} added, ${data.updated} updated.`); }}>Load price list</Action>
        {loaded && <Alert tone="ok">{loaded}</Alert>}
      </div>
      <Loaded state={types}>{(list) => (list.length ? CATEGORIES.concat([...new Set(list.map((t) => t.category))].filter((c) => !CATEGORIES.includes(c))).map((cat) => {
        const rows = list.filter((t) => t.category === cat);
        return rows.length > 0 && (
          <section key={cat} className="mb-8" aria-label={cat}>
            <h2 className="mb-3">{cat === 'Special shoot' ? 'Special shoots' : cat}</h2>
            <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {rows.map((t) => (
                <li key={t.id} className="panel !p-4">
                  <div className="flex items-start justify-between gap-2"><h3 className="!text-lg">{t.name}</h3><Badge value={t.active ? 'open' : 'closed'} /></div>
                  <p className="font-semibold text-gold">{priceLabel(t)}</p>
                  <p className="text-muted">{duration(t.durationMinutes)}{t.features.length > 0 && `, ${t.features.length} included`}</p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button className="btn-quiet btn-sm" onClick={() => setPkg(t)}>Edit</button>
                    <ConfirmButton onConfirm={async () => { await api.delete(`/admin/session-types/${t.id}`); await types.reload(); }}>Delete</ConfirmButton>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        );
      }) : <p className="panel mb-8 text-muted">No packages yet. Use Load price list above, or add one.</p>)}</Loaded>
      <p className="mb-8 text-sm text-muted">Deleting a package keeps past bookings. Session lengths not printed on the price list were estimated: check them.</p>

      <div className="mb-3 flex items-center justify-between"><h2>Extras</h2><button className="btn-primary btn-sm" onClick={() => setExtra(null)}>Add extra</button></div>
      <Loaded state={extras}>{(list) => (
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {list.map((a) => (
            <li key={a.id} className="panel !p-4">
              <h3 className="!text-lg">{a.name}</h3>
              <p className="text-muted">{a.quoted ? `Quoted: ${a.priceNote}` : `${money(a.price, a.currency)} ${a.unit}`}</p>
              <div className="mt-3 flex gap-2"><button className="btn-quiet btn-sm" onClick={() => setExtra(a)}>Edit</button><ConfirmButton onConfirm={async () => { await api.delete(`/admin/add-ons/${a.id}`); await extras.reload(); }}>Delete</ConfirmButton></div>
            </li>
          ))}
        </ul>
      )}</Loaded>

      {pkg !== undefined && <EditModal title={pkg ? 'Edit package' : 'Add package'} fields={packageFields} onClose={() => setPkg(undefined)} onSave={savePkg}
        initial={pkg ? toForm(pkg) : { name: '', category: 'Portrait', groupName: '', tier: '', priceType: 'fixed', price: 0, priceMax: 0, durationMinutes: 60, currency: 'NGN', sortOrder: 0, featuresText: '', active: true }} />}
      {extra !== undefined && <EditModal title={extra ? 'Edit extra' : 'Add extra'} fields={addOnFields} onClose={() => setExtra(undefined)} onSave={saveExtra}
        initial={extra || { name: '', quoted: false, price: 0, unit: '', priceNote: '', active: true }} />}
    </>
  );
}
