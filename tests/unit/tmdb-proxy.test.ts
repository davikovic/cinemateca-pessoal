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

import { createSessionToken } from '@/lib/auth';
import { GET as searchGet } from '@/app/api/tmdb/search/route';
import { GET as movieDetailsGet } from '@/app/api/tmdb/movie/[id]/route';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('TMDB Server-Side Proxy (pt-BR priority, language fallback, director extraction)', () => {
  const ORIGINAL_PIN = process.env.APP_PIN;
  const ORIGINAL_TMDB = process.env.TMDB_API_KEY;
  const ORIGINAL_FETCH = global.fetch;

  beforeEach(() => {
    process.env.APP_PIN = '2468';
    process.env.TMDB_API_KEY = 'tmdb-test-v3-key';
    cookieJar.clear();
    cookieJar.set(SESSION_COOKIE_NAME, createSessionToken());
  });

  afterEach(() => {
    global.fetch = ORIGINAL_FETCH;
    if (ORIGINAL_PIN === undefined) delete process.env.APP_PIN;
    else process.env.APP_PIN = ORIGINAL_PIN;
    if (ORIGINAL_TMDB === undefined) delete process.env.TMDB_API_KEY;
    else process.env.TMDB_API_KEY = ORIGINAL_TMDB;
    vi.restoreAllMocks();
  });

  it('queries TMDB in pt-BR on /api/tmdb/search and never exposes TMDB_API_KEY', async () => {
    const fetchMock = vi.fn(async (input: string | URL | Request) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      expect(url).toContain('https://api.themoviedb.org/3/search/movie');
      expect(url).toContain('language=pt-BR');
      expect(url).toContain('api_key=tmdb-test-v3-key');

      return jsonResponse({
        results: [
          {
            id: 496243,
            title: 'Parasita',
            original_title: '기생충',
            release_date: '2019-05-30',
            poster_path: '/7IiTTgloJzvGI1TAYymCfbfl3vT.jpg',
            overview: 'Toda a família de Ki-taek está desempregada.',
            original_language: 'ko',
          },
        ],
      });
    });

    global.fetch = fetchMock as unknown as typeof fetch;

    const req = new NextRequest('http://localhost:3000/api/tmdb/search?q=Parasita');
    const res = await searchGet(req);
    const bodyText = await res.text();
    const json = JSON.parse(bodyText) as { results: Array<Record<string, unknown>> };

    expect(res.status).toBe(200);
    expect(bodyText).not.toContain('tmdb-test-v3-key');
    expect(json.results).toEqual([
      {
        tmdbId: 496243,
        title: 'Parasita',
        originalTitle: '기생충',
        releaseYear: 2019,
        posterUrl: 'https://image.tmdb.org/t/p/w500/7IiTTgloJzvGI1TAYymCfbfl3vT.jpg',
        overview: 'Toda a família de Ki-taek está desempregada.',
        originalLanguage: 'ko',
      },
    ]);
  });

  it('uses pt-BR metadata directly and extracts single or multiple Directors from credits.crew', async () => {
    const fetchMock = vi.fn(async (input: string | URL | Request) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      expect(url).toContain('/movie/129');
      expect(url).toContain('language=pt-BR');
      expect(url).toContain('append_to_response=credits');

      return jsonResponse({
        id: 129,
        title: 'A Viagem de Chihiro',
        original_title: '千と千尋の神隠し',
        release_date: '2001-07-20',
        poster_path: '/chihiro.jpg',
        overview: 'Chihiro entra em um mundo mágico.',
        original_language: 'ja',
        credits: {
          crew: [
            { job: 'Producer', name: 'Toshio Suzuki' },
            { job: 'Director', name: 'Hayao Miyazaki' },
            { job: 'Director', name: 'Co-Director Example' },
            { job: 'Director', name: 'Hayao Miyazaki' },
          ],
        },
      });
    });

    global.fetch = fetchMock as unknown as typeof fetch;

    const req = new NextRequest('http://localhost:3000/api/tmdb/movie/129');
    const res = await movieDetailsGet(req, { params: Promise.resolve({ id: '129' }) });
    const json = (await res.json()) as { movie: Record<string, unknown> };

    expect(res.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(json.movie).toEqual({
      tmdbId: 129,
      title: 'A Viagem de Chihiro',
      originalTitle: '千と千尋の神隠し',
      director: 'Hayao Miyazaki, Co-Director Example',
      releaseYear: 2001,
      posterUrl: 'https://image.tmdb.org/t/p/w500/chihiro.jpg',
      overview: 'Chihiro entra em um mundo mágico.',
      originalLanguage: 'ja',
    });
  });

  it('falls back to original_language and en-US when pt-BR overview or poster is missing', async () => {
    const fetchMock = vi.fn(async (input: string | URL | Request) => {
      const url = new URL(
        typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url,
      );
      const lang = url.searchParams.get('language');

      if (lang === 'pt-BR') {
        return jsonResponse({
          id: 777,
          title: '',
          original_title: 'Anatomie d’une chute',
          release_date: '2023-08-23',
          poster_path: null,
          overview: '',
          original_language: 'fr',
          credits: {
            crew: [{ job: 'Director', name: 'Justine Triet' }],
          },
        });
      }

      if (lang === 'fr') {
        return jsonResponse({
          id: 777,
          title: 'Anatomie d’une chute',
          poster_path: '/fr-poster.jpg',
          overview: '',
          original_language: 'fr',
        });
      }

      if (lang === 'en-US') {
        return jsonResponse({
          id: 777,
          title: 'Anatomy of a Fall',
          poster_path: '/en-poster.jpg',
          overview: 'A woman is suspected of her husband’s murder.',
          original_language: 'fr',
        });
      }

      return jsonResponse({}, 404);
    });

    global.fetch = fetchMock as unknown as typeof fetch;

    const req = new NextRequest('http://localhost:3000/api/tmdb/movie/777');
    const res = await movieDetailsGet(req, { params: Promise.resolve({ id: '777' }) });
    const json = (await res.json()) as { movie: Record<string, unknown> };

    expect(res.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(json.movie).toEqual({
      tmdbId: 777,
      title: 'Anatomie d’une chute',
      originalTitle: 'Anatomie d’une chute',
      director: 'Justine Triet',
      releaseYear: 2023,
      posterUrl: 'https://image.tmdb.org/t/p/w500/fr-poster.jpg',
      overview: 'A woman is suspected of her husband’s murder.',
      originalLanguage: 'fr',
    });
  });

  it('rejects invalid query/id and out-of-range 32-bit tmdbId with 400 and unauthenticated requests with 401', async () => {
    const badIdReq = new NextRequest('http://localhost:3000/api/tmdb/movie/abc');
    const badIdRes = await movieDetailsGet(badIdReq, { params: Promise.resolve({ id: 'abc' }) });
    expect(badIdRes.status).toBe(400);

    const overflowIdReq = new NextRequest('http://localhost:3000/api/tmdb/movie/9999999999');
    const overflowIdRes = await movieDetailsGet(overflowIdReq, {
      params: Promise.resolve({ id: '9999999999' }),
    });
    expect(overflowIdRes.status).toBe(400);

    cookieJar.clear();
    const unauthReq = new NextRequest('http://localhost:3000/api/tmdb/movie/129');
    const unauthRes = await movieDetailsGet(unauthReq, { params: Promise.resolve({ id: '129' }) });
    expect(unauthRes.status).toBe(401);
  });
});
