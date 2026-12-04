import { useState } from 'react';
import { api } from '../lib/api';
import { duration } from '../lib/format';
import { extraPriceLabel, priceLabel, sections } from '../lib/packages';
import { ConfirmButton, Loaded } from '../components/ui';
import { Action, Badge, EditModal, Title, useAdminList } from './shared';

const PRICING = [['fixed', 'A fixed price'], ['range', 'A range (lowest to highest)'], ['from', 'A "from" price'], ['quote', 'By quote (no price shown)']];

const num = (v) => (v === '' || v === null || v === undefined ? 0 : Number(v));
const toBody = (v, extra = {}) => ({
  ...v, price: num(v.price), priceMax: v.pricing === 'range' && v.priceMax !== '' && v.priceMax !== null ? Number(v.priceMax) : null,
  sortOrder: num(v.sortOrder), ...extra,
});

const packageFields = [
  { name: 'name', label: 'Package name', required: true, maxLength: 100, wide: true },
  { name: 'category', label: 'Section of the price list', required: true, maxLength: 60, hint: 'For example Portrait photography, Outdoor photography, Special shoots, Event photography.' },
  { name: 'family', label: 'Shoot name for tiers (optional)', maxLength: 100, hint: 'Give Basic, Classic and Premium of one shoot the same name, e.g. Birthday Photoshoot.' },
  { name: 'tier', label: 'Tier (optional)', maxLength: 40, hint: 'Basic, Classic, Premium…' },
  { name: 'pricing', label: 'How the price works', options: PRICING },
  { name: 'price', label: 'Price (whole naira), or the lowest price', type: 'number', min: 0, required: true },
  { name: 'priceMax', label: 'Highest price (only for a range)', type: 'number', min: 0 },
  { name: 'durationMinutes', label: 'Length in minutes', type: 'number', min: 15, max: 1440, required: true },
  { name: 'currency', label: 'Currency code', maxLength: 3, required: true },
  { name: 'inclusions', label: 'What is included, one per line', as: 'textarea', rows: 5, wide: true },
  { name: 'description', label: 'Extra description (optional)', as: 'textarea', rows: 2, wide: true },
  { name: 'season', label: 'Season (optional)', maxLength: 60, hint: 'e.g. Convocation season, Christmas and Detty December.' },
  { name: 'sortOrder', label: 'Order in the list', type: 'number', hint: 'Smaller numbers come first.' },
  { name: 'seasonStart', label: 'Season starts (optional)', type: 'date', hint: 'Dates repeat every year.' },
  { name: 'seasonEnd', label: 'Season ends (optional)', type: 'date' },
  { name: 'active', label: 'Open for booking', type: 'checkbox' },
];
const newPackage = { name: '', category: 'Special shoots', family: '', tier: '', pricing: 'fixed', price: '', priceMax: '', durationMinutes: 60, currency: 'NGN', inclusions: '', description: '', season: '', sortOrder: 100, seasonStart: '', seasonEnd: '', active: true };

const extraFields = [
  { name: 'name', label: 'Name', required: true, maxLength: 100, wide: true },
  { name: 'description', label: 'Description', as: 'textarea', rows: 2, wide: true },
  { name: 'kind', label: 'Kind', options: [['service', 'Extra service'], ['print', 'Print or album (also shown on the Prints page)']] },
  { name: 'pricing', label: 'How the price works', options: PRICING },
  { name: 'price', label: 'Price (whole naira), or the lowest price', type: 'number', min: 0, required: true },
  { name: 'priceMax', label: 'Highest price (only for a range)', type: 'number', min: 0 },
  { name: 'unit', label: 'Per what? (optional)', maxLength: 30, hint: 'e.g. per photo, per outfit, per print' },
  { name: 'addsMinutes', label: 'Minutes it adds to the session', type: 'number', min: 0, max: 1440 },
  { name: 'currency', label: 'Currency code', maxLength: 3, required: true },
  { name: 'sortOrder', label: 'Order in the list', type: 'number' },
  { name: 'active', label: 'Available to choose', type: 'checkbox' },
];
const newExtra = { name: '', description: '', kind: 'service', pricing: 'fixed', price: '', priceMax: '', unit: '', addsMinutes: 0, currency: 'NGN', sortOrder: 100, active: true };

export default function Packages() {
  const types = useAdminList('/admin/session-types');
  const extras = useAdminList('/admin/add-ons');
  const [type, setType] = useState(undefined);
  const [extra, setExtra] = useState(undefined);

  return (
    <>
      <Title action={<div className="flex flex-wrap gap-2"><button className="btn-primary" onClick={() => setType(null)}>Add package</button><button className="btn-quiet" onClick={() => setExtra(null)}>Add extra</button></div>}>Packages and prices</Title>
      <p className="mb-6 text-muted">This is your price list. Customers see everything marked open on the booking page. Only packages with a fixed price can be booked and paid for straight away; ranges, &quot;from&quot; prices and quotes are agreed with the customer first.</p>

      <Loaded state={types}>{(list) => (list.length ? sections(list).map((s) => (
        <section key={s.category} className="mb-8" aria-label={s.category}>
          <h2 className="mb-3 !text-xl text-gold">{s.category}</h2>
          <ul className="space-y-2">
            {s.cards.flatMap((c) => c.single ? [c.single] : c.tiers).map((t) => (
              <li key={t.id} className="panel flex flex-wrap items-center justify-between gap-3 !p-4">
                <div className="min-w-0">
                  <p className="font-semibold">{t.name} {!t.active && <Badge value="closed" />}</p>
                  <p className="text-muted">{priceLabel(t)}, {duration(t.durationMinutes)}{t.season && `, ${t.season}`}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Action run={async () => { await api.patch(`/admin/session-types/${t.id}`, { active: !t.active }); await types.reload(); }}>{t.active ? 'Close' : 'Open'}</Action>
                  <button className="btn-quiet btn-sm" onClick={() => setType(t)}>Edit</button>
                  <ConfirmButton onConfirm={async () => { await api.delete(`/admin/session-types/${t.id}`); await types.reload(); }}>Delete</ConfirmButton>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )) : <p className="panel text-muted">No packages yet. Add one so customers can book.</p>)}</Loaded>
      <p className="mb-10 text-sm text-muted">Deleting a package keeps past bookings and invoices. To stop offering it without deleting, choose Close.</p>

      <section aria-labelledby="extras">
        <h2 id="extras" className="mb-3 !text-xl text-gold">Extras, prints and albums</h2>
        <Loaded state={extras}>{(list) => (list.length ? (
          <ul className="space-y-2">
            {list.map((e) => (
              <li key={e.id} className="panel flex flex-wrap items-center justify-between gap-3 !p-4">
                <div className="min-w-0"><p className="font-semibold">{e.name} {!e.active && <Badge value="closed" />} {e.kind === 'print' && <Badge value="print" />}</p><p className="text-muted">{extraPriceLabel(e)}{e.addsMinutes > 0 && `, adds ${duration(e.addsMinutes)}`}</p></div>
                <div className="flex flex-wrap gap-2">
                  <Action run={async () => { await api.patch(`/admin/add-ons/${e.id}`, { active: !e.active }); await extras.reload(); }}>{e.active ? 'Close' : 'Open'}</Action>
                  <button className="btn-quiet btn-sm" onClick={() => setExtra(e)}>Edit</button>
                  <ConfirmButton onConfirm={async () => { await api.delete(`/admin/add-ons/${e.id}`); await extras.reload(); }}>Delete</ConfirmButton>
                </div>
              </li>
            ))}
          </ul>
        ) : <p className="panel text-muted">No extras yet.</p>)}</Loaded>
        <p className="mt-2 text-sm text-muted">Add a print or album with a fixed price (for example &quot;12 by 16 framed print&quot;) and it appears on the Prints page and as an extra on the booking page.</p>
      </section>

      {type !== undefined && (
        <EditModal title={type ? 'Edit package' : 'Add package'} fields={packageFields} onClose={() => setType(undefined)} initial={type ? { ...newPackage, ...type } : newPackage}
          onSave={async (v) => {
            const body = toBody(v, { durationMinutes: Number(v.durationMinutes), seasonStart: v.seasonStart || '', seasonEnd: v.seasonEnd || '' });
            for (const k of ['id', 'createdAt', 'updatedAt']) delete body[k];
            if (type) await api.patch(`/admin/session-types/${type.id}`, body); else await api.post('/admin/session-types', body);
            await types.reload();
          }} />
      )}
      {extra !== undefined && (
        <EditModal title={extra ? 'Edit extra' : 'Add extra'} fields={extraFields} onClose={() => setExtra(undefined)} initial={extra ? { ...newExtra, ...extra } : newExtra}
          onSave={async (v) => {
            const body = toBody(v, { addsMinutes: num(v.addsMinutes) });
            for (const k of ['id', 'createdAt', 'updatedAt']) delete body[k];
            if (extra) await api.patch(`/admin/add-ons/${extra.id}`, body); else await api.post('/admin/add-ons', body);
            await extras.reload();
          }} />
      )}
    </>
  );
}
