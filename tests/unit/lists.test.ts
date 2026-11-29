import { randomUUID } from 'node:crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
  profiles: [
    { id: '10000000-0000-4000-8000-000000000001', name: 'Davi', monogram: 'DA' },
    { id: '10000000-0000-4000-8000-000000000002', name: 'Ana', monogram: 'AN' },
  ],
  movies: [
    {
      id: '20000000-0000-4000-8000-000000000001',
      tmdb_id: 496243,
      source: 'tmdb' as const,
      title: 'Parasita',
      original_title: '기생충',
      director: 'Bong Joon-ho',
      release_year: 2019,
      overview: 'Sinopse',
      poster_url: 'https://image.tmdb.org/t/p/w500/p.jpg',
      original_language: 'ko',
      created_at: '2026-11-28T00:00:00.000Z',
      updated_at: '2026-11-28T00:00:00.000Z',
    },
    {
      id: '20000000-0000-4000-8000-000000000002',
      tmdb_id: 9589,
      source: 'tmdb' as const,
      title: 'Beau Travail',
      original_title: 'Beau Travail',
      director: 'Claire Denis',
      release_year: 1999,
      overview: 'Sinopse 2',
      poster_url: 'https://image.tmdb.org/t/p/w500/b.jpg',
      original_language: 'fr',
      created_at: '2026-11-28T00:00:00.000Z',
      updated_at: '2026-11-28T00:00:00.000Z',
    },
  ],
  lists: [] as Array<{
    id: string;
    profile_id: string;
    title: string;
    description: string;
    is_shared: boolean;
    created_at: string;
    updated_at: string;
  }>,
  listItems: [] as Array<{ list_id: string; movie_id: string; position: number }>,
}));

vi.mock('server-only', () => ({}));

vi.mock('@/lib/db', () => ({
  getSql: () => {
    const queryFn = vi.fn(async (sqlText: string, params: unknown[] = []) => {
      const sql = sqlText.replace(/\s+/g, ' ').trim();

      if (sql.startsWith('INSERT INTO movie_lists')) {
        const now = new Date().toISOString();
        const row = {
          id: randomUUID(),
          profile_id: params[0] as string,
          title: params[1] as string,
          description: params[2] as string,
          is_shared: Boolean(params[3]),
          created_at: now,
          updated_at: now,
        };
        state.lists.push(row);
        return [{ id: row.id }];
      }

      if (sql.includes('FROM movie_lists l INNER JOIN profiles p ON p.id = l.profile_id') && sql.includes('WHERE l.id = $1')) {
        const listId = params[0] as string;
        const found = state.lists.find((l) => l.id === listId);
        if (!found) return [];
        const owner = state.profiles.find((p) => p.id === found.profile_id)!;
        const count = state.listItems.filter((i) => i.list_id === listId).length;
        return [
          {
            ...found,
            owner_name: owner.name,
            owner_monogram: owner.monogram,
            movie_count: count,
            preview_posters: [],
          },
        ];
      }

      if (sql.includes('FROM movie_lists l INNER JOIN profiles p ON p.id = l.profile_id')) {
        const viewerId = params[0] as string;
        const onlyOwned = sql.includes('WHERE l.profile_id = $1 GROUP BY');
        return state.lists
          .filter((l) => (onlyOwned ? l.profile_id === viewerId : l.profile_id === viewerId || l.is_shared))
          .map((l) => {
            const owner = state.profiles.find((p) => p.id === l.profile_id)!;
            const items = state.listItems.filter((i) => i.list_id === l.id);
            return {
              ...l,
              owner_name: owner.name,
              owner_monogram: owner.monogram,
              movie_count: items.length,
              preview_posters: [],
              contains_movie: params[1]
                ? items.some((i) => i.movie_id === params[1])
                : undefined,
            };
          });
      }

      if (sql.includes('FROM movie_list_items mli INNER JOIN movies m')) {
        const listId = params[0] as string;
        return state.listItems
          .filter((i) => i.list_id === listId)
          .sort((a, b) => a.position - b.position)
          .map((i) => {
            const m = state.movies.find((mv) => mv.id === i.movie_id)!;
            return { ...m, status: 'want_to_watch', rating: null, watched_at: null };
          });
      }

      if (sql.startsWith('SELECT profile_id FROM movie_lists WHERE id = $1')) {
        const listId = params[0] as string;
        return state.lists
          .filter((l) => l.id === listId)
          .map((l) => ({ profile_id: l.profile_id }));
      }

      if (sql.startsWith('SELECT id FROM movies WHERE id = $1')) {
        const movieId = params[0] as string;
        return state.movies.filter((m) => m.id === movieId).map((m) => ({ id: m.id }));
      }

      if (sql.startsWith('INSERT INTO movie_list_items')) {
        const listId = params[0] as string;
        const movieId = params[1] as string;
        if (!state.listItems.some((i) => i.list_id === listId && i.movie_id === movieId)) {
          const maxPos = state.listItems
            .filter((i) => i.list_id === listId)
            .reduce((max, i) => Math.max(max, i.position), 0);
          state.listItems.push({ list_id: listId, movie_id: movieId, position: maxPos + 1 });
        }
        return [];
      }

      if (sql.startsWith('SELECT movie_id FROM movie_list_items WHERE list_id = $1')) {
        const listId = params[0] as string;
        return state.listItems
          .filter((i) => i.list_id === listId)
          .sort((a, b) => a.position - b.position)
          .map((i) => ({ movie_id: i.movie_id }));
      }

      if (sql.startsWith('DELETE FROM movie_list_items')) {
        const listId = params[0] as string;
        const movieId = params[1] as string;
        state.listItems = state.listItems.filter(
          (i) => !(i.list_id === listId && i.movie_id === movieId),
        );
        return [];
      }

      return [];
    });

    const taggedSql = Object.assign(
      (strings: TemplateStringsArray, ...values: unknown[]) => {
        const joined = strings.join('?').trim();
        if (joined.startsWith('UPDATE movie_list_items SET position')) {
          const pos = values[0] as number;
          const listId = values[1] as string;
          const movieId = values[2] as string;
          const item = state.listItems.find((i) => i.list_id === listId && i.movie_id === movieId);
          if (item) item.position = pos;
        }
        return Promise.resolve([]);
      },
      {
        query: queryFn,
        transaction: vi.fn(async (ops: Promise<unknown>[]) => Promise.all(ops)),
      },
    );

    return taggedSql;
  },
}));

import {
  addMovieToList,
  createMovieList,
  ForbiddenListError,
  getMovieListDetail,
  listMovieLists,
  removeMovieFromList,
  reorderMovieList,
  updateMovieList,
} from '@/lib/lists';

describe('movie lists domain and sharing', () => {
  const daviId = '10000000-0000-4000-8000-000000000001';
  const anaId = '10000000-0000-4000-8000-000000000002';
  const movie1 = '20000000-0000-4000-8000-000000000001';
  const movie2 = '20000000-0000-4000-8000-000000000002';

  beforeEach(() => {
    state.lists = [];
    state.listItems = [];
  });

  it('creates lists, adds/reorders/removes movies, and enforces shared read-only access', async () => {
    const privateList = await createMovieList(daviId, {
      title: 'Privada',
      description: 'Só minha',
      isShared: false,
    });
    const sharedList = await createMovieList(daviId, {
      title: 'Ciclo Cannes',
      description: 'Compartilhada',
      isShared: true,
    });

    await addMovieToList(sharedList.id, daviId, movie1);
    await addMovieToList(sharedList.id, daviId, movie2);
    const reordered = await reorderMovieList(sharedList.id, daviId, [movie2, movie1]);
    expect(reordered.movies.map((m) => m.id)).toEqual([movie2, movie1]);

    // Ana sees only sharedList (read-only), not privateList
    const anaLists = await listMovieLists(anaId);
    expect(anaLists.some((l) => l.id === privateList.id)).toBe(false);
    expect(anaLists.map((l) => l.id)).toEqual([sharedList.id]);
    expect(anaLists[0]!.isOwner).toBe(false);

    const anaDetail = await getMovieListDetail(sharedList.id, anaId);
    expect(anaDetail.movies).toHaveLength(2);

    await expect(
      updateMovieList(sharedList.id, anaId, { title: 'Tentativa' }),
    ).rejects.toThrow(ForbiddenListError);

    const afterRemove = await removeMovieFromList(sharedList.id, daviId, movie2);
    expect(afterRemove.movies.map((m) => m.id)).toEqual([movie1]);
  });
});
