import { useState } from 'react';
import { api } from '../lib/api';
import { useApp } from '../lib/context';
import { useFetch } from '../lib/hooks';
import { Alert, Field, Loaded, useForm } from '../components/ui';
import { Title } from './shared';
import { uploadToCloudinary } from './Portfolio';

const GROUPS = [
  ['Studio and home page', [['studioName', 'Studio name'], ['photographerName', 'Photographer name'], ['tagline', 'Tagline'], ['heroHeading', 'Home page heading'], ['heroText', 'Home page introduction'], ['seoDescription', 'Search engine description', { hint: 'About 150 characters.' }], ['categories', 'Gallery categories, one per line', { list: true }]]],
  ['About page', [['aboutHeading', 'Page heading'], ['biography', 'Biography', { long: true }], ['achievements', 'Achievements, one per line', { list: true }], ['portraitUrl', 'Portrait image address']]],
  ['Contact details', [['email', 'Public email'], ['phone', 'Phone'], ['address', 'Location'], ['instagram', 'Instagram address'], ['facebook', 'Facebook address']]],
  ['Booking', [['bookingLocation', 'Default session location'], ['bookingPolicy', 'Booking terms shown to customers', { long: true }]]],
  ['Payments and invoices', [['depositPercent', 'Deposit to secure a date (%)', { type: 'number', hint: 'Customers pay this share first. The price list uses 50.' }], ['bankName', 'Bank'], ['bankAccountName', 'Account name'], ['bankAccountNumber', 'Account number', { hint: 'Shown to customers who pay by transfer and printed on invoices.' }], ['invoiceNote', 'Note printed on invoices', { long: true }]]],
];
const LISTS = ['categories', 'achievements'];

function Editor({ initial }) {
  const { loadSettings } = useApp();
  const media = useFetch('/admin/media/status');
  const [uploading, setUploading] = useState('');
  const form = useForm(Object.fromEntries(Object.entries(initial).map(([k, v]) => [k, Array.isArray(v) ? v.join('\n') : v])), async (v) => {
    const body = { ...v };
    for (const k of LISTS) body[k] = body[k].split('\n').map((s) => s.trim()).filter(Boolean);
    body.depositPercent = Number(body.depositPercent) || 50;
    await api.put('/admin/settings', body);
    await loadSettings();
    return 'Saved. Your changes are live.';
  });
  // The portrait is uploaded to Cloudinary, then verified by the server before its address is used.
  const portrait = async (file) => {
    if (!file) return;
    setUploading('Uploading…');
    try {
      const up = await uploadToCloudinary(file, 'image', (p) => setUploading(`Uploading ${p}%`));
      const { data } = await api.post('/admin/media/resolve', { publicId: up.public_id, version: up.version, signature: up.signature, format: up.format });
      form.setValues((v) => ({ ...v, portraitUrl: data.url }));
      setUploading('Uploaded. Save to publish it.');
    } catch (err) { setUploading(err.userMessage || err.message); }
  };
  return (
    <form onSubmit={form.onSubmit} className="space-y-5">
      {GROUPS.map(([title, fields]) => (
        <section key={title} className="panel grid gap-4 sm:grid-cols-2">
          <h2 className="sm:col-span-2">{title}</h2>
          {fields.map(([name, label, o = {}]) => (
            <Field key={name} label={label} hint={o.hint} type={o.type} min={o.type === 'number' ? 10 : undefined} max={o.type === 'number' ? 100 : undefined} {...form.bind(name)} as={o.long || o.list ? 'textarea' : 'input'} rows={o.long ? 6 : o.list ? 4 : undefined} className={o.long || o.list ? 'sm:col-span-2' : ''} />
          ))}
          {title === 'About page' && media.data?.cloudinary && <div className="sm:col-span-2"><Field type="file" label="Upload a new portrait" accept="image/*" onChange={(e) => portrait(e.target.files[0])} /><p role="status">{uploading}</p></div>}
        </section>
      ))}
      <div className="sticky bottom-0 space-y-2 border-t border-line bg-wall py-3"><Alert>{form.error}</Alert><Alert tone="ok">{form.done}</Alert><button className="btn-primary" disabled={form.busy}>Save site content</button></div>
    </form>
  );
}

export function SiteContent() {
  const state = useFetch('/admin/settings');
  return <><Title>Site content</Title><Loaded state={state}>{(d) => <Editor initial={d} />}</Loaded></>;
}

export function Security() {
  const { signIn } = useApp();
  const form = useForm({ currentPassword: '', newPassword: '' }, async (v) => {
    signIn((await api.post('/auth/password', v)).data);
    form.setValues({ currentPassword: '', newPassword: '' });
    return 'Password changed. Other devices have been signed out.';
  });
  return (
    <>
      <Title>Security</Title>
      <form onSubmit={form.onSubmit} className="panel max-w-md space-y-4">
        <h2>Change password</h2>
        <Field label="Current password" type="password" required autoComplete="current-password" {...form.bind('currentPassword')} />
        <Field label="New password" type="password" required minLength={10} autoComplete="new-password" {...form.bind('newPassword')} />
        <Alert>{form.error}</Alert><Alert tone="ok">{form.done}</Alert>
        <button className="btn-primary" disabled={form.busy}>Change password</button>
      </form>
    </>
  );
}
