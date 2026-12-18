import type { APIRoute } from 'astro';
import { pages } from '../data/pages';
import { site } from '../data/site';

export const GET: APIRoute = ({ site: astroSite }) => {
  const base = (astroSite?.href ?? 'http://localhost:4321').replace(/\/$/, '');
  const lines = [
    `# ${site.name}`,
    '',
    `> ${site.description}`,
    '',
    `Site: ${base}/`,
    `Last reviewed: ${site.reviewedAt}`,
    '',
    '## Pages',
    '',
    ...pages
      .filter((p) => p.indexable)
      .map((p) => `- [${p.title}](${base}${p.slug}): ${p.description}`),
    '',
    '## Notes',
    '',
    '- The calculator runs entirely in the browser; no account is required.',
    '- No advertising, analytics, or affiliate links are present.',
    `- Contact: ${site.operator.contactUrl}`,
    '',
  ];
  return new Response(lines.join('\n'), {
    headers: { 'content-type': 'text/plain; charset=utf-8' },
  });
};
