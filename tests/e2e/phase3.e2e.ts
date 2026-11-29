import { expect, test, type Page, type Route } from '@playwright/test';
import type {
  MovieDTO,
  MovieListDetailDTO,
  MovieListSummaryDTO,
  ProfileDTO,
  WatchProvidersDTO,
} from '../../src/lib/types';

const TEST_PIN = '2468';

function setupPhase3Mocks(page: Page) {
  const now = '2026-11-28T12:00:00.000Z';
  const profiles: ProfileDTO[] = [
    {
      id: '10000000-0000-4000-8000-000000000001',
      name: 'Principal',
      slug: 'principal',
      monogram: 'PR',
      isDefault: true,
      createdAt: now,
      updatedAt: now,
    },
  ];
  let activeProfileId = profiles[0]!.id;

  const baseMovies: MovieDTO[] = [
    {
      id: '20000000-0000-4000-8000-000000000001',
      tmdbId: 496243,
      source: 'tmdb',
      title: 'Parasita',
      originalTitle: '기생충',
      director: 'Bong Joon-ho',
      releaseYear: 2019,
      overview: 'Família em Seul.',
      posterUrl: null,
      originalLanguage: 'ko',
      status: 'watched',
      rating: 'loved',
      tags: [{ id: 't1', name: 'Cannes', slug: 'cannes' }],
      watchedAt: now,
      createdAt: now,
      updatedAt: now,
      otherProfiles: [],
    },
    {
      id: '20000000-0000-4000-8000-000000000002',
      tmdbId: null,
      source: 'manual',
      title: 'Aftersun',
      originalTitle: null,
      director: 'Charlotte Wells',
      releaseYear: 2022,
      overview: 'Férias de verão.',
      posterUrl: null,
      originalLanguage: null,
      status: 'want_to_watch',
      rating: null,
      tags: [],
      watchedAt: null,
      createdAt: now,
      updatedAt: now,
      otherProfiles: [],
    },
  ];

  // Per-profile status/rating map
  const profileState = new Map<string, Map<string, { status: MovieDTO['status']; rating: MovieDTO['rating'] }>>();
  profileState.set(
    profiles[0]!.id,
    new Map([
      [baseMovies[0]!.id, { status: 'watched', rating: 'loved' }],
      [baseMovies[1]!.id, { status: 'want_to_watch', rating: null }],
    ]),
  );

  const lists: Array<{
    id: string;
    profileId: string;
    title: string;
    description: string;
    isShared: boolean;
    movieIds: string[];
  }> = [];
  let listSeq = 1;
  let profileSeq = 2;

  function buildMoviesForActiveProfile(): MovieDTO[] {
    const activeMap = profileState.get(activeProfileId) ?? new Map();
    return baseMovies.map((m) => {
      const st = activeMap.get(m.id) ?? { status: 'want_to_watch', rating: null };
      const otherProfiles = profiles
        .filter((p) => p.id !== activeProfileId)
        .map((p) => {
          const pSt = profileState.get(p.id)?.get(m.id);
          if (!pSt) return null;
          return {
            profileId: p.id,
            name: p.name,
            monogram: p.monogram,
            status: pSt.status,
            rating: pSt.rating,
          };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null);

      return {
        ...m,
        status: st.status,
        rating: st.rating,
        otherProfiles,
      };
    });
  }

  function toSummary(l: (typeof lists)[number], movieId?: string | null): MovieListSummaryDTO {
    const owner = profiles.find((p) => p.id === l.profileId)!;
    return {
      id: l.id,
      profileId: l.profileId,
      ownerName: owner.name,
      ownerMonogram: owner.monogram,
      isOwner: l.profileId === activeProfileId,
      title: l.title,
      description: l.description,
      isShared: l.isShared,
      movieCount: l.movieIds.length,
      previewPosters: [],
      containsMovie: movieId ? l.movieIds.includes(movieId) : undefined,
      createdAt: now,
      updatedAt: now,
    };
  }

  return Promise.all([
    page.route(/\/api\/profiles(\?.*)?$/, async (route: Route) => {
      const req = route.request();
      if (req.method() === 'GET') {
        await route.fulfill({ status: 200, json: { profiles, activeProfileId } });
        return;
      }
      if (req.method() === 'POST') {
        const body = req.postDataJSON() as { name?: string };
        const name = (body.name ?? '').trim();
        const created: ProfileDTO = {
          id: `10000000-0000-4000-8000-00000000000${profileSeq++}`,
          name,
          slug: name.toLowerCase(),
          monogram: name.slice(0, 2).toUpperCase(),
          isDefault: false,
          createdAt: now,
          updatedAt: now,
        };
        profiles.push(created);
        profileState.set(created.id, new Map());
        await route.fulfill({ status: 201, json: { profile: created } });
        return;
      }
      await route.fulfill({ status: 405, json: { error: 'Method not allowed' } });
    }),
    page.route(/\/api\/profiles\/active(\?.*)?$/, async (route: Route) => {
      const body = route.request().postDataJSON() as { profileId: string };
      activeProfileId = body.profileId;
      const activeProfile = profiles.find((p) => p.id === activeProfileId)!;
      await route.fulfill({ status: 200, json: { activeProfile } });
    }),
    page.route(/\/api\/tmdb\/movie\/\d+\/providers(\?.*)?$/, async (route: Route) => {
      const providers: WatchProvidersDTO = {
        tmdbId: 496243,
        region: 'BR',
        tmdbWatchUrl: 'https://www.themoviedb.org/movie/496243/watch?locale=BR',
        flatrate: [
          {
            providerId: 8,
            name: 'Netflix',
            logoUrl: null,
            watchUrl: 'https://www.netflix.com/search?q=Parasita',
            category: 'flatrate',
          },
        ],
        free: [],
        rent: [
          {
            providerId: 2,
            name: 'Apple TV Store',
            logoUrl: null,
            watchUrl: 'https://tv.apple.com/br/search?term=Parasita',
            category: 'rent',
          },
        ],
        buy: [],
      };
      await route.fulfill({ status: 200, json: { providers } });
    }),
    page.route(/\/api\/movies(\?.*)?$/, async (route: Route) => {
      await route.fulfill({
        status: 200,
        json: {
          movies: buildMoviesForActiveProfile(),
          tags: [{ id: 't1', name: 'Cannes', slug: 'cannes', count: 1 }],
        },
      });
    }),
    page.route(/\/api\/movies\/[^/?]+(\?.*)?$/, async (route: Route) => {
      const req = route.request();
      const id = new URL(req.url()).pathname.split('/').pop()!;
      if (req.method() === 'PATCH') {
        const body = req.postDataJSON() as { status?: MovieDTO['status']; rating?: MovieDTO['rating'] };
        const activeMap = profileState.get(activeProfileId) ?? new Map();
        const current = activeMap.get(id) ?? { status: 'want_to_watch', rating: null };
        const nextStatus = body.status ?? current.status;
        const nextRating =
          nextStatus === 'want_to_watch'
            ? null
            : body.rating !== undefined
              ? body.rating
              : current.rating;
        activeMap.set(id, { status: nextStatus, rating: nextRating });
        profileState.set(activeProfileId, activeMap);
        const movie = buildMoviesForActiveProfile().find((m) => m.id === id)!;
        await route.fulfill({ status: 200, json: { movie } });
        return;
      }
      await route.fulfill({ status: 200, json: { ok: true } });
    }),
    page.route(/\/api\/lists(\?.*)?$/, async (route: Route) => {
      const req = route.request();
      const url = new URL(req.url());
      if (req.method() === 'GET') {
        const movieId = url.searchParams.get('movieId');
        const onlyOwned = Boolean(movieId);
        const visible = lists.filter((l) =>
          onlyOwned ? l.profileId === activeProfileId : l.profileId === activeProfileId || l.isShared,
        );
        await route.fulfill({
          status: 200,
          json: { lists: visible.map((l) => toSummary(l, movieId)) },
        });
        return;
      }
      if (req.method() === 'POST') {
        const body = req.postDataJSON() as { title: string; description?: string; isShared?: boolean };
        const created = {
          id: `30000000-0000-4000-8000-00000000000${listSeq++}`,
          profileId: activeProfileId,
          title: body.title.trim(),
          description: (body.description ?? '').trim(),
          isShared: Boolean(body.isShared),
          movieIds: [],
        };
        lists.unshift(created);
        await route.fulfill({ status: 201, json: { list: toSummary(created) } });
      }
    }),
    page.route(/\/api\/lists\/[^/?]+(\?.*)?$/, async (route: Route) => {
      const req = route.request();
      const id = new URL(req.url()).pathname.split('/').pop()!;
      const list = lists.find((l) => l.id === id);
      if (!list) {
        await route.fulfill({ status: 404, json: { error: 'Lista não encontrada.' } });
        return;
      }
      if (req.method() === 'GET') {
        const moviesMap = new Map(buildMoviesForActiveProfile().map((m) => [m.id, m]));
        const detail: MovieListDetailDTO = {
          ...toSummary(list),
          movies: list.movieIds.map((mid) => moviesMap.get(mid)!).filter(Boolean),
        };
        await route.fulfill({ status: 200, json: { list: detail } });
      }
    }),
    page.route(/\/api\/lists\/[^/?]+\/items(\?.*)?$/, async (route: Route) => {
      const req = route.request();
      const url = new URL(req.url());
      const parts = url.pathname.split('/');
      const listId = parts[parts.length - 2]!;
      const list = lists.find((l) => l.id === listId)!;
      if (req.method() === 'POST') {
        const body = req.postDataJSON() as { movieId: string };
        if (!list.movieIds.includes(body.movieId)) {
          list.movieIds.push(body.movieId);
        }
      } else if (req.method() === 'DELETE') {
        const movieId = url.searchParams.get('movieId')!;
        list.movieIds = list.movieIds.filter((id) => id !== movieId);
      }
      const moviesMap = new Map(buildMoviesForActiveProfile().map((m) => [m.id, m]));
      await route.fulfill({
        status: 200,
        json: {
          list: {
            ...toSummary(list),
            movies: list.movieIds.map((mid) => moviesMap.get(mid)!).filter(Boolean),
          },
        },
      });
    }),
    page.route(/\/api\/lists\/[^/?]+\/reorder(\?.*)?$/, async (route: Route) => {
      const parts = new URL(route.request().url()).pathname.split('/');
      const listId = parts[parts.length - 2]!;
      const list = lists.find((l) => l.id === listId)!;
      const body = route.request().postDataJSON() as { movieIds: string[] };
      list.movieIds = [...body.movieIds];
      const moviesMap = new Map(buildMoviesForActiveProfile().map((m) => [m.id, m]));
      await route.fulfill({
        status: 200,
        json: {
          list: {
            ...toSummary(list),
            movies: list.movieIds.map((mid) => moviesMap.get(mid)!).filter(Boolean),
          },
        },
      });
    }),
  ]);
}

async function login(page: Page) {
  await page.goto('/pin');
  await page.getByLabel('PIN de acesso').fill(TEST_PIN);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).toHaveURL(/\/$/);
}

test.describe('Phase 3 — Onde Assistir, Listas & Perfis', () => {
  test.use({ serviceWorkers: 'block' });

  test('displays real BR watch providers with Universal Links in Drawer, manages lists (/listas), and isolates profile ratings', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });

    await setupPhase3Mocks(page);
    await login(page);

    // 1. Navigate to /listas and create a shared list
    await page.getByRole('link', { name: /^Listas$/i }).click();
    await expect(page).toHaveURL(/\/listas$/);
    await page.getByRole('button', { name: 'Nova lista' }).click();
    await page.getByLabel('Título da lista').fill('Mostra Coreana');
    await page.getByLabel(/Compartilhar com outros perfis/i).check();
    await page.getByRole('button', { name: 'Criar lista' }).click();
    await expect(page.getByRole('heading', { name: 'Mostra Coreana' })).toBeVisible();

    // 2. Back to Acervo, open Parasita Drawer -> verify Onde Assistir + add to list
    await page.getByRole('link', { name: /^Acervo$/i }).click();
    await page.getByRole('button', { name: /Parasita/i }).click();

    await expect(page.getByText('Onde assistir (Brasil)')).toBeVisible();
    const netflixLink = page.getByRole('link', { name: /Assistir · Netflix/i });
    await expect(netflixLink).toHaveAttribute('href', 'https://www.netflix.com/search?q=Parasita');
    await expect(page.getByRole('link', { name: 'TMDB / JustWatch' })).toHaveAttribute(
      'href',
      'https://www.themoviedb.org/movie/496243/watch?locale=BR',
    );

    // Add Parasita to Mostra Coreana from Drawer
    await page.getByLabel('Mostra Coreana').check();
    await page.getByRole('button', { name: 'Fechar' }).click();

    // 3. Switch to /listas and add Aftersun too, then reorder
    await page.getByRole('link', { name: /^Acervo$/i }).click();
    await page.getByRole('button', { name: /Aftersun/i }).click();
    await expect(page.getByText(/Cadastro manual sem vínculo TMDB/i)).toBeVisible();
    await page.getByLabel('Mostra Coreana').check();
    await page.getByRole('button', { name: 'Fechar' }).click();

    await page.getByRole('link', { name: /^Listas$/i }).click();
    await expect(page.getByRole('heading', { name: '1. Parasita' })).toBeVisible();
    await expect(page.getByRole('heading', { name: '2. Aftersun' })).toBeVisible();

    // Move Aftersun up
    await page.getByRole('button', { name: 'Subir' }).nth(1).click();
    await expect(page.getByRole('heading', { name: '1. Aftersun' })).toBeVisible();

    // 4. Create new profile "Ana" and switch to it -> confirm shared catalog + otherProfiles rating
    await page.getByRole('button', { name: /Perfil ativo: Principal/i }).click();
    await page.getByLabel('Criar novo perfil').fill('Ana');
    await page.getByRole('button', { name: 'Criar perfil' }).click();
    await page.getByRole('dialog').getByRole('button', { name: /AN Ana/i }).click();

    // Shared list from Principal is visible as read-only for Ana
    await expect(page.getByText(/Por Principal · Somente leitura/i)).toBeVisible();

    // Go to Acervo as Ana -> Parasita shows Principal: Amei in Drawer
    await page.getByRole('link', { name: /^Acervo$/i }).click();
    await page.getByRole('button', { name: /Parasita/i }).click();
    await expect(page.getByText('Principal:')).toBeVisible();
    await expect(page.getByText('Amei')).toBeVisible();

    // Check zero horizontal overflow
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(overflow).toBe(false);
    expect(consoleErrors).toEqual([]);
  });
});
