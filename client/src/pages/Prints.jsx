import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api';
import { useApp } from '../lib/context';
import { useFetch, useMeta } from '../lib/hooks';
import { contactDetails } from '../lib/contact';
import { extraPriceLabel } from '../lib/packages';
import { Alert, Field, Loaded, PageHead, useForm } from '../components/ui';

function OrderForm({ items }) {
  const { user } = useApp();
  const [sent, setSent] = useState(false);
  const form = useForm({ name: user?.name || '', email: user?.email || '', phone: user?.phone || '', item: items[0]?.name || '', details: '', website: '' }, async (v) => {
    await api.post('/enquiries', {
      name: v.name, email: v.email, phone: v.phone, website: v.website,
      subject: `Print order: ${v.item}`.slice(0, 150),
      message: `Item: ${v.item}\n\nSize, quantity, the shoot the pictures are from and where to deliver:\n${v.details}`,
    });
    setSent(true);
  });
  if (sent) return <p role="status" className="panel border-ok text-ok">Thank you. We will reply with the price, a payment link or account details, and a delivery date.</p>;
  return (
    <form onSubmit={form.onSubmit} className="panel grid gap-4 sm:grid-cols-2">
      <Field label="Your name" required maxLength={100} autoComplete="name" {...form.bind('name')} />
      <Field label="Email" type="email" required maxLength={190} autoComplete="email" {...form.bind('email')} />
      <Field label="Phone or WhatsApp" type="tel" required maxLength={40} autoComplete="tel" {...form.bind('phone')} />
      <Field as="select" label="What would you like?" {...form.bind('item')}>{items.map((i) => <option key={i.id}>{i.name}</option>)}<option>Something else</option></Field>
      <Field className="sm:col-span-2" as="textarea" rows="5" label="Size, how many, which shoot, and where to deliver" required minLength={10} maxLength={3000} hint="For example: two 12 by 16 inch framed prints from my graduation shoot, delivered to Lekki, Lagos." {...form.bind('details')} />
      <div className="absolute -left-[9999px]" aria-hidden="true"><label>Leave this empty<input tabIndex={-1} autoComplete="off" {...(({ error, ...p }) => p)(form.bind('website'))} /></label></div>
      <div className="space-y-3 sm:col-span-2"><Alert>{form.error}</Alert><button className="btn-primary" disabled={form.busy}>{form.busy ? 'Sending…' : 'Send print order'}</button></div>
    </form>
  );
}

export default function Prints() {
  const { settings } = useApp();
  const contact = contactDetails(settings);
  useMeta('Prints and photobooks', 'Order framed prints, photo prints and printed photobooks of your favourite pictures from Fun Photography World, delivered in Ibadan, Lagos and across Nigeria.', settings.studioName);
  const state = useFetch('/packages');
  return (
    <>
      <PageHead title="Prints and photobooks">Your best pictures deserve more than a phone screen. Order photo prints, framed prints and printed photobooks of any shoot.</PageHead>
      <div className="wrap max-w-4xl space-y-10 pb-16">
        <Loaded state={state}>{(d) => {
          const items = d.addOns.filter((a) => a.kind === 'print');
          return (
            <>
              <section aria-labelledby="range">
                <h2 id="range" className="!text-2xl">What we make</h2>
                <ul className="mt-4 grid gap-4 sm:grid-cols-2">
                  {items.map((i) => (
                    <li key={i.id} className="panel"><h3>{i.name}</h3><p className="mt-1 text-xl font-bold text-gold">{extraPriceLabel(i)}</p><p className="mt-1 text-muted">{i.description}</p></li>
                  ))}
                </ul>
                <p className="mt-3 text-muted">Prices depend on size, frame and album type. Send an order and we will confirm the exact price before you pay.</p>
              </section>
              <section aria-labelledby="how">
                <h2 id="how" className="!text-2xl">How it works</h2>
                <ol className="mt-4 grid gap-4 sm:grid-cols-3">
                  {['Choose your favourites from your proof gallery, or from any shoot you did with us.', 'Tell us the size, how many, and where to deliver.', 'We confirm the price, you pay, and we print and deliver.'].map((t, i) => (
                    <li key={t} className="border-t-4 border-gold pt-3"><p className="font-display text-3xl font-bold text-gold">{i + 1}</p><p>{t}</p></li>
                  ))}
                </ol>
                <p className="mt-4 text-muted">Add prints or an album to a booking too: pick them as extras on the <Link className="link" to="/booking">booking page</Link>.</p>
              </section>
              <section aria-labelledby="order">
                <h2 id="order" className="mb-4 !text-2xl">Order prints or a photobook</h2>
                <OrderForm items={items} />
                <p className="mt-4">Prefer to chat? <a className="link" href={`${contact.whatsapp}?text=${encodeURIComponent('Hello, I would like to order prints or a photobook.')}`} target="_blank" rel="noopener noreferrer">Message us on WhatsApp</a>.</p>
              </section>
            </>
          );
        }}</Loaded>
      </div>
    </>
  );
}
