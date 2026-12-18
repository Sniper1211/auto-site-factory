/**
 * Live smoke test for a running Admin server (default http://127.0.0.1:3000).
 * Reads ADMIN_EMAIL / ADMIN_PASSWORD from .env.local. Never prints the password.
 */
import { loadLocalEnv } from './env';

loadLocalEnv();

const base = (process.env.ADMIN_SMOKE_URL ?? 'http://127.0.0.1:3000').replace(/\/$/, '');
const email = process.env.ADMIN_EMAIL ?? '';
const password = process.env.ADMIN_PASSWORD ?? '';
if (!email || !password) {
  console.error('ADMIN_EMAIL / ADMIN_PASSWORD missing (set in .env.local)');
  process.exit(1);
}

const results: Array<{ name: string; ok: boolean; detail: string }> = [];
function check(name: string, ok: boolean, detail = '') {
  results.push({ name, ok, detail });
  console.log(`${ok ? '✅' : '❌'} ${name}${detail ? ` — ${detail}` : ''}`);
}

let cookie = '';

// 1) health is public
{
  const res = await fetch(`${base}/api/v1/health`);
  const json = (await res.json()) as Record<string, unknown>;
  check('GET /api/v1/health → 200 + database up', res.status === 200 && json.database === 'up', JSON.stringify(json));
}
// 2) unauthenticated API is rejected
{
  const res = await fetch(`${base}/api/v1/projects`);
  const json = (await res.json()) as { error?: { code?: string; request_id?: string } };
  check(
    'unauthenticated GET /api/v1/projects → 401 with error.request_id',
    res.status === 401 && json.error?.code === 'UNAUTHORIZED' && Boolean(json.error?.request_id),
    `${res.status} ${json.error?.code ?? ''}`,
  );
}
// 3) login
{
  const res = await fetch(`${base}/api/v1/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  cookie = res.headers.get('set-cookie')?.split(';')[0] ?? '';
  check('POST /api/v1/auth/login → 200 + HttpOnly session cookie', res.status === 200 && cookie.startsWith('asf_session='));
}
// 4) authenticated layout renders
{
  const res = await fetch(`${base}/`, { headers: { cookie } });
  const html = await res.text();
  check('GET / (dashboard) renders 总览', res.status === 200 && html.includes('总览'));
}
// 5) data endpoints
let projects: Array<{ id: string; status: string }> = [];
{
  const res = await fetch(`${base}/api/v1/projects`, { headers: { cookie } });
  const json = (await res.json()) as { items?: Array<{ id: string; status: string }> };
  projects = json.items ?? [];
  check('GET /api/v1/projects → 200 with at least one project', res.status === 200 && projects.length > 0, `${projects.length} items`);
}
{
  const res = await fetch(`${base}/api/v1/opportunities`, { headers: { cookie } });
  const json = (await res.json()) as { items?: unknown[] };
  check('GET /api/v1/opportunities → 200', res.status === 200 && Array.isArray(json.items), `${json.items?.length ?? 0} items`);
}
if (projects[0]) {
  const res = await fetch(`${base}/api/v1/projects/${projects[0].id}`, { headers: { cookie } });
  const json = (await res.json()) as { latest_audits?: Record<string, unknown>; gate?: { allowed?: boolean } };
  check(
    'GET /api/v1/projects/:id → 200 with latest_audits + gate',
    res.status === 200 && Boolean(json.latest_audits) && Boolean(json.gate),
    `status=${projects[0].status} gate=${json.gate?.allowed}`,
  );
  for (const page of ['projects', 'content', 'seo', 'automation']) {
    const r = await fetch(`${base}/${page}`, { headers: { cookie } });
    check(`GET /${page} → 200`, r.status === 200);
  }
}
// 6) validation error shape
{
  const res = await fetch(`${base}/api/v1/opportunities/import`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', cookie },
    body: JSON.stringify({ format: 'csv', csv: 'not-a-keyword-column\n1\n' }),
  });
  const json = (await res.json()) as { error?: { code?: string; request_id?: string } };
  check(
    'invalid CSV → 400 VALIDATION_ERROR with request_id',
    res.status === 400 && json.error?.code === 'VALIDATION_ERROR' && Boolean(json.error?.request_id),
    `${res.status} ${json.error?.code ?? ''}`,
  );
}

const failed = results.filter((r) => !r.ok).length;
if (failed > 0) {
  console.error(`\n${failed} smoke check(s) failed`);
  process.exit(1);
}
console.log('\nAdmin live smoke passed.');
