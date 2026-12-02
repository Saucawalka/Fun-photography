import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../lib/api';
import { useApp } from '../lib/context';
import { useMeta } from '../lib/hooks';
import ChatThread from '../components/ChatThread';
import { Alert, Field, PageHead, useForm } from '../components/ui';

function EnquiryForm() {
  const { user, settings } = useApp();
  const [sent, setSent] = useState(null);
  const [params] = useSearchParams();
  const form = useForm({ name: user?.name || '', email: user?.email || '', phone: user?.phone || '', subject: (params.get('subject') || '').slice(0, 150), message: '', website: '' }, async (v) => {
    const { data } = await api.post('/enquiries', v);
    setSent(data);
  });
  if (sent) {
    return (
      <div className="panel" role="status">
        <h2>Enquiry sent</h2>
        <p className="mt-2">{sent.linked ? 'You can read the reply in your account, and we will alert you when it arrives.' : `The studio will reply to ${form.values.email}.`}</p>
        <button className="btn-quiet mt-4" onClick={() => { setSent(null); form.setValues((v) => ({ ...v, subject: '', message: '' })); }}>Send another</button>
      </div>
    );
  }
  return (
    <form onSubmit={form.onSubmit} className="panel grid gap-4 sm:grid-cols-2">
      <Field label="Name" required maxLength={100} autoComplete="name" {...form.bind('name')} />
      <Field label="Email" type="email" required maxLength={190} autoComplete="email" {...form.bind('email')} />
      <Field label="Phone (optional)" type="tel" maxLength={40} autoComplete="tel" {...form.bind('phone')} />
      <Field label="Subject" required maxLength={150} {...form.bind('subject')} />
      <Field className="sm:col-span-2" as="textarea" rows="6" label="Your question or request" required minLength={10} maxLength={5000} hint="Include dates and locations if you know them." {...form.bind('message')} />
      <div className="absolute -left-[9999px]" aria-hidden="true"><label>Leave this empty<input tabIndex={-1} autoComplete="off" {...(({ error, ...p }) => p)(form.bind('website'))} /></label></div>
      <div className="space-y-3 sm:col-span-2">
        <Alert>{form.error}</Alert>
        <button className="btn-primary" disabled={form.busy}>{form.busy ? 'Sending…' : 'Send enquiry'}</button>
        <p className="text-sm text-muted">Your details are used only to answer this enquiry.{settings.email && ` You can also email ${settings.email}.`}</p>
      </div>
    </form>
  );
}

export function Enquiry() {
  const { settings, user } = useApp();
  useMeta('Send an enquiry', 'Ask a question or request a quote from the studio.', settings.studioName);
  return (
    <>
      <PageHead title="Send an enquiry">Ask about packages, dates or anything else.</PageHead>
      <div className="wrap max-w-3xl"><EnquiryForm key={user?.id || 'guest'} /></div>
    </>
  );
}

export function Chat() {
  const { settings, user, online } = useApp();
  useMeta('Live chat', 'Chat with the studio.', settings.studioName);
  return (
    <>
      <PageHead title="Live chat">Talk to the studio directly.</PageHead>
      <div className="wrap max-w-3xl">
        {!user && <div className="panel space-y-3"><p>Sign in to start a private conversation, which stays saved to your account.</p><div className="flex flex-wrap gap-3"><Link className="btn-primary" to="/login" state={{ from: '/chat' }}>Sign in to chat</Link><Link className="btn-quiet" to="/enquiry">Send an enquiry without signing in</Link></div></div>}
        {user?.role === 'admin' && <div className="panel"><Link className="link" to="/admin/chat">Open customer conversations in your dashboard</Link></div>}
        {user?.role === 'customer' && (
          <>
            <p className="mb-3 flex items-center gap-2"><span aria-hidden="true" className={`size-3 rounded-full ${online ? 'bg-ok' : 'bg-[#8a8065]'}`} />{online ? 'The studio is online.' : 'The studio is offline. Leave a message and check back for the reply.'}</p>
            <ChatThread customerId={user.id} />
          </>
        )}
      </div>
    </>
  );
}
