import { useState } from 'react';
import axios from 'axios';
import { api } from '../lib/api';
import { useApp } from '../lib/context';
import { useFetch } from '../lib/hooks';
import { imageUrl } from '../lib/media';
import { Alert, ConfirmButton, Empty, Field, Loaded, Modal, useForm } from '../components/ui';
import { Action, Badge, Title, useAdminList } from './shared';

const LIMITS = { image: 20, video: 100 }; // MB. Your Cloudinary plan sets the real ceiling.

const imageSize = (file) => new Promise((resolve) => {
  const url = URL.createObjectURL(file);
  const done = (v) => { URL.revokeObjectURL(url); resolve(v); };
  const el = document.createElement(file.type.startsWith('video') ? 'video' : 'img');
  el.onload = () => done({ width: el.naturalWidth, height: el.naturalHeight });
  el.onloadedmetadata = () => done({ width: el.videoWidth, height: el.videoHeight });
  el.onerror = () => done({});
  el.src = url;
});

export async function uploadToCloudinary(file, resourceType, onProgress) {
  if (file.size > LIMITS[resourceType] * 1048576) throw new Error(`Choose a ${resourceType} smaller than ${LIMITS[resourceType]} MB.`);
  const { data } = await api.post('/admin/media/sign', { resourceType });
  const body = new FormData();
  Object.entries(data.fields).forEach(([k, v]) => body.append(k, v));
  body.append('file', file);
  try {
    // A plain axios call: our sign-in token must not be sent to Cloudinary.
    const res = await axios.post(data.uploadUrl, body, { onUploadProgress: (e) => onProgress(Math.round((e.loaded / (e.total || file.size)) * 100)) });
    return res.data;
  } catch (err) {
    throw new Error(err.response?.data?.error?.message || 'The upload to Cloudinary failed. Try again.');
  }
}

function ItemForm({ item, categories, cloudinary, onSaved, onClose }) {
  const [file, setFile] = useState(null);
  const [progress, setProgress] = useState(null);
  const form = useForm(item || {
    title: '', description: '', altText: '', category: categories[0] || '', mediaType: 'image', url: '', posterUrl: '',
    featured: false, published: true, sortOrder: 0,
  }, async (v) => {
    const body = {
      title: v.title, description: v.description, altText: v.altText, category: v.category, mediaType: v.mediaType,
      featured: v.featured, published: v.published, sortOrder: Number(v.sortOrder) || 0,
    };
    if (file) {
      const kind = file.type.startsWith('video') ? 'video' : 'image';
      body.mediaType = kind;
      const size = await imageSize(file);
      const up = await uploadToCloudinary(file, kind, setProgress);
      body.upload = { publicId: up.public_id, version: up.version, signature: up.signature, format: up.format };
      const width = up.width || size.width;
      const height = up.height || size.height;
      if (width && height) Object.assign(body, { width, height });
    } else if (!item || v.url !== item.url || v.posterUrl !== item.posterUrl) {
      Object.assign(body, { url: v.url || undefined, posterUrl: v.posterUrl });
    }
    if (item) await api.patch(`/admin/portfolio/${item.id}`, body);
    else await api.post('/admin/portfolio', body);
    await onSaved();
    onClose();
  });
  const check = (name, label) => <Field type="checkbox" label={label} name={name} checked={form.values[name]} onChange={form.bind(name).onChange} />;
  return (
    <Modal title={item ? 'Edit work' : 'Add work'} onClose={onClose}>
      <form onSubmit={form.onSubmit} className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          {cloudinary
            ? <Field type="file" label={item ? 'Replace the file (optional)' : 'Photo or video file'} accept="image/jpeg,image/png,image/webp,image/avif,image/heic,video/mp4,video/quicktime,video/webm" onChange={(e) => setFile(e.target.files[0] || null)} hint="Uploads go to Cloudinary. Photos up to 20 MB, video up to 100 MB." />
            : <Alert>File uploads are off until Cloudinary keys are added to the server. You can still use a media address below.</Alert>}
        </div>
        {!file && (
          <>
            <Field className="sm:col-span-2" label={cloudinary ? 'Or a media address' : 'Media address'} required={!item && !cloudinary} placeholder="https://…" {...form.bind('url')} />
            <Field label="Media type" as="select" {...form.bind('mediaType')}><option value="image">Photo</option><option value="video">Video</option></Field>
            {form.values.mediaType === 'video' && <Field label="Video cover image address" {...form.bind('posterUrl')} />}
          </>
        )}
        <Field label="Title" required maxLength={150} {...form.bind('title')} />
        <Field label="Category" as="select" {...form.bind('category')}>{[...new Set([...categories, form.values.category])].map((c) => <option key={c}>{c}</option>)}</Field>
        <Field className="sm:col-span-2" label="Description for screen readers (alt text)" required maxLength={300} hint="Say what is in the picture. This also helps search engines." {...form.bind('altText')} />
        <Field className="sm:col-span-2" label="Caption (optional)" as="textarea" rows="3" maxLength={2000} {...form.bind('description')} />
        <Field label="Display order" type="number" hint="Lower numbers come first." {...form.bind('sortOrder')} />
        <div>{check('featured', 'Show in the home carousel')}{check('published', 'Visible to visitors')}</div>
        <div className="space-y-3 sm:col-span-2">
          {form.busy && progress !== null && <label className="block">Uploading: {progress}%<progress className="w-full" max="100" value={progress} /></label>}
          <Alert>{form.error}</Alert>
          <button className="btn-primary" disabled={form.busy}>{form.busy ? 'Saving…' : item ? 'Save changes' : 'Add to portfolio'}</button>
        </div>
      </form>
    </Modal>
  );
}

export default function Portfolio() {
  const { settings } = useApp();
  const state = useAdminList('/admin/portfolio');
  const media = useFetch('/admin/media/status');
  const [editing, setEditing] = useState(undefined);
  return (
    <>
      <Title action={<button className="btn-primary" onClick={() => setEditing(null)}>Add work</button>}>Portfolio</Title>
      <p className="mb-4 text-muted">Edit the category list under Site content.</p>
      <Loaded state={state}>{(list) => (!list.length ? <Empty>Your portfolio is empty. Add your first photo or video.</Empty> : (
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {list.map((i) => (
            <li key={i.id} className="panel !p-3">
              <div className="aspect-[3/2] overflow-hidden rounded bg-deep">
                {i.mediaType === 'image' || i.posterUrl ? <img src={imageUrl(i.mediaType === 'video' ? i.posterUrl : i.url, 480)} alt={i.altText} loading="lazy" className="size-full object-cover" /> : <video src={i.url} preload="metadata" muted aria-label={i.altText} className="size-full object-cover" />}
              </div>
              <h2 className="mt-2 !text-lg">{i.title}</h2>
              <p className="text-muted">{i.category}, {i.mediaType === 'video' ? 'video' : 'photo'}{i.featured && ', in carousel'}</p>
              <Badge value={i.published ? 'published' : 'hidden'} />
              <div className="mt-3 flex flex-wrap gap-2">
                <button className="btn-quiet btn-sm" onClick={() => setEditing(i)}>Edit</button>
                <Action run={async () => { await api.patch(`/admin/portfolio/${i.id}`, { published: !i.published }); await state.reload(); }}>{i.published ? 'Hide' : 'Publish'}</Action>
                <ConfirmButton onConfirm={async () => { await api.delete(`/admin/portfolio/${i.id}`); await state.reload(); }}>Delete</ConfirmButton>
              </div>
            </li>
          ))}
        </ul>
      ))}</Loaded>
      {editing !== undefined && <ItemForm item={editing} categories={settings.categories} cloudinary={media.data?.cloudinary} onSaved={state.reload} onClose={() => setEditing(undefined)} />}
    </>
  );
}
