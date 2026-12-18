import type { APIRoute } from 'astro';
import { pages } from '../data/pages';
import { site } from '../data/site';
import { counterpartPath, htmlLangFor } from '../lib/i18n';

function escapeXml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export const GET: APIRoute = ({ site: astroSite }) => {
  const base = (astroSite?.href ?? 'http://localhost:4321').replace(/\/$/, '');
  const indexable = pages.filter((p) => p.indexable);
  const bySlug = new Map(pages.map((p) => [p.slug, p]));
  const urls = indexable
    .map((p) => {
      const counterpart = bySlug.get(counterpartPath(p.slug));
      const alternates = [p, counterpart].filter((x): x is NonNullable<typeof x> => Boolean(x && x.indexable));
      const links = alternates
        .map(
          (alt) =>
            `    <xhtml:link rel="alternate" hreflang="${htmlLangFor(alt.locale)}" href="${escapeXml(`${base}${alt.slug}`)}"/>`,
        )
        .join('\n');
      return `  <url>\n    <loc>${escapeXml(`${base}${p.slug}`)}</loc>\n    <lastmod>${site.reviewedAt}</lastmod>\n${links}\n  </url>`;
    })
    .join('\n');
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${urls}\n</urlset>\n`;
  return new Response(xml, {
    headers: { 'content-type': 'application/xml; charset=utf-8' },
  });
};
