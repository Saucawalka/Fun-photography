import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { useFetch } from '../lib/hooks';
import { formatDay, dayKey } from '../lib/format';
import { imageUrl } from '../lib/media';
import { PromoCard } from '../components/Promos';
import { Alert, ConfirmButton, Empty, Field, Loaded, Modal, useForm } from '../components/ui';
import { Action, Badge, Title, useAdminList } from './shared';
import { IMAGE_TYPES, uploadToCloudinary } from './uploads';

const stateOf = (p) => {
  const today = dayKey(new Date());
  if (!p.active) return 'switched off';
  if (p.endsOn && p.endsOn < today) return 'ended';
  if (p.startsOn && p.startsOn > today) return 'scheduled';
  return 'published';
};
const LABEL = { published: 'showing now' };

function PromoForm({ promo, cloudinary, onSaved, onClose }) {
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState('');
  const [percent, setPercent] = useState(null);
  useEffect(() => {
    if (!file) { setPreview(''); return undefined; }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  const form = useForm({
    title: promo?.title || '', offer: promo?.offer || '', code: promo?.code || '', message: promo?.message || '',
    startsOn: promo?.startsOn || '', endsOn: promo?.endsOn || '', active: promo?.active ?? true, imageUrl: promo?.imageUrl || '',
  }, async ({ imageUrl: address, ...v }) => {
    const body = { ...v };
    if (file) body.upload = (await uploadToCloudinary(file, 'image', setPercent)).upload;
    else if (address !== (promo?.imageUrl || '')) body.imageUrl = address;
    if (promo) await api.patch(`/admin/promos/${promo.id}`, body);
    else await api.post('/admin/promos', body);
    await onSaved();
    onClose();
  });
  const v = form.values;
  return (
    <Modal title={promo ? 'Edit promo' : 'New promo'} onClose={onClose}>
      <form onSubmit={form.onSubmit} className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          {cloudinary
            ? <Field type="file" label="Promo picture" accept={IMAGE_TYPES} hint="Up to 20 MB. A wide picture looks best." onChange={(e) => setFile(e.target.files[0] || null)} />
            : <Alert>Picture upload is off until your Cloudinary keys are added to the server (see the README, “Uploads”). You can still paste a picture address.</Alert>}
        </div>
        {!file && (
          <div className="sm:col-span-2">
            <Field label={cloudinary ? 'Or a picture address' : 'Picture address'} placeholder="https://…" {...form.bind('imageUrl')} />
            {v.imageUrl && <button type="button" className="link mt-1" onClick={() => form.setValues((x) => ({ ...x, imageUrl: '' }))}>Remove picture</button>}
          </div>
        )}
        <Field className="sm:col-span-2" label="Headline" required maxLength={150} placeholder="e.g. December birthday shoots" {...form.bind('title')} />
        <Field label="Discount or offer" maxLength={60} placeholder="e.g. 20% off" {...form.bind('offer')} />
        <Field label="Promo code (optional)" maxLength={40} placeholder="e.g. DEC20" {...form.bind('code')} />
        <Field className="sm:col-span-2" label="Words on the promo" as="textarea" rows="3" maxLength={2000} {...form.bind('message')} />
        <Field label="Show from (optional)" type="date" {...form.bind('startsOn')} />
        <Field label="Last day (optional)" type="date" min={v.startsOn || undefined} {...form.bind('endsOn')} />
        <Field type="checkbox" label="Switched on" name="active" checked={v.active} onChange={form.bind('active').onChange} />
        <div className="space-y-3 sm:col-span-2">
          <p className="font-semibold">Preview</p>
          <PromoCard preview promo={{ ...v, title: v.title || 'Your headline', imageUrl: preview || v.imageUrl }} />
          <p className="text-muted">A promo advertises an offer; it does not change package prices. Apply the discount when you agree the price or edit the booking.</p>
          {form.busy && percent !== null && <label className="block">Uploading: {percent}%<progress className="w-full" max="100" value={percent} /></label>}
          <Alert>{form.error}</Alert>
          <button className="btn-primary" disabled={form.busy}>{form.busy ? 'Saving…' : 'Save promo'}</button>
        </div>
      </form>
    </Modal>
  );
}

export default function Promos() {
  const state = useAdminList('/admin/promos');
  const media = useFetch('/admin/media/status');
  const [editing, setEditing] = useState(undefined);
  return (
    <>
      <Title action={<button className="btn-primary" onClick={() => setEditing(null)} disabled={!media.data}>New promo</button>}>Promos</Title>
      <p className="mb-4 text-muted">Promos that are showing now appear at the top of the home page for signed-in clients.</p>
      <Loaded state={state}>{(list) => (!list.length ? <Empty>No promos yet. Create one when you have an offer to advertise.</Empty> : (
        <ul className="space-y-3">
          {list.map((p) => (
            <li key={p.id} className="panel flex flex-wrap gap-4">
              {p.imageUrl && <img src={imageUrl(p.imageUrl, 480)} alt="" loading="lazy" className="aspect-[3/2] w-full rounded object-cover sm:w-48" />}
              <div className="min-w-0 flex-1 basis-56">
                <h2 className="break-words !text-lg">{p.title}{p.offer && `: ${p.offer}`}</h2>
                {p.message && <p className="whitespace-pre-line break-words">{p.message}</p>}
                <p className="text-muted">{[p.code && `Code ${p.code}`, p.startsOn && `From ${formatDay(p.startsOn)}`, p.endsOn ? `Until ${formatDay(p.endsOn)}` : 'No end date'].filter(Boolean).join('. ')}</p>
                <Badge value={LABEL[stateOf(p)] || stateOf(p)} />
                <div className="mt-3 flex flex-wrap gap-2">
                  <button className="btn-quiet btn-sm" onClick={() => setEditing(p)}>Edit</button>
                  <Action run={async () => { await api.patch(`/admin/promos/${p.id}`, { active: !p.active }); await state.reload(); }}>{p.active ? 'Switch off' : 'Switch on'}</Action>
                  <ConfirmButton onConfirm={async () => { await api.delete(`/admin/promos/${p.id}`); await state.reload(); }}>Delete</ConfirmButton>
                </div>
              </div>
            </li>
          ))}
        </ul>
      ))}</Loaded>
      {editing !== undefined && <PromoForm promo={editing} cloudinary={media.data?.cloudinary} onSaved={state.reload} onClose={() => setEditing(undefined)} />}
    </>
  );
}
