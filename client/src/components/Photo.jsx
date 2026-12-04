import { useState } from 'react';

// A home page picture from client/public/home. Until the file is added, a plain panel is shown
// (with the missing file name while developing).
export default function Photo({ file, alt, className = '', eager = false }) {
  const [missing, setMissing] = useState(false);
  if (missing) {
    return (
      <span role="img" aria-label={alt} className={`flex flex-col items-center justify-center gap-1 bg-mist p-3 text-center ${className}`}>
        <span aria-hidden="true" className="text-[0.95rem] text-ink">{alt}</span>
        {import.meta.env.DEV && <span aria-hidden="true" className="break-all text-sm text-amber">Add public/home/{file}</span>}
      </span>
    );
  }
  return <img src={`/home/${file}`} alt={alt} loading={eager ? 'eager' : 'lazy'} decoding="async" onError={() => setMissing(true)} className={`object-cover ${className}`} />;
}
