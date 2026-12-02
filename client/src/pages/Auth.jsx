import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import { useApp } from '../lib/context';
import { useMeta } from '../lib/hooks';
import { Alert, Field, useForm } from '../components/ui';

const Shell = ({ title, children }) => <div className="wrap !max-w-md pt-12"><div className="panel"><h1 className="mb-5 !text-3xl">{title}</h1>{children}</div></div>;
const PasswordHint = 'At least 10 characters.';

export function Login({ admin = false }) {
  const { signIn, user, ready, settings } = useApp();
  const location = useLocation();
  const from = location.state?.from;
  useMeta(admin ? 'Studio owner sign in' : 'Sign in', undefined, settings.studioName);
  const form = useForm({ email: '', password: '' }, async (v) => signIn((await api.post(admin ? '/auth/admin/login' : '/auth/login', v)).data));
  if (ready && user && (!admin || user.role === 'admin')) {
    const home = user.role === 'admin' ? '/admin' : '/'; // customers land on the home page
    const allowed = from && (user.role === 'admin') === from.startsWith('/admin');
    return <Navigate to={allowed ? from : home} replace />;
  }
  return (
    <Shell title={admin ? 'Studio owner sign in' : 'Sign in'}>
      {from && !admin && <p className="mb-4 text-muted">Sign in or create an account to continue.</p>}
      <form onSubmit={form.onSubmit} className="space-y-4">
        <Field label="Email" type="email" required autoComplete="email" {...form.bind('email')} />
        <Field label="Password" type="password" required autoComplete="current-password" {...form.bind('password')} />
        <Alert>{form.error}</Alert>
        <button className="btn-primary w-full" disabled={form.busy}>{form.busy ? 'Signing in…' : 'Sign in'}</button>
      </form>
      <p className="mt-4"><Link className="link" to="/forgot-password">Forgot your password?</Link></p>
      {!admin && <p className="mt-2">New here? <Link className="link" to="/register" state={location.state}>Create an account</Link></p>}
    </Shell>
  );
}

export function Register() {
  const { signIn, user, settings } = useApp();
  const location = useLocation();
  useMeta('Create account', 'Create an account to book sessions and chat with the studio.', settings.studioName);
  const form = useForm({ name: '', email: '', password: '' }, async (v) => signIn((await api.post('/auth/register', v)).data));
  if (user) return <Navigate to={location.state?.from || '/'} replace />;
  return (
    <Shell title="Create account">
      <form onSubmit={form.onSubmit} className="space-y-4">
        <Field label="Full name" required minLength={2} maxLength={100} autoComplete="name" {...form.bind('name')} />
        <Field label="Email" type="email" required autoComplete="email" {...form.bind('email')} />
        <Field label="Password" type="password" required minLength={10} autoComplete="new-password" hint={PasswordHint} {...form.bind('password')} />
        <Alert>{form.error}</Alert>
        <button className="btn-primary w-full" disabled={form.busy}>{form.busy ? 'Creating account…' : 'Create account'}</button>
      </form>
      <p className="mt-4">Already registered? <Link className="link" to="/login" state={location.state}>Sign in</Link></p>
    </Shell>
  );
}

export function ForgotPassword() {
  const form = useForm({ email: '' }, async (v) => (await api.post('/auth/forgot', v)).data.message);
  return (
    <Shell title="Reset your password">
      <form onSubmit={form.onSubmit} className="space-y-4">
        <Field label="Email" type="email" required autoComplete="email" {...form.bind('email')} />
        <Alert>{form.error}</Alert><Alert tone="ok">{form.done}</Alert>
        <button className="btn-primary w-full" disabled={form.busy}>Send reset link</button>
      </form>
    </Shell>
  );
}

export function ResetPassword() {
  const navigate = useNavigate();
  // The token sits after "#", so it is never sent to the web host or in referrer headers.
  const [token] = useState(() => window.location.hash.slice(1));
  const form = useForm({ password: '' }, async (v) => { await api.post('/auth/reset', { token, password: v.password }); navigate('/login'); });
  return (
    <Shell title="Choose a new password">
      <form onSubmit={form.onSubmit} className="space-y-4">
        <Field label="New password" type="password" required minLength={10} autoComplete="new-password" hint={PasswordHint} {...form.bind('password')} />
        <Alert>{form.error}</Alert>
        <button className="btn-primary w-full" disabled={form.busy}>Change password</button>
      </form>
    </Shell>
  );
}
