import type { APIRoute } from 'astro';
import { pages } from '../data/pages';
import { site } from '../data/site';

function escapeXml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export const GET: APIRoute = ({ site: astroSite }) => {
  const base = (astroSite?.href ?? 'http://localhost:4321').replace(/\/$/, '');
  const urls = pages
    .filter((p) => p.indexable)
    .map(
      (p) =>
        `  <url>\n    <loc>${escapeXml(`${base}${p.slug}`)}</loc>\n    <lastmod>${site.reviewedAt}</lastmod>\n  </url>`,
    )
    .join('\n');
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
  return new Response(xml, {
    headers: { 'content-type': 'application/xml; charset=utf-8' },
  });
};
