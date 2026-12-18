import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import type { NextRequest } from 'next/server';

export interface AdminIdentity {
  email: string;
  role: 'admin';
  via: 'session' | 'api-token' | 'supabase-jwt';
}

export const SESSION_COOKIE = 'asf_session';
const SESSION_TTL_SECONDS = 7 * 24 * 3600;

function sessionSecret(): string {
  return process.env.AUTH_SECRET || process.env.ADMIN_API_TOKEN || 'dev-only-asf-secret-change-me';
}

function b64url(input: string | Buffer): string {
  return Buffer.from(input).toString('base64url');
}

function safeEqual(a: string, b: string): boolean {
  const ha = createHash('sha256').update(a).digest();
  const hb = createHash('sha256').update(b).digest();
  return timingSafeEqual(ha, hb);
}

export function signSession(email: string, nowMs = Date.now()): string {
  const payload = b64url(
    JSON.stringify({ sub: email, role: 'admin', exp: Math.floor(nowMs / 1000) + SESSION_TTL_SECONDS }),
  );
  const sig = createHmac('sha256', sessionSecret()).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

export function verifySessionToken(token: string, nowMs = Date.now()): AdminIdentity | null {
  const [payload, sig] = token.split('.');
  if (!payload || !sig) return null;
  const expected = createHmac('sha256', sessionSecret()).update(payload).digest('base64url');
  if (!safeEqual(sig, expected)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      sub?: string;
      role?: string;
      exp?: number;
    };
    if (parsed.role !== 'admin' || !parsed.sub) return null;
    if (!parsed.exp || parsed.exp * 1000 < nowMs) return null;
    return { email: parsed.sub, role: 'admin', via: 'session' };
  } catch {
    return null;
  }
}

export function verifyCredentials(email: string, password: string): boolean {
  const expectedEmail = process.env.ADMIN_EMAIL ?? '';
  const expectedPassword = process.env.ADMIN_PASSWORD ?? '';
  if (!expectedEmail || !expectedPassword) return false;
  return safeEqual(email.trim().toLowerCase(), expectedEmail.toLowerCase()) && safeEqual(password, expectedPassword);
}

/**
 * Optional Supabase Auth support: if SUPABASE_JWT_SECRET is configured a
 * HS256 JWT with role=admin (the Supabase custom claim used by this project)
 * is accepted as a Bearer token. Without it, local signed-cookie auth is used.
 */
export function verifySupabaseJwt(token: string, nowMs = Date.now()): AdminIdentity | null {
  const secret = process.env.SUPABASE_JWT_SECRET;
  if (!secret) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [header, payload, sig] = parts;
  const expected = createHmac('sha256', secret).update(`${header}.${payload}`).digest('base64url');
  if (!safeEqual(sig, expected)) return null;
  try {
    const headerJson = JSON.parse(Buffer.from(header, 'base64url').toString('utf8')) as { alg?: string };
    if (headerJson.alg !== 'HS256') return null;
    const claims = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      role?: string;
      exp?: number;
      email?: string;
      sub?: string;
    };
    if (claims.exp && claims.exp * 1000 < nowMs) return null;
    if (claims.role !== 'admin') return null;
    return { email: claims.email ?? claims.sub ?? 'supabase-admin', role: 'admin', via: 'supabase-jwt' };
  } catch {
    return null;
  }
}

export function authenticateRequest(req: NextRequest): AdminIdentity | null {
  const auth = req.headers.get('authorization');
  if (auth?.toLowerCase().startsWith('bearer ')) {
    const token = auth.slice(7).trim();
    const apiToken = process.env.ADMIN_API_TOKEN;
    if (apiToken && safeEqual(token, apiToken)) return { email: 'api-token', role: 'admin', via: 'api-token' };
    const supabase = verifySupabaseJwt(token);
    if (supabase) return supabase;
  }
  const cookieToken = req.cookies.get(SESSION_COOKIE)?.value;
  if (cookieToken) return verifySessionToken(cookieToken);
  return null;
}

export async function getAdmin(): Promise<AdminIdentity | null> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  return token ? verifySessionToken(token) : null;
}

export async function requireAdminPage(): Promise<AdminIdentity> {
  const admin = await getAdmin();
  if (!admin) redirect('/login');
  return admin;
}

export const SESSION_MAX_AGE = SESSION_TTL_SECONDS;
