import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../lib/api';
import { Spinner } from '../components/ui';
import { useMeta } from '../lib/hooks';

// Paystack sends the customer back here. We ask the server (which asks Paystack) what happened.
export default function PaymentComplete() {
  useMeta('Payment');
  const [params] = useSearchParams();
  const reference = params.get('reference') || params.get('trxref') || '';
  const [result, setResult] = useState(reference ? null : { status: 'unknown' });
  const [error, setError] = useState('');
  const [tries, setTries] = useState(0);

  useEffect(() => {
    if (!reference) return undefined;
    let live = true;
    api.post('/payments/verify', { reference })
      .then((r) => { if (live) setResult(r.data); })
      .catch((err) => { if (live) setError(err.userMessage); });
    return () => { live = false; };
  }, [reference, tries]);

  const back = result?.bookingId ? `/invoice/${result.bookingId}` : '/account';
  return (
    <div className="wrap max-w-xl py-14" aria-live="polite">
      {!result && !error && <Spinner label="Checking your payment" />}
      {error && <div className="panel space-y-3"><h1 className="!text-3xl">We could not check the payment</h1><p>{error}</p><button className="btn-primary" onClick={() => { setError(''); setTries(tries + 1); }}>Check again</button> <Link className="btn-quiet" to="/account">My account</Link></div>}
      {result?.status === 'paid' && <div className="panel space-y-3"><h1 className="!text-3xl text-ok">Payment received</h1><p>Thank you. Your payment is recorded and your invoice is updated.</p><Link className="btn-primary" to={back}>View my invoice</Link></div>}
      {result?.status === 'pending' && <div className="panel space-y-3"><h1 className="!text-3xl">Still processing</h1><p>The payment has not been confirmed yet. Wait a moment and check again.</p><button className="btn-primary" onClick={() => { setResult(null); setTries(tries + 1); }}>Check again</button></div>}
      {(result?.status === 'failed' || result?.status === 'rejected') && <div className="panel space-y-3"><h1 className="!text-3xl text-danger">Payment not completed</h1><p>No money was taken, or the payment could not be confirmed. You can try again from your invoice.</p><Link className="btn-primary" to={back}>Back to my invoice</Link></div>}
      {result?.status === 'unknown' && <div className="panel space-y-3"><h1 className="!text-3xl">No payment to check</h1><Link className="btn-primary" to="/account">My account</Link></div>}
    </div>
  );
}
