import { randomUUID } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { SESSION_COOKIE_NAME } from '@/lib/constants';
import type { MovieDTO, MovieRating, MovieSource, MovieStatus } from '@/lib/types';

const cookieJar = new Map<string, string>();

vi.mock('next/headers', () => ({
  cookies: vi.fn(async () => ({
    get: (name: string) => {
      const value = cookieJar.get(name);
      return value !== undefined ? { name, value } : undefined;
    },
  })),
}));

interface StoredMovie {
  id: string;
  tmdb_id: number | null;
  source: MovieSource;
  title: string;
  original_title: string | null;
  director: string | null;
  release_year: number | null;
  overview: string | null;
  poster_url: string | null;
  original_language: string | null;
  status: MovieStatus;
  rating: MovieRating | null;
  watched_at: string | null;
  created_at: string;
  updated_at: string;
}

interface StoredTag {
  id: string;
  name: string;
  slug: string;
}

interface StoredMovieTag {
  movie_id: string;
  tag_id: string;
}

const store = {
  movies: [] as StoredMovie[],
  tags: [] as StoredTag[],
  movieTags: [] as StoredMovieTag[],
};

function resetStore() {
  store.movies = [];
  store.tags = [];
  store.movieTags = [];
}

function createInMemorySql() {
  const query = async (sqlText: string, params: unknown[] = []): Promise<unknown[]> => {
    const normalized = sqlText.replace(/\s+/g, ' ').trim();

    if (normalized.startsWith('SELECT id FROM movies WHERE tmdb_id = $1')) {
      const tmdbId = params[0] as number;
      const found = store.movies.find((m) => m.tmdb_id === tmdbId);
      return found ? [{ id: found.id }] : [];
    }

    if (normalized.startsWith('INSERT INTO movies')) {
      const now = new Date().toISOString();
      const isTmdb = normalized.includes("'tmdb'");
      if (isTmdb) {
        const tmdbId = params[0] as number;
        if (store.movies.some((m) => m.tmdb_id === tmdbId)) {
          const err = new Error('duplicate key value violates unique constraint') as Error & {
            code: string;
          };
          err.code = '23505';
          throw err;
        }
        const id = randomUUID();
        store.movies.unshift({
          id,
          tmdb_id: tmdbId,
          source: 'tmdb',
          title: params[1] as string,
          original_title: (params[2] as string | null) ?? null,
          director: (params[3] as string | null) ?? null,
          release_year: (params[4] as number | null) ?? null,
          overview: (params[5] as string | null) ?? null,
          poster_url: (params[6] as string | null) ?? null,
          original_language: (params[7] as string | null) ?? null,
          status: params[8] as MovieStatus,
          rating: (params[9] as MovieRating | null) ?? null,
          watched_at: (params[10] as string | null) ?? null,
          created_at: now,
          updated_at: now,
        });
        return [{ id }];
      }

      const id = randomUUID();
      store.movies.unshift({
        id,
        tmdb_id: null,
        source: 'manual',
        title: params[0] as string,
        original_title: null,
        director: (params[1] as string | null) ?? null,
        release_year: (params[2] as number | null) ?? null,
        overview: (params[3] as string | null) ?? null,
        poster_url: (params[4] as string | null) ?? null,
        original_language: null,
        status: params[5] as MovieStatus,
        rating: (params[6] as MovieRating | null) ?? null,
        watched_at: (params[7] as string | null) ?? null,
        created_at: now,
        updated_at: now,
      });
      return [{ id }];
    }

    if (normalized.startsWith('SELECT * FROM movies WHERE id = $1')) {
      const id = params[0] as string;
      const found = store.movies.find((m) => m.id === id);
      return found ? [{ ...found }] : [];
    }

    if (normalized.startsWith('SELECT mt.movie_id, t.id, t.name, t.slug FROM movie_tags mt')) {
      const ids = new Set(params[0] as string[]);
      const rows: Array<{ movie_id: string; id: string; name: string; slug: string }> = [];
      for (const link of store.movieTags) {
        if (!ids.has(link.movie_id)) continue;
        const tag = store.tags.find((t) => t.id === link.tag_id);
        if (tag) {
          rows.push({
            movie_id: link.movie_id,
            id: tag.id,
            name: tag.name,
            slug: tag.slug,
          });
        }
      }
      return rows;
    }

    if (normalized.startsWith('INSERT INTO tags (name, slug)')) {
      const names = params[0] as string[];
      const slugs = params[1] as string[];
      return slugs.map((slug, idx) => {
        let existing = store.tags.find((t) => t.slug === slug);
        if (!existing) {
          existing = { id: randomUUID(), name: names[idx]!, slug };
          store.tags.push(existing);
        }
        return { id: existing.id };
      });
    }

    if (normalized.startsWith('DELETE FROM movie_tags WHERE movie_id = $1')) {
      const movieId = params[0] as string;
      store.movieTags = store.movieTags.filter((mt) => mt.movie_id !== movieId);
      return [];
    }

    if (normalized.startsWith('SELECT m.* FROM movies m')) {
      let result = [...store.movies];
      let paramIdx = 0;

      if (normalized.includes('m.status = $')) {
        const status = params[paramIdx++] as MovieStatus;
        result = result.filter((m) => m.status === status);
      }

      if (normalized.includes('t.slug = $')) {
        const slug = params[paramIdx++] as string;
        const tag = store.tags.find((t) => t.slug === slug);
        const movieIdsWithTag = new Set(
          tag ? store.movieTags.filter((mt) => mt.tag_id === tag.id).map((mt) => mt.movie_id) : [],
        );
        result = result.filter((m) => movieIdsWithTag.has(m.id));
      }

      if (normalized.includes('m.title ILIKE')) {
        const pattern = String(params[paramIdx++] ?? '')
          .replace(/^%|%$/g, '')
          .replace(/\\([%_\\])/g, '$1')
          .toLowerCase();
        result = result.filter(
          (m) =>
            m.title.toLowerCase().includes(pattern) ||
            (m.original_title ?? '').toLowerCase().includes(pattern) ||
            (m.director ?? '').toLowerCase().includes(pattern),
        );
      }

      return result.map((m) => ({ ...m }));
    }

    if (normalized.startsWith('SELECT t.id, t.name, t.slug, COUNT(mt.movie_id)::int AS count')) {
      return store.tags
        .map((t) => ({
          id: t.id,
          name: t.name,
          slug: t.slug,
          count: store.movieTags.filter((mt) => mt.tag_id === t.id).length,
        }))
        .filter((t) => t.count > 0)
        .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
    }

    if (normalized.startsWith('UPDATE movies SET')) {
      const id = params[8] as string;
      const movie = store.movies.find((m) => m.id === id);
      if (!movie) return [];
      movie.title = params[0] as string;
      movie.director = (params[1] as string | null) ?? null;
      movie.release_year = (params[2] as number | null) ?? null;
      movie.overview = (params[3] as string | null) ?? null;
      movie.poster_url = (params[4] as string | null) ?? null;
      movie.status = params[5] as MovieStatus;
      movie.rating = (params[6] as MovieRating | null) ?? null;
      movie.watched_at = (params[7] as string | null) ?? null;
      movie.updated_at = new Date().toISOString();
      return [];
    }

    if (normalized.startsWith('DELETE FROM movies WHERE id = $1')) {
      const id = params[0] as string;
      const idx = store.movies.findIndex((m) => m.id === id);
      if (idx === -1) return [];
      store.movies.splice(idx, 1);
      store.movieTags = store.movieTags.filter((mt) => mt.movie_id !== id);
      return [{ id }];
    }

    if (normalized.startsWith('SELECT m.id FROM movies m')) {
      let candidates = store.movies.filter((m) => m.status === 'want_to_watch');
      if (normalized.includes('t.slug = $1')) {
        const slug = params[0] as string;
        const tag = store.tags.find((t) => t.slug === slug);
        const idsWithTag = new Set(
          tag ? store.movieTags.filter((mt) => mt.tag_id === tag.id).map((mt) => mt.movie_id) : [],
        );
        candidates = candidates.filter((m) => idsWithTag.has(m.id));
      }
      return candidates.map((m) => ({ id: m.id }));
    }

    throw new Error(`Unhandled SQL query in test mock: ${normalized}`);
  };

  const tagFn = (strings: TemplateStringsArray, ...values: unknown[]) => {
    const joined = strings.join(' ').replace(/\s+/g, ' ').trim();
    return { joined, values };
  };

  tagFn.query = query;
  tagFn.transaction = async (
    queries: Array<{ joined: string; values: unknown[] }>,
  ): Promise<unknown[]> => {
    for (const q of queries) {
      if (q.joined.startsWith('DELETE FROM movie_tags WHERE movie_id =')) {
        const movieId = q.values[0] as string;
        store.movieTags = store.movieTags.filter((mt) => mt.movie_id !== movieId);
      } else if (q.joined.startsWith('INSERT INTO movie_tags (movie_id, tag_id)')) {
        const movieId = q.values[0] as string;
        const tagId = q.values[1] as string;
        if (!store.movieTags.some((mt) => mt.movie_id === movieId && mt.tag_id === tagId)) {
          store.movieTags.push({ movie_id: movieId, tag_id: tagId });
        }
      }
    }
    return [];
  };

  return tagFn;
}

const mockSqlInstance = createInMemorySql();

vi.mock('@/lib/db', () => ({
  getSql: vi.fn(() => mockSqlInstance),
}));

import { createSessionToken } from '@/lib/auth';
import { normalizeTagList } from '@/lib/tags';
import { GET as listMoviesGet, POST as createMoviePost } from '@/app/api/movies/route';
import { PATCH as patchMovie, DELETE as deleteMovie } from '@/app/api/movies/[id]/route';
import { GET as drawGet } from '@/app/api/draw/route';

describe('Movies CRUD, Tag Normalization, Rating Invariants & Draw Logic', () => {
  const ORIGINAL_PIN = process.env.APP_PIN;
  const ORIGINAL_TMDB = process.env.TMDB_API_KEY;
  const ORIGINAL_FETCH = global.fetch;

  beforeEach(() => {
    process.env.APP_PIN = '2468';
    process.env.TMDB_API_KEY = 'tmdb-test-key';
    resetStore();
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

  it('normalizes and deduplicates tags across spacing and diacritics', () => {
    const normalized = normalizeTagList([
      '  Cannes  ',
      'Pós-Terror',
      'pos-terror',
      '  Muito   Lento ',
    ]);

    expect(normalized).toEqual([
      { name: 'Cannes', slug: 'cannes' },
      { name: 'Pós-Terror', slug: 'pos-terror' },
      { name: 'Muito Lento', slug: 'muito-lento' },
    ]);
  });

  it('persists TMDB movies and rejects duplicate tmdbId with 409 Conflict', async () => {
    global.fetch = vi.fn(async () => {
      return new Response(
        JSON.stringify({
          id: 500,
          title: 'Cães de Aluguel',
          original_title: 'Reservoir Dogs',
          release_date: '1992-09-02',
          poster_path: '/dogs.jpg',
          overview: 'Assalto que dá errado.',
          original_language: 'en',
          credits: { crew: [{ job: 'Director', name: 'Quentin Tarantino' }] },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }) as unknown as typeof fetch;

    const req1 = new NextRequest('http://localhost:3000/api/movies', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        mode: 'tmdb',
        tmdbId: 500,
        tags: ['Cannes', 'Crime'],
      }),
    });

    const res1 = await createMoviePost(req1);
    expect(res1.status).toBe(201);
    const body1 = (await res1.json()) as { movie: MovieDTO };
    expect(body1.movie.title).toBe('Cães de Aluguel');
    expect(body1.movie.director).toBe('Quentin Tarantino');
    expect(body1.movie.status).toBe('want_to_watch');
    expect(body1.movie.rating).toBeNull();
    expect(body1.movie.tags.map((t) => t.slug)).toEqual(['cannes', 'crime']);

    const req2 = new NextRequest('http://localhost:3000/api/movies', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode: 'tmdb', tmdbId: 500 }),
    });
    const res2 = await createMoviePost(req2);
    expect(res2.status).toBe(409);
    const body2 = (await res2.json()) as { existingMovieId: string };
    expect(body2.existingMovieId).toBe(body1.movie.id);
  });

  it('supports manual registration fallback and rejects non-https posterUrl schemes', async () => {
    for (const unsafeUrl of [
      'javascript:alert(1)',
      'http://example.com/poster.jpg',
      'data:image/png;base64,AAAA',
    ]) {
      const badReq = new NextRequest('http://localhost:3000/api/movies', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'manual',
          title: 'Filme Inseguro',
          posterUrl: unsafeUrl,
        }),
      });
      const badRes = await createMoviePost(badReq);
      expect(badRes.status).toBe(400);
    }

    const okReq = new NextRequest('http://localhost:3000/api/movies', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        mode: 'manual',
        title: 'Jeanne Dielman',
        director: 'Chantal Akerman',
        releaseYear: 1975,
        overview: 'Três dias na rotina de uma dona de casa em Bruxelas.',
        posterUrl: 'https://example.com/jeanne.jpg',
        status: 'watched',
        rating: 'loved',
        tags: ['Minimalista', 'Cannes'],
      }),
    });

    const okRes = await createMoviePost(okReq);
    expect(okRes.status).toBe(201);
    const json = (await okRes.json()) as { movie: MovieDTO };
    expect(json.movie.source).toBe('manual');
    expect(json.movie.tmdbId).toBeNull();
    expect(json.movie.status).toBe('watched');
    expect(json.movie.rating).toBe('loved');
  });

  it('enforces rating invariants: rejects rating on want_to_watch and clears rating when reverting to want_to_watch', async () => {
    const createReq = new NextRequest('http://localhost:3000/api/movies', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        mode: 'manual',
        title: 'Close-Up',
        status: 'want_to_watch',
        rating: 'loved',
      }),
    });
    const invalidCreateRes = await createMoviePost(createReq);
    expect(invalidCreateRes.status).toBe(400);

    const validCreateRes = await createMoviePost(
      new NextRequest('http://localhost:3000/api/movies', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'manual',
          title: 'Close-Up',
          status: 'watched',
          rating: 'loved',
        }),
      }),
    );
    const { movie } = (await validCreateRes.json()) as { movie: MovieDTO };
    expect(movie.rating).toBe('loved');

    // Sending a rating while switching to want_to_watch is rejected
    const badPatch = await patchMovie(
      new NextRequest(`http://localhost:3000/api/movies/${movie.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'want_to_watch', rating: 'liked' }),
      }),
      { params: Promise.resolve({ id: movie.id }) },
    );
    expect(badPatch.status).toBe(400);

    // Reverting to want_to_watch automatically clears rating & watchedAt
    const revertPatch = await patchMovie(
      new NextRequest(`http://localhost:3000/api/movies/${movie.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'want_to_watch' }),
      }),
      { params: Promise.resolve({ id: movie.id }) },
    );
    expect(revertPatch.status).toBe(200);
    const reverted = (await revertPatch.json()) as { movie: MovieDTO };
    expect(reverted.movie.status).toBe('want_to_watch');
    expect(reverted.movie.rating).toBeNull();
    expect(reverted.movie.watchedAt).toBeNull();
  });

  it('lists and filters movies by status and tag, and deletes movies cleanly', async () => {
    const r1 = await createMoviePost(
      new NextRequest('http://localhost:3000/api/movies', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'manual',
          title: 'Stalker',
          status: 'want_to_watch',
          tags: ['Sensorial'],
        }),
      }),
    );
    const m1 = ((await r1.json()) as { movie: MovieDTO }).movie;

    await createMoviePost(
      new NextRequest('http://localhost:3000/api/movies', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'manual',
          title: 'Vá e Veja',
          status: 'watched',
          rating: 'loved',
          tags: ['Extremo'],
        }),
      }),
    );

    const filteredRes = await listMoviesGet(
      new NextRequest('http://localhost:3000/api/movies?status=want_to_watch&tag=sensorial'),
    );
    expect(filteredRes.status).toBe(200);
    const filteredJson = (await filteredRes.json()) as {
      movies: MovieDTO[];
      tags: Array<{ slug: string; count: number }>;
    };
    expect(filteredJson.movies.map((m) => m.title)).toEqual(['Stalker']);
    expect(filteredJson.tags).toHaveLength(2);

    const delRes = await deleteMovie(
      new NextRequest(`http://localhost:3000/api/movies/${m1.id}`, { method: 'DELETE' }),
      { params: Promise.resolve({ id: m1.id }) },
    );
    expect(delRes.status).toBe(200);
    expect(await delRes.json()).toEqual({ ok: true });

    const missingRes = await deleteMovie(
      new NextRequest(`http://localhost:3000/api/movies/${m1.id}`, { method: 'DELETE' }),
      { params: Promise.resolve({ id: m1.id }) },
    );
    expect(missingRes.status).toBe(404);
  });

  it('draws exclusively from want_to_watch, filters by tag, respects excludeId, and handles empty states', async () => {
    // 1. Empty watchlist
    const emptyRes = await drawGet(new NextRequest('http://localhost:3000/api/draw'));
    expect(emptyRes.status).toBe(200);
    expect(await emptyRes.json()).toEqual({
      movie: null,
      totalCandidates: 0,
      filterTag: null,
      reason: 'EMPTY_WATCHLIST',
    });

    // 2. Add one watched movie (must NEVER be drawn) + two want_to_watch movies
    await createMoviePost(
      new NextRequest('http://localhost:3000/api/movies', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'manual',
          title: 'Já Assistido',
          status: 'watched',
          rating: 'liked',
          tags: ['Cannes'],
        }),
      }),
    );

    const w1Res = await createMoviePost(
      new NextRequest('http://localhost:3000/api/movies', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'manual',
          title: 'Drive My Car',
          status: 'want_to_watch',
          tags: ['Cannes'],
        }),
      }),
    );
    const w1 = ((await w1Res.json()) as { movie: MovieDTO }).movie;

    const w2Res = await createMoviePost(
      new NextRequest('http://localhost:3000/api/movies', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'manual',
          title: 'Aftersun',
          status: 'want_to_watch',
          tags: ['Sensorial'],
        }),
      }),
    );
    const w2 = ((await w2Res.json()) as { movie: MovieDTO }).movie;

    // 3. Draw filtered by tag=cannes must return Drive My Car (not Já Assistido)
    const cannesDraw = await drawGet(
      new NextRequest('http://localhost:3000/api/draw?tag=cannes'),
    );
    expect(cannesDraw.status).toBe(200);
    const cannesBody = (await cannesDraw.json()) as {
      movie: MovieDTO;
      totalCandidates: number;
      filterTag: string;
    };
    expect(cannesBody.movie.id).toBe(w1.id);
    expect(cannesBody.totalCandidates).toBe(1);
    expect(cannesBody.filterTag).toBe('cannes');

    // 4. Draw with excludeId when 2 candidates exist excludes w1 -> must pick w2
    const excludeDraw = await drawGet(
      new NextRequest(`http://localhost:3000/api/draw?excludeId=${w1.id}`),
    );
    expect(excludeDraw.status).toBe(200);
    const excludeBody = (await excludeDraw.json()) as { movie: MovieDTO; totalCandidates: number };
    expect(excludeBody.movie.id).toBe(w2.id);
    expect(excludeBody.totalCandidates).toBe(2);

    // 5. Draw filtered by non-matching tag returns NO_MATCH_FOR_TAG
    const noMatchDraw = await drawGet(
      new NextRequest('http://localhost:3000/api/draw?tag=niilista'),
    );
    expect(noMatchDraw.status).toBe(200);
    expect(await noMatchDraw.json()).toEqual({
      movie: null,
      totalCandidates: 0,
      filterTag: 'niilista',
      reason: 'NO_MATCH_FOR_TAG',
    });

    // 6. Unauthenticated draw returns 401
    cookieJar.clear();
    const unauthDraw = await drawGet(new NextRequest('http://localhost:3000/api/draw'));
    expect(unauthDraw.status).toBe(401);
  });

  it('rejects out-of-range 32-bit tmdbId (> 2147483647) with 400 Bad Request', async () => {
    const fetchSpy = vi.fn();
    global.fetch = fetchSpy as unknown as typeof fetch;

    for (const invalidId of [9999999999, 2147483648, 0, -5]) {
      const req = new NextRequest('http://localhost:3000/api/movies', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: 'tmdb', tmdbId: invalidId }),
      });

      const res = await createMoviePost(req);
      expect(res.status).toBe(400);
      const body = (await res.json()) as { error: string };
      expect(body.error).toBe('tmdbId inválido.');
    }

    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
