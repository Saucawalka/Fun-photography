// Writes robots.txt and sitemap.xml after a build. Set VITE_SITE_URL to your public address.
import { writeFileSync } from 'node:fs';
import { loadEnv } from 'vite';

const site = (loadEnv('production', process.cwd(), 'VITE_').VITE_SITE_URL || '').replace(/\/$/, '');
let robots = 'User-agent: *\nDisallow: /admin\nDisallow: /account\nDisallow: /chat\n';
if (site) {
  const urls = ['/', '/gallery', '/booking', '/prints', '/lagos', '/reviews', '/about', '/enquiry'].map((p) => `  <url><loc>${site}${p}</loc></url>`).join('\n');
  writeFileSync('dist/sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`);
  robots += `Sitemap: ${site}/sitemap.xml\n`;
} else console.warn('VITE_SITE_URL is not set: skipping sitemap.xml');
writeFileSync('dist/robots.txt', robots);
