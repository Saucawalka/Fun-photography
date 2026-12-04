import { api } from '../lib/api';
import { Expandable, Negotiation } from '../components/Negotiation';
import { ConfirmButton, Loaded } from '../components/ui';
import { Badge, FilteredList, Title, useAdminList } from './shared';

export default function Requests() {
  const state = useAdminList('/admin/requests');
  return (
    <>
      <Title>Booking requests</Title>
      <p className="mb-4 text-muted">Price and booking negotiations with clients appear here. To start one yourself, choose “Offer a new price” on a booking. Accept them or suggest changes. Once either side accepts the other’s offer, a confirmed booking is saved with exactly those terms.</p>
      <Loaded state={state}>{(rows) => (
        <FilteredList rows={rows} statuses={['open', 'agreed', 'declined', 'withdrawn']} match={(r) => `${r.title} ${r.User.name} ${r.User.email}`} empty="No booking requests yet.">
          {(r) => (
            <li key={r.id} className="panel">
              <Expandable startOpen={r.status === 'open' && r.waitingOn === 'studio'} summary={<>
                <h2 className="inline break-words !text-lg">{r.title}: {r.User.name}</h2>{' '}
                <Badge value={r.status} />
                {r.status === 'open' && <span className={`ml-2 font-semibold ${r.waitingOn === 'studio' ? 'text-amber' : 'text-muted'}`}>{r.waitingOn === 'studio' ? 'Waiting for you' : 'Waiting for the client'}</span>}
              </>}>
                <p className="mt-2 break-words text-muted"><a className="underline" href={`mailto:${r.User.email}`}>{r.User.email}</a>{r.User.phone && `, ${r.User.phone}`}{r.Booking && `. About booking ${r.Booking.reference}`}</p>
                <Negotiation request={r} isAdmin onChange={state.reload} />
              </Expandable>
              <div className="mt-3"><ConfirmButton confirm="Confirm delete (any booking is kept)" onConfirm={async () => { await api.delete(`/admin/requests/${r.id}`); await state.reload(); }}>Delete request</ConfirmButton></div>
            </li>
          )}
        </FilteredList>
      )}</Loaded>
    </>
  );
}
