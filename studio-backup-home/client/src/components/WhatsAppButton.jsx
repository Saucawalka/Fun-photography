import { useApp } from '../lib/context';

export default function WhatsAppButton() {
  const { settings, user, ready } = useApp();
  const number = (settings.phone || '').replace(/\D/g, '');

  // Hidden from the owner, and until a number in international format is saved.
  if (!ready || user?.role === 'admin' || number.length < 8 || number.startsWith('0')) return null;

  const message = encodeURIComponent('Hello, I would like to ask about a photography session.');

  return (
    <a
      href={`https://wa.me/${number}?text=${message}`}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="Chat with us on WhatsApp (opens in a new tab)"
      className="fixed bottom-5 right-5 z-40 flex min-h-14 items-center gap-2 rounded-full bg-[#0f6b37] px-5 font-semibold text-white shadow-lg ring-2 ring-white transition-transform hover:-translate-y-1 hover:bg-[#0b522a]"
    >
      <svg aria-hidden="true" viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round">
        <path d="M4 5h16v11H10l-5 4v-4H4z" />
      </svg>
      WhatsApp us
    </a>
  );
}
