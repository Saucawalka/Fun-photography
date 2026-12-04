import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: { port: 5173 },
  preview: {
    port: 5173,
    // Mirrors the hosted security policy, plus the local API address.
    headers: { 'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' https: data: blob:; media-src 'self' https: blob:; font-src 'self' data:; connect-src 'self' https: wss: http://localhost:4000 ws://localhost:4000; object-src 'none'; base-uri 'self'; frame-ancestors 'none'" },
  },
});
