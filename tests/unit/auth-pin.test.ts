import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { SESSION_COOKIE_NAME } from '@/lib/constants';

const cookieJar = new Map<string, string>();

vi.mock('next/headers', () => ({
  cookies: vi.fn(async () => ({
    get: (name: string) => {
      const value = cookieJar.get(name);
      return value !== undefined ? { name, value } : undefined;
    },
  })),
}));

import {
  createSessionToken,
  resetRateLimiter,
  verifyPin,
  verifySessionToken,
} from '@/lib/auth';
import { POST as loginPost } from '@/app/api/auth/pin/route';
import { POST as logoutPost } from '@/app/api/auth/logout/route';
import { GET as sessionGet } from '@/app/api/auth/session/route';
import { GET as tmdbSearchGet } from '@/app/api/tmdb/search/route';
import { proxy } from '@/proxy';

describe('PIN Authentication, httpOnly Session Cookies & Proxy Guard', () => {
  const ORIGINAL_PIN = process.env.APP_PIN;
  const ORIGINAL_SECRET = process.env.SESSION_SECRET;
  const ORIGINAL_TMDB = process.env.TMDB_API_KEY;

  beforeEach(() => {
    process.env.APP_PIN = '246810';
    process.env.TMDB_API_KEY = 'super-secret-tmdb-key';
    delete process.env.SESSION_SECRET;
    cookieJar.clear();
    resetRateLimiter();
  });

  afterEach(() => {
    if (ORIGINAL_PIN === undefined) delete process.env.APP_PIN;
    else process.env.APP_PIN = ORIGINAL_PIN;

    if (ORIGINAL_SECRET === undefined) delete process.env.SESSION_SECRET;
    else process.env.SESSION_SECRET = ORIGINAL_SECRET;

    if (ORIGINAL_TMDB === undefined) delete process.env.TMDB_API_KEY;
    else process.env.TMDB_API_KEY = ORIGINAL_TMDB;
  });

  it('compares PINs via timing-safe digest regardless of candidate length', () => {
    expect(verifyPin('246810')).toBe(true);
    expect(verifyPin('2')).toBe(false);
    expect(verifyPin('2468109999999')).toBe(false);
    expect(verifyPin('')).toBe(false);
  });

  it('rejects wrong PIN with 401 and never leaks APP_PIN or TMDB_API_KEY', async () => {
    const req = new Request('http://localhost:3000/api/auth/pin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '10.0.0.1' },
      body: JSON.stringify({ pin: '0000' }),
    });

    const res = await loginPost(req);
    const bodyText = await res.text();
    expect(res.status).toBe(401);
    expect(JSON.parse(bodyText)).toEqual({ error: 'PIN inválido.' });
    expect(bodyText).not.toContain('246810');
    expect(bodyText).not.toContain('super-secret-tmdb-key');
    expect(res.headers.get('set-cookie')).toBeNull();
  });

  it('issues an httpOnly signed session cookie when valid APP_PIN is submitted', async () => {
    const req = new Request('http://localhost:3000/api/auth/pin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '10.0.0.2' },
      body: JSON.stringify({ pin: '246810' }),
    });

    const res = await loginPost(req);
    const json = (await res.json()) as { ok: boolean };
    expect(res.status).toBe(200);
    expect(json).toEqual({ ok: true });

    const setCookie = res.headers.get('set-cookie') ?? '';
    expect(setCookie).toContain(`${SESSION_COOKIE_NAME}=`);
    expect(setCookie.toLowerCase()).toContain('httponly');
    expect(setCookie.toLowerCase()).toContain('samesite=lax');
    expect(setCookie).not.toContain('246810');

    const token = res.cookies.get(SESSION_COOKIE_NAME)?.value;
    expect(token).toBeTruthy();
    expect(verifySessionToken(token)).not.toBeNull();
  });

  it('rejects tampered and expired session tokens', () => {
    const now = 1_700_000_000_000;
    const token = createSessionToken(now);
    const [payloadB64, sigB64] = token.split('.');

    // Tamper signature
    const badSig = `${sigB64.slice(0, -2)}AA`;
    expect(verifySessionToken(`${payloadB64}.${badSig}`, now)).toBeNull();

    // Tamper payload
    const fakePayload = Buffer.from(
      JSON.stringify({ v: 1, iat: now, exp: now + 999_999, nonce: 'hacked' }),
    ).toString('base64url');
    expect(verifySessionToken(`${fakePayload}.${sigB64}`, now)).toBeNull();

    // Expired token (> 30 days)
    const thirtyOneDaysLater = now + 31 * 24 * 60 * 60 * 1000;
    expect(verifySessionToken(token, thirtyOneDaysLater)).toBeNull();
  });

  it('reports session state via GET /api/auth/session and clears cookie on POST /api/auth/logout', async () => {
    let sessionRes = await sessionGet();
    expect(await sessionRes.json()).toEqual({ authenticated: false });

    const validToken = createSessionToken();
    cookieJar.set(SESSION_COOKIE_NAME, validToken);
    sessionRes = await sessionGet();
    expect(await sessionRes.json()).toEqual({ authenticated: true });

    const logoutRes = await logoutPost();
    expect(logoutRes.status).toBe(200);
    expect(await logoutRes.json()).toEqual({ ok: true });
    const clearedCookie = logoutRes.cookies.get(SESSION_COOKIE_NAME);
    expect(clearedCookie?.value).toBe('');
    expect(clearedCookie?.maxAge).toBe(0);
  });

  it('blocks unauthenticated API calls at both route handler and proxy boundary', async () => {
    // Route handler authoritative check without cookie
    const searchReq = new NextRequest('http://localhost:3000/api/tmdb/search?q=matrix');
    const searchRes = await tmdbSearchGet(searchReq);
    expect(searchRes.status).toBe(401);
    expect(await searchRes.json()).toEqual({ error: 'Não autenticado.' });

    // Proxy boundary: page request redirects to /pin, API request returns 401
    const homeReq = new NextRequest('http://localhost:3000/');
    const homeRes = proxy(homeReq);
    expect(homeRes.status).toBe(307);
    expect(new URL(homeRes.headers.get('location')!).pathname).toBe('/pin');

    const apiMoviesReq = new NextRequest('http://localhost:3000/api/movies');
    const apiMoviesRes = proxy(apiMoviesReq);
    expect(apiMoviesRes.status).toBe(401);
    expect(await apiMoviesRes.json()).toEqual({ error: 'Não autenticado.' });

    const apiDrawReq = new NextRequest('http://localhost:3000/api/draw');
    const apiDrawRes = proxy(apiDrawReq);
    expect(apiDrawRes.status).toBe(401);

    // Proxy allowlists PWA static assets even when unauthenticated
    for (const publicPath of ['/manifest.webmanifest', '/sw.js', '/icons/icon-192.png', '/apple-touch-icon.png']) {
      const publicReq = new NextRequest(`http://localhost:3000${publicPath}`);
      const publicRes = proxy(publicReq);
      expect(publicRes.status).toBe(200);
    }
  });
});
