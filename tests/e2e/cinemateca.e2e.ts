import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { expect, test, type Page, type Route } from '@playwright/test';
import type { MovieDTO, MovieRating, MovieStatus, TagCountDTO } from '../../src/lib/types';

const TEST_PIN = '2468';
const SAMPLE_PNG = fs.readFileSync(path.resolve(__dirname, '../../public/icons/icon-192.png'));

function slugify(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function createInitialMovies(): MovieDTO[] {
  const now = '2026-11-26T12:00:00.000Z';
  return [
    {
      id: '11111111-1111-4111-8111-111111111111',
      tmdbId: 496243,
      source: 'tmdb',
      title: 'Parasita',
      originalTitle: '기생충',
      director: 'Bong Joon-ho',
      releaseYear: 2019,
      overview: 'Toda a família de Ki-taek está desempregada e vive em um porão apertado.',
      posterUrl: 'https://image.tmdb.org/t/p/w500/parasite.jpg',
      originalLanguage: 'ko',
      status: 'watched',
      rating: 'loved',
      tags: [{ id: 'tag-cannes', name: 'Cannes', slug: 'cannes' }],
      watchedAt: now,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: '22222222-2222-4222-8222-222222222222',
      tmdbId: 758866,
      source: 'tmdb',
      title: 'Drive My Car',
      originalTitle: 'ドライブ・マイ・カー',
      director: 'Ryusuke Hamaguchi',
      releaseYear: 2021,
      overview: 'Um diretor de teatro aceita encenar Tio Vânia em Hiroshima.',
      posterUrl: 'https://image.tmdb.org/t/p/w500/drivemycar.jpg',
      originalLanguage: 'ja',
      status: 'want_to_watch',
      rating: null,
      tags: [{ id: 'tag-cannes', name: 'Cannes', slug: 'cannes' }],
      watchedAt: null,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: '33333333-3333-4333-8333-333333333333',
      tmdbId: null,
      source: 'manual',
      title: 'Aftersun',
      originalTitle: null,
      director: 'Charlotte Wells',
      releaseYear: 2022,
      overview: 'Sophie relembra as férias de verão passadas com seu pai vinte anos atrás.',
      posterUrl: null,
      originalLanguage: null,
      status: 'want_to_watch',
      rating: null,
      tags: [{ id: 'tag-sensorial', name: 'Sensorial', slug: 'sensorial' }],
      watchedAt: null,
      createdAt: now,
      updatedAt: now,
    },
  ];
}

function buildTagCounts(movies: MovieDTO[]): TagCountDTO[] {
  const counts = new Map<string, TagCountDTO>();
  for (const movie of movies) {
    for (const tag of movie.tags) {
      const existing = counts.get(tag.slug);
      if (existing) {
        existing.count += 1;
      } else {
        counts.set(tag.slug, { id: tag.id, name: tag.name, slug: tag.slug, count: 1 });
      }
    }
  }
  return Array.from(counts.values()).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

async function setupApiMocks(page: Page) {
  let movies = createInitialMovies();
  let nextSeq = 4;

  // Serve deterministic local PNG for TMDB image URLs so offline tests never hit external CDN
  await page.route('https://image.tmdb.org/**', async (route: Route) => {
    await route.fulfill({
      status: 200,
      contentType: 'image/png',
      body: SAMPLE_PNG,
    });
  });

  await page.route(/\/api\/tmdb\/search(\?.*)?$/, async (route: Route) => {
    const url = new URL(route.request().url());
    const q = (url.searchParams.get('q') ?? '').toLowerCase();
    const results = q.includes('chihiro')
      ? [
          {
            tmdbId: 129,
            title: 'A Viagem de Chihiro',
            originalTitle: '千と千尋の神隠し',
            releaseYear: 2001,
            posterUrl: 'https://image.tmdb.org/t/p/w500/chihiro.jpg',
            overview: 'Chihiro descobre um mundo secreto governado por deuses e espíritos.',
            originalLanguage: 'ja',
          },
        ]
      : [];
    await route.fulfill({ status: 200, json: { results } });
  });

  await page.route(/\/api\/tmdb\/movie\/\d+\/providers(\?.*)?$/, async (route: Route) => {
    await route.fulfill({
      status: 200,
      json: {
        providers: {
          tmdbId: 129,
          region: 'BR',
          tmdbWatchUrl: null,
          flatrate: [],
          free: [],
          rent: [],
          buy: [],
        },
      },
    });
  });

  await page.route(/\/api\/profiles(\?.*)?$/, async (route: Route) => {
    await route.fulfill({
      status: 200,
      json: {
        profiles: [
          {
            id: '10000000-0000-4000-8000-000000000001',
            name: 'Principal',
            slug: 'principal',
            monogram: 'PR',
            isDefault: true,
            createdAt: '2026-11-28T00:00:00.000Z',
            updatedAt: '2026-11-28T00:00:00.000Z',
          },
        ],
        activeProfileId: '10000000-0000-4000-8000-000000000001',
      },
    });
  });

  await page.route(/\/api\/lists(\?.*)?$/, async (route: Route) => {
    await route.fulfill({ status: 200, json: { lists: [] } });
  });

  await page.route(/\/api\/tmdb\/movie\/\d+(\?.*)?$/, async (route: Route) => {
    await route.fulfill({
      status: 200,
      json: {
        movie: {
          tmdbId: 129,
          title: 'A Viagem de Chihiro',
          originalTitle: '千と千尋の神隠し',
          director: 'Hayao Miyazaki',
          releaseYear: 2001,
          posterUrl: 'https://image.tmdb.org/t/p/w500/chihiro.jpg',
          overview: 'Chihiro descobre um mundo secreto governado por deuses e espíritos.',
          originalLanguage: 'ja',
        },
      },
    });
  });

  await page.route(/\/api\/movies(\?.*)?$/, async (route: Route) => {
    const req = route.request();
    if (req.method() === 'GET') {
      const url = new URL(req.url());
      const status = url.searchParams.get('status');
      const tag = url.searchParams.get('tag');
      const q = (url.searchParams.get('q') ?? '').trim().toLowerCase();

      const filtered = movies.filter((m) => {
        if (status && status !== 'all' && m.status !== status) return false;
        if (tag && !m.tags.some((t) => t.slug === tag)) return false;
        if (q) {
          const hay = `${m.title} ${m.originalTitle ?? ''} ${m.director ?? ''}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });

      await route.fulfill({
        status: 200,
        json: { movies: filtered, tags: buildTagCounts(movies) },
      });
      return;
    }

    if (req.method() === 'POST') {
      const body = req.postDataJSON() as Record<string, unknown>;
      const now = new Date().toISOString();
      const rawTags = Array.isArray(body.tags) ? (body.tags as string[]) : [];
      const tags = rawTags.map((name) => ({
        id: `tag-${slugify(name)}`,
        name: name.trim(),
        slug: slugify(name),
      }));
      const status = (body.status as MovieStatus | undefined) ?? 'want_to_watch';
      const rating = status === 'watched' ? ((body.rating as MovieRating | null) ?? null) : null;

      if (body.mode === 'tmdb') {
        const created: MovieDTO = {
          id: `00000000-0000-4000-8000-00000000000${nextSeq++}`,
          tmdbId: Number(body.tmdbId),
          source: 'tmdb',
          title: 'A Viagem de Chihiro',
          originalTitle: '千と千尋の神隠し',
          director: 'Hayao Miyazaki',
          releaseYear: 2001,
          overview: 'Chihiro descobre um mundo secreto governado por deuses e espíritos.',
          posterUrl: 'https://image.tmdb.org/t/p/w500/chihiro.jpg',
          originalLanguage: 'ja',
          status,
          rating,
          tags,
          watchedAt: status === 'watched' ? now : null,
          createdAt: now,
          updatedAt: now,
        };
        movies = [created, ...movies];
        await route.fulfill({ status: 201, json: { movie: created } });
        return;
      }

      const created: MovieDTO = {
        id: `00000000-0000-4000-8000-00000000000${nextSeq++}`,
        tmdbId: null,
        source: 'manual',
        title: String(body.title),
        originalTitle: null,
        director: (body.director as string | null) ?? null,
        releaseYear: (body.releaseYear as number | null) ?? null,
        overview: (body.overview as string | null) ?? null,
        posterUrl: (body.posterUrl as string | null) ?? null,
        originalLanguage: null,
        status,
        rating,
        tags,
        watchedAt: status === 'watched' ? now : null,
        createdAt: now,
        updatedAt: now,
      };
      movies = [created, ...movies];
      await route.fulfill({ status: 201, json: { movie: created } });
    }
  });

  await page.route(/\/api\/movies\/[^/?]+$/, async (route: Route) => {
    const req = route.request();
    const id = new URL(req.url()).pathname.split('/').pop()!;
    const idx = movies.findIndex((m) => m.id === id);

    if (idx === -1) {
      await route.fulfill({ status: 404, json: { error: 'Filme não encontrado.' } });
      return;
    }

    if (req.method() === 'DELETE') {
      movies = movies.filter((m) => m.id !== id);
      await route.fulfill({ status: 200, json: { ok: true } });
      return;
    }

    if (req.method() === 'PATCH') {
      const body = req.postDataJSON() as Record<string, unknown>;
      const current = movies[idx]!;
      const nextStatus = (body.status as MovieStatus | undefined) ?? current.status;
      const nextRating =
        nextStatus === 'want_to_watch'
          ? null
          : body.rating !== undefined
            ? ((body.rating as MovieRating | null) ?? null)
            : current.rating;

      const nextTags = Array.isArray(body.tags)
        ? (body.tags as string[]).map((name) => ({
            id: `tag-${slugify(name)}`,
            name: name.trim(),
            slug: slugify(name),
          }))
        : current.tags;

      const updated: MovieDTO = {
        ...current,
        title: typeof body.title === 'string' ? body.title : current.title,
        director: body.director !== undefined ? (body.director as string | null) : current.director,
        releaseYear:
          body.releaseYear !== undefined ? (body.releaseYear as number | null) : current.releaseYear,
        overview: body.overview !== undefined ? (body.overview as string | null) : current.overview,
        posterUrl:
          body.posterUrl !== undefined ? (body.posterUrl as string | null) : current.posterUrl,
        status: nextStatus,
        rating: nextRating,
        tags: nextTags,
        watchedAt: nextStatus === 'watched' ? current.watchedAt ?? new Date().toISOString() : null,
        updatedAt: new Date().toISOString(),
      };

      movies = movies.map((m) => (m.id === id ? updated : m));
      await route.fulfill({ status: 200, json: { movie: updated } });
    }
  });

  await page.route(/\/api\/draw(\?.*)?$/, async (route: Route) => {
    const url = new URL(route.request().url());
    const tag = url.searchParams.get('tag')?.trim() || null;
    const excludeId = url.searchParams.get('excludeId')?.trim() || null;

    const candidates = movies.filter((m) => {
      if (m.status !== 'want_to_watch') return false;
      if (tag && !m.tags.some((t) => t.slug === tag)) return false;
      return true;
    });

    if (candidates.length === 0) {
      await route.fulfill({
        status: 200,
        json: {
          movie: null,
          totalCandidates: 0,
          filterTag: tag,
          reason: tag ? 'NO_MATCH_FOR_TAG' : 'EMPTY_WATCHLIST',
        },
      });
      return;
    }

    const pool =
      excludeId && candidates.length > 1
        ? candidates.filter((m) => m.id !== excludeId)
        : candidates;

    await route.fulfill({
      status: 200,
      json: {
        movie: pool[0]!,
        totalCandidates: candidates.length,
        filterTag: tag,
      },
    });
  });
}

async function assertEditorialVisualRubric(page: Page) {
  const audit = await page.evaluate(() => {
    const docEl = document.documentElement;
    const bodyStyle = getComputedStyle(document.body);
    const h1 = document.querySelector('h1');
    const h1Style = h1 ? getComputedStyle(h1) : null;

    const emojiRegex = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
    const hasEmoji = emojiRegex.test(document.body.innerText);

    const violations: string[] = [];

    if (docEl.scrollWidth > window.innerWidth) {
      violations.push(`Horizontal overflow: scrollWidth=${docEl.scrollWidth} > innerWidth=${window.innerWidth}`);
    }

    if (bodyStyle.backgroundColor === 'rgb(0, 0, 0)') {
      violations.push('Body background is pure #000000 rgb(0, 0, 0)');
    }

    const elements = Array.from(document.querySelectorAll<HTMLElement>('body, body *'));
    for (const el of elements) {
      const style = getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden') continue;

      if (style.backdropFilter && style.backdropFilter !== 'none') {
        violations.push(`Forbidden backdrop-filter (${style.backdropFilter}) on <${el.tagName}>`);
      }

      if (
        style.backgroundImage &&
        style.backgroundImage !== 'none' &&
        /(linear|radial|conic)-gradient/i.test(style.backgroundImage)
      ) {
        violations.push(`Forbidden gradient backgroundImage on <${el.tagName}>`);
      }

      const rect = el.getBoundingClientRect();
      if (rect.width >= 100 && rect.height >= 100) {
        if (style.backgroundColor === 'rgb(0, 0, 0)') {
          violations.push(`Large surface uses pure #000000 on <${el.tagName}>`);
        }
        const radius = parseFloat(style.borderTopLeftRadius || '0');
        if (radius >= 12) {
          violations.push(`Overly rounded large surface (${radius}px) on <${el.tagName}>`);
        }
      }

      // Disallow fixed floating action buttons (non-backdrop elements with position: fixed)
      if (style.position === 'fixed' && !(rect.width >= window.innerWidth * 0.9 && rect.height >= window.innerHeight * 0.9)) {
        violations.push(`Forbidden floating fixed element on <${el.tagName}>`);
      }
    }

    return {
      bodyBg: bodyStyle.backgroundColor,
      bodyColor: bodyStyle.color,
      bodyFont: bodyStyle.fontFamily,
      h1Font: h1Style?.fontFamily ?? null,
      hasEmoji,
      violations,
    };
  });

  expect(audit.violations).toEqual([]);
  expect(audit.hasEmoji).toBe(false);
  expect(audit.bodyBg).toBe('rgb(20, 20, 22)'); // #141416 Graphite
  expect(audit.bodyColor).toBe('rgb(242, 237, 228)'); // #F2EDE4 Warm cream
  expect(audit.h1Font).toBeTruthy();
  expect(audit.h1Font).not.toBe(audit.bodyFont);
}

test.describe('Cinemateca Pessoal — Auth, Catalog, Draw, PWA & Visual Rubric', () => {
  test('serves valid PWA manifest, PNG icons, apple-touch-icon, and network-only sw.js', async ({
    request,
    page,
  }) => {
    const manifestRes = await request.get('/manifest.webmanifest');
    expect(manifestRes.status()).toBe(200);
    const manifestJson = (await manifestRes.json()) as {
      name: string;
      short_name: string;
      display: string;
      background_color: string;
      theme_color: string;
      icons: Array<{ src: string; sizes: string; type: string; purpose?: string }>;
    };
    expect(manifestJson.name).toBe('Cinemateca Pessoal');
    expect(manifestJson.display).toBe('standalone');
    expect(manifestJson.background_color).toBe('#141416');
    expect(manifestJson.theme_color).toBe('#141416');
    expect(manifestJson.icons.length).toBeGreaterThanOrEqual(3);

    for (const assetPath of [
      '/icons/icon-192.png',
      '/icons/icon-512.png',
      '/icons/icon-512-maskable.png',
      '/apple-touch-icon.png',
      '/sw.js',
    ]) {
      const res = await request.get(assetPath);
      expect(res.status(), `Expected 200 for ${assetPath}`).toBe(200);
    }

    await page.goto('/pin');
    const manifestHref = await page.locator('link[rel="manifest"]').getAttribute('href');
    const appleHref = await page.locator('link[rel="apple-touch-icon"]').getAttribute('href');
    expect(manifestHref).toBe('/manifest.webmanifest');
    expect(appleHref).toBe('/apple-touch-icon.png');
  });

  test('registers sw.js controller and bypasses cross-origin img requests under vercel.json connect-src self', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });

    // 1. Verify SwRegister activates public/sw.js on the live app and does not intercept cross-origin <img>
    let routeHitCount = 0;
    await page.route('https://image.tmdb.org/t/p/w500/sw-bypass-check.png', async (route: Route) => {
      routeHitCount += 1;
      await route.fulfill({
        status: 200,
        contentType: 'image/png',
        body: SAMPLE_PNG,
      });
    });

    await page.goto('/pin');
    const appControllerUrl = await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
      if (!navigator.serviceWorker.controller) {
        await new Promise<void>((resolve) => {
          navigator.serviceWorker.addEventListener('controllerchange', () => resolve(), {
            once: true,
          });
        });
      }
      return navigator.serviceWorker.controller?.scriptURL ?? null;
    });
    expect(appControllerUrl).toMatch(/\/sw\.js$/);

    const appImgResult = await page.evaluate(async () => {
      const img = document.createElement('img');
      img.src = 'https://image.tmdb.org/t/p/w500/sw-bypass-check.png';
      document.body.appendChild(img);
      await new Promise<void>((resolve) => {
        img.onload = () => resolve();
        img.onerror = () => resolve();
      });
      return { complete: img.complete, naturalWidth: img.naturalWidth };
    });
    expect(routeHitCount).toBe(1);
    expect(appImgResult).toEqual({ complete: true, naturalWidth: 192 });

    // 2. Verify public/sw.js + vercel.json CSP (connect-src 'self') in Chromium against a cross-origin image server
    const swSource = fs.readFileSync(path.resolve(__dirname, '../../public/sw.js'), 'utf8');
    const vercelConfig = JSON.parse(
      fs.readFileSync(path.resolve(__dirname, '../../vercel.json'), 'utf8'),
    ) as {
      headers: Array<{ source: string; headers: Array<{ key: string; value: string }> }>;
    };
    const rawCsp =
      vercelConfig.headers
        .find((h) => h.source === '/(.*)')
        ?.headers.find((h) => h.key === 'Content-Security-Policy')?.value ?? '';
    expect(rawCsp).toContain("connect-src 'self'");

    const imgServer = http.createServer((req, res) => {
      if (req.url?.startsWith('/poster.png')) {
        res.writeHead(200, { 'Content-Type': 'image/png', 'Cache-Control': 'no-store' });
        res.end(SAMPLE_PNG);
        return;
      }
      res.writeHead(404);
      res.end();
    });

    await new Promise<void>((resolve) => imgServer.listen(0, '127.0.0.1', () => resolve()));
    const imgPort = (imgServer.address() as AddressInfo).port;
    const crossOriginImgUrl = `http://localhost:${imgPort}/poster.png`;
    // Keep connect-src 'self' untouched; permit local http cross-origin test server in img-src
    const testCsp = rawCsp.replace(
      "img-src 'self' https: data: blob:",
      `img-src 'self' https: http://localhost:${imgPort} data: blob:`,
    );

    const appServer = http.createServer((req, res) => {
      if (req.url === '/sw.js') {
        res.writeHead(200, {
          'Content-Type': 'application/javascript; charset=utf-8',
          'Content-Security-Policy': testCsp,
          'Cache-Control': 'no-store',
        });
        res.end(swSource);
        return;
      }
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Content-Security-Policy': testCsp,
      });
      res.end(`<!doctype html><html><body>
        <img id="poster" src="${crossOriginImgUrl}" alt="Poster">
        <script>
          navigator.serviceWorker.register('/sw.js');
        </script>
      </body></html>`);
    });

    await new Promise<void>((resolve) => appServer.listen(0, '127.0.0.1', () => resolve()));
    const appPort = (appServer.address() as AddressInfo).port;

    try {
      await page.goto(`http://127.0.0.1:${appPort}/`);
      const controlled = await page.evaluate(async () => {
        await navigator.serviceWorker.ready;
        if (!navigator.serviceWorker.controller) {
          await new Promise<void>((resolve) => {
            navigator.serviceWorker.addEventListener('controllerchange', () => resolve(), {
              once: true,
            });
          });
        }
        return Boolean(navigator.serviceWorker.controller);
      });
      expect(controlled).toBe(true);

      await page.reload();
      const afterReload = await page.evaluate(async () => {
        await navigator.serviceWorker.ready;
        const img = document.getElementById('poster') as HTMLImageElement;
        if (!img.complete) {
          await new Promise<void>((resolve) => {
            img.onload = () => resolve();
            img.onerror = () => resolve();
          });
        }
        return {
          controlled: Boolean(navigator.serviceWorker.controller),
          complete: img.complete,
          naturalWidth: img.naturalWidth,
        };
      });

      expect(afterReload).toEqual({
        controlled: true,
        complete: true,
        naturalWidth: 192,
      });
      expect(consoleErrors).toEqual([]);
    } finally {
      await Promise.all([
        new Promise<void>((resolve) => appServer.close(() => resolve())),
        new Promise<void>((resolve) => imgServer.close(() => resolve())),
      ]);
    }
  });

  test.describe('authenticated catalog & draw flows', () => {
    // Allow Playwright page.route() to intercept fetch() cleanly without SW passthrough bypassing page.route
    test.use({ serviceWorkers: 'block' });

    test('redirects unauthenticated / to /pin, rejects bad PIN, logs in with httpOnly cookie, and passes full catalog & draw flows + R5 rubric', async ({
      page,
    }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await setupApiMocks(page);

    // 1. Unauthenticated / redirects to /pin
    await page.goto('/');
    await expect(page).toHaveURL(/\/pin$/);
    await expect(page.getByRole('heading', { name: 'Cinemateca Pessoal' })).toBeVisible();
    await assertEditorialVisualRubric(page);
    expect(consoleErrors).toEqual([]);

    // 2. Wrong PIN displays inline error (intentional 401 from POST /api/auth/pin)
    await page.getByLabel('PIN de acesso').fill('9999');
    await page.getByRole('button', { name: 'Entrar' }).click();
    await expect(page.locator('form [role="alert"]')).toContainText(/PIN inválido/i);
    consoleErrors.length = 0;

    // 3. Valid PIN logs in via real httpOnly cookie and navigates to /
    await page.getByLabel('PIN de acesso').fill(TEST_PIN);
    await page.getByRole('button', { name: 'Entrar' }).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole('heading', { name: 'Parasita' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Drive My Car' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Aftersun' })).toBeVisible();

    // Ensure session cookie is httpOnly (not readable in document.cookie) and localStorage has no secrets
    const browserStorage = await page.evaluate(() => ({
      documentCookie: document.cookie,
      localStorageLength: window.localStorage.length,
    }));
    expect(browserStorage.documentCookie).not.toContain('cinemateca_session');
    expect(browserStorage.localStorageLength).toBe(0);

    // R5 Editorial Visual Rubric on main archive view
    await assertEditorialVisualRubric(page);

    // 4. Status tabs & tag quick filters
    await page.getByRole('tab', { name: 'Quero ver' }).click();
    await expect(page.getByRole('heading', { name: 'Drive My Car' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Parasita' })).toHaveCount(0);

    await page.getByLabel('Filtro rápido por tags de clima').getByRole('button', { name: /Sensorial/ }).click();
    await expect(page.getByRole('heading', { name: 'Aftersun' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Drive My Car' })).toHaveCount(0);

    await page.getByRole('button', { name: 'Todas as tags' }).click();
    await page.getByRole('tab', { name: 'Todos' }).click();

    // 5. Add movie via TMDB search & preview
    await page.getByRole('button', { name: 'Adicionar filme' }).click();
    await page.getByLabel('Buscar título no TMDB').fill('Chihiro');
    await page.getByRole('button', { name: 'Buscar' }).click();
    await page.getByRole('dialog').getByRole('button', { name: /A Viagem de Chihiro/ }).click();
    await expect(page.getByRole('dialog').getByText('Hayao Miyazaki')).toBeVisible();
    await page.getByRole('button', { name: 'Adicionar ao acervo' }).click();

    // Detail drawer opens automatically for newly added movie
    const drawer = page.getByRole('dialog');
    await expect(drawer.getByRole('heading', { name: 'A Viagem de Chihiro' })).toBeVisible();

    // Update status to Assistido, rate as Amei, and add tag Animação
    await drawer.getByRole('button', { name: 'Assistido' }).click();
    await drawer.getByRole('button', { name: 'Amei' }).click();
    await drawer.locator('#detail-tags-input').fill('Animação');
    await drawer.locator('#detail-tags-input').press('Enter');
    await expect(drawer.getByText('Animação')).toBeVisible();
    await drawer.getByRole('button', { name: 'Fechar' }).click();

    // 6. Add movie via Manual fallback
    await page.getByRole('button', { name: 'Adicionar filme' }).click();
    await page.getByRole('button', { name: 'Cadastro manual' }).click();
    await page.locator('#manual-title').fill('Jeanne Dielman');
    await page.locator('#manual-director').fill('Chantal Akerman');
    await page.locator('#manual-year').fill('1975');
    await page.getByRole('button', { name: 'Salvar filme' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Fechar' }).click();
    await expect(page.getByRole('heading', { name: 'Jeanne Dielman' })).toBeVisible();

    // 7. "O que assistir hoje?" draw + empty state for non-matching tag
    await page.getByRole('button', { name: 'O que assistir hoje?' }).click();
    const drawDialog = page.getByRole('dialog');
    await expect(drawDialog.getByRole('heading', { name: 'O que assistir hoje?' })).toBeVisible();
    await expect(drawDialog.getByText(/filmes? disponíveis?/)).toBeVisible();

    // Filter draw by Animação (only Chihiro has it and Chihiro is watched -> explicit empty state)
    await drawDialog.locator('#draw-tag-select').selectOption('animacao');
    await expect(
      drawDialog.getByText(/Nenhum filme em .*Quero ver.* possui esta tag/i),
    ).toBeVisible();
    await drawDialog.getByRole('button', { name: 'Limpar filtro de tag' }).click();
    await expect(drawDialog.getByText(/filmes? disponíveis?/)).toBeVisible();
    await drawDialog.getByRole('button', { name: 'Fechar' }).click();

      expect(consoleErrors).toEqual([]);
      expect(pageErrors).toEqual([]);
    });
  });
});
