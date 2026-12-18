import type { APIRoute } from 'astro';
import { site } from '../data/site';

export const GET: APIRoute = ({ site: astroSite }) => {
  const base = (astroSite?.href ?? 'http://localhost:4321').replace(/\/$/, '');
  const p = site.robotsPolicy;
  const lines = [
    'User-agent: *',
    'Allow: /',
    '',
    '# Search engine crawlers',
    'User-agent: Googlebot',
    p.allow_googlebot ? 'Allow: /' : 'Disallow: /',
    '',
    'User-agent: Bingbot',
    p.allow_bingbot ? 'Allow: /' : 'Disallow: /',
    '',
    '# OpenAI search crawler — controlled by site policy',
    'User-agent: OAI-SearchBot',
    p.allow_oai_searchbot ? 'Allow: /' : 'Disallow: /',
    '',
    '# OpenAI training crawler — separate policy setting',
    'User-agent: GPTBot',
    p.allow_gptbot ? 'Allow: /' : 'Disallow: /',
    '',
    `Sitemap: ${base}/sitemap.xml`,
    '',
  ];
  return new Response(lines.join('\n'), {
    headers: { 'content-type': 'text/plain; charset=utf-8' },
  });
};
