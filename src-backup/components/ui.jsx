import { useEffect, useId, useRef, useState } from 'react';

export const Spinner = ({ label = 'Loading' }) => <p role="status" className="py-8 text-muted">{label}…</p>;
export const Alert = ({ children, tone = 'error' }) => (children
  ? <div role={tone === 'error' ? 'alert' : 'status'} className={`rounded-lg border-l-4 bg-paper px-4 py-3 ${tone === 'error' ? 'border-danger text-danger' : 'border-ok text-ok'}`}>{children}</div>
  : null);
export const Empty = ({ children }) => <div className="rounded-xl border border-dashed border-[#8793a8] px-6 py-10 text-center text-muted">{children}</div>;

export function Loaded({ state, children }) {
  if (state.loading) return <Spinner />;
  if (state.error && !state.data) {
    return <div className="space-y-3"><Alert>{state.error}</Alert><button className="btn-quiet" onClick={state.reload}>Try again</button></div>;
  }
  return children(state.data);
}

export const PageHead = ({ title, children }) => (
  <header className="wrap pb-6 pt-10 sm:pt-14">
    <h1>{title}</h1>
    {children && <p className="mt-3 max-w-2xl text-lg text-muted">{children}</p>}
  </header>
);

export function Field({ label, error, hint, as = 'input', children, className = '', ...props }) {
  const id = useId();
  const Tag = as;
  if (props.type === 'checkbox') {
    return (
      <label className={`flex min-h-11 items-center gap-2 ${className}`}>
        <input type="checkbox" className="size-5 accent-cyan" {...props} /> {label}
      </label>
    );
  }
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1 block font-semibold">{label}</label>
      <Tag id={id} className="input" aria-invalid={error ? 'true' : undefined} aria-describedby={error || hint ? `${id}-note` : undefined} {...props}>{children}</Tag>
      {(error || hint) && <p id={`${id}-note`} className={`mt-1 text-[0.95rem] ${error ? 'text-danger' : 'text-muted'}`}>{error || hint}</p>}
    </div>
  );
}

// A small form helper: collects values, submits once, and shows server-side field errors.
export function useForm(initial, submit) {
  const [values, setValues] = useState(initial);
  const [state, setState] = useState({ busy: false, error: '', fields: {}, done: '' });
  const bind = (name) => ({
    name,
    value: values[name] ?? '',
    error: state.fields[name],
    onChange: (e) => setValues((v) => ({ ...v, [name]: e.target.type === 'checkbox' ? e.target.checked : e.target.value })),
  });
  const onSubmit = async (e) => {
    e.preventDefault();
    if (state.busy) return;
    setState({ busy: true, error: '', fields: {}, done: '' });
    try {
      const done = await submit(values);
      setState({ busy: false, error: '', fields: {}, done: typeof done === 'string' ? done : '' });
    } catch (err) {
      setState({ busy: false, error: err.userMessage || err.message, fields: err.fields || {}, done: '' });
    }
  };
  return { values, setValues, bind, onSubmit, ...state };
}

export const Stars = ({ value, className = '' }) => (
  <span role="img" aria-label={`${Number(value).toFixed(1).replace('.0', '')} out of 5 stars`} className={`relative inline-block whitespace-nowrap tracking-wider ${className}`}>
    <span aria-hidden="true" className="text-[#b4bccb]">★★★★★</span>
    <span aria-hidden="true" className="absolute inset-y-0 left-0 overflow-hidden text-amber" style={{ width: `${(value / 5) * 100}%` }}>★★★★★</span>
  </span>
);

export const StarInput = ({ value, onChange }) => (
  <fieldset>
    <legend className="mb-1 font-semibold">Your rating</legend>
    <div className="flex gap-1">
      {[1, 2, 3, 4, 5].map((n) => (
        <label key={n} className="cursor-pointer rounded text-3xl leading-none has-focus-visible:outline-3 has-focus-visible:outline-cyan">
          <input type="radio" name="rating" className="sr-only" required checked={value === n} onChange={() => onChange(n)} />
          <span aria-hidden="true" className={n <= value ? 'text-amber' : 'text-[#b4bccb]'}>★</span>
          <span className="sr-only">{n} star{n > 1 ? 's' : ''}</span>
        </label>
      ))}
    </div>
  </fieldset>
);

// Native <dialog>: focus is trapped, Escape closes it and focus returns to the opener.
export function Modal({ title, onClose, children, wide = false }) {
  const ref = useRef(null);
  const id = useId();
  useEffect(() => {
    const dialog = ref.current;
    const opener = document.activeElement;
    if (!dialog.open) dialog.showModal();
    return () => { dialog.close(); opener?.focus?.(); };
  }, []);
  return (
    <dialog ref={ref} aria-labelledby={id} onCancel={(e) => { e.preventDefault(); onClose(); }}
      onClick={(e) => { if (e.target === ref.current) onClose(); }}
      className={`w-[calc(100%-1.5rem)] rounded-xl bg-paper p-0 ${wide ? 'max-w-5xl' : 'max-w-xl'}`}>
      <div className="p-5 sm:p-6">
        <div className="mb-4 flex items-start justify-between gap-4">
          <h2 id={id} className="!text-2xl">{title}</h2>
          <button type="button" className="btn-quiet btn-sm" onClick={onClose}>Close</button>
        </div>
        {children}
      </div>
    </dialog>
  );
}

// Two-step button for destructive actions.
export function ConfirmButton({ onConfirm, children, confirm = 'Confirm delete', className = 'btn-danger btn-sm', onError }) {
  const [armed, setArmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!armed) return undefined;
    const t = setTimeout(() => setArmed(false), 5000);
    return () => clearTimeout(t);
  }, [armed]);
  const click = async () => {
    if (!armed) { setArmed(true); return; }
    setBusy(true);
    setError('');
    try { await onConfirm(); } catch (err) { setError(err.userMessage || err.message); onError?.(err); }
    setBusy(false);
    setArmed(false);
  };
  return (
    <>
      <button type="button" className={className} onClick={click} disabled={busy}><span aria-live="polite">{armed ? confirm : children}</span></button>
      {error && <span role="alert" className="text-danger">{error}</span>}
    </>
  );
}
