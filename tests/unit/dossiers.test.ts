import { randomUUID } from 'node:crypto';
import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CURATOR_PRESETS } from '@/lib/curators-presets';
import type { CuratorDTO, MovieDTO, TmdbMoviePreview, TmdbSearchItem } from '@/lib/types';

const mockState = vi.hoisted(() => ({
  curators: [] as CuratorDTO[],
  movies: [] as MovieDTO[],
  dossiers: [] as Array<{
    id: string;
    curator_id: string;
    mood_note: string | null;
    parent_dossier_id: string | null;
    editorial_intro: string;
    model_used: string;
    created_at: string;
  }>,
  dossierItems: [] as Array<{
    id: string;
    dossier_id: string;
    position: number;
    tmdb_id: number;
    title: string;
    original_title: string | null;
    director: string | null;
    release_year: number | null;
    overview: string | null;
    poster_url: string | null;
    original_language: string | null;
    rationale: string;
    affinity_note: string;
    intensity_warning: string;
    action_status: 'pending' | 'added' | 'dismissed';
    added_movie_id: string | null;
    created_at: string;
  }>,
  dismissals: [] as Array<{
    id: string;
    tmdb_id: number | null;
    normalized_title: string;
    title: string;
    curator_id: string | null;
    created_at: string;
  }>,
  aiGenerateOutput: null as unknown,
  aiDraftOutput: null as unknown,
  aiShouldThrow: false,
  tmdbSearchMap: new Map<string, TmdbSearchItem[]>(),
  tmdbDetailsMap: new Map<number, TmdbMoviePreview>(),
}));

vi.mock('server-only', () => ({}));

vi.mock('ai', () => ({
  Output: {
    object: vi.fn(({ schema }: { schema: unknown }) => ({ schema })),
  },
  generateText: vi.fn(async ({ prompt }: { prompt: string }) => {
    if (mockState.aiShouldThrow) {
      throw new Error('Gateway unavailable');
    }
    if (prompt.includes('Crie uma ficha curatorial completa')) {
      return {
        output: mockState.aiDraftOutput,
        response: { modelId: 'google/gemini-2.5-flash' },
      };
    }
    return {
      output: mockState.aiGenerateOutput,
      response: { modelId: 'google/gemini-2.5-flash' },
    };
  }),
}));

vi.mock('@/lib/auth', () => ({
  requireApiSession: vi.fn(async () => ({ errorResponse: null })),
}));

vi.mock('@/lib/curators', async () => {
  const actual = await vi.importActual<typeof import('@/lib/curators')>('@/lib/curators');
  return {
    ...actual,
    getCuratorById: vi.fn(async (id: string) => {
      const found = mockState.curators.find((c) => c.id === id);
      if (!found) {
        throw new actual.NotFoundError('Curador não encontrado.');
      }
      return found;
    }),
    deleteCurator: vi.fn(async (id: string) => {
      const found = mockState.curators.find((c) => c.id === id);
      if (!found) {
        throw new actual.NotFoundError('Curador não encontrado.');
      }
      if (found.isPreset) {
        throw new actual.ValidationError(
          'Curadores padrão não podem ser excluídos. Você pode editá-los, duplicá-los ou restaurar o padrão.',
        );
      }
      mockState.curators = mockState.curators.filter((c) => c.id !== id);
      return { deletedId: id };
    }),
  };
});

vi.mock('@/lib/movies', async () => {
  const actual = await vi.importActual<typeof import('@/lib/movies')>('@/lib/movies');
  return {
    ...actual,
    listMovies: vi.fn(async () => ({
      movies: mockState.movies,
      tags: [],
    })),
    createMovieFromTmdb: vi.fn(async (input: { tmdbId: number; tags?: string[] }) => {
      const existing = mockState.movies.find((m) => m.tmdbId === input.tmdbId);
      if (existing) {
        throw new actual.ConflictError('Filme já cadastrado.', existing.id);
      }
      const details = mockState.tmdbDetailsMap.get(input.tmdbId);
      const now = new Date().toISOString();
      const created: MovieDTO = {
        id: randomUUID(),
        tmdbId: input.tmdbId,
        source: 'tmdb',
        title: details?.title ?? 'Filme Teste',
        originalTitle: details?.originalTitle ?? null,
        director: details?.director ?? null,
        releaseYear: details?.releaseYear ?? null,
        overview: details?.overview ?? null,
        posterUrl: details?.posterUrl ?? null,
        originalLanguage: details?.originalLanguage ?? null,
        status: 'want_to_watch',
        rating: null,
        tags: (input.tags ?? []).map((name) => ({
          id: randomUUID(),
          name,
          slug: name.toLowerCase(),
        })),
        watchedAt: null,
        createdAt: now,
        updatedAt: now,
      };
      mockState.movies.unshift(created);
      return created;
    }),
  };
});

vi.mock('@/lib/tmdb', async () => {
  const actual = await vi.importActual<typeof import('@/lib/tmdb')>('@/lib/tmdb');
  return {
    ...actual,
    searchTmdbMovies: vi.fn(async (query: string) => {
      return mockState.tmdbSearchMap.get(query) ?? [];
    }),
    getTmdbMovieDetails: vi.fn(async (tmdbId: number) => {
      const found = mockState.tmdbDetailsMap.get(tmdbId);
      if (!found) {
        throw new actual.TmdbNotFoundError();
      }
      return found;
    }),
  };
});

vi.mock('@/lib/db', () => ({
  getSql: () => ({
    query: vi.fn(async (queryText: string, params: unknown[] = []) => {
      const sql = queryText.replace(/\s+/g, ' ').trim();

      if (sql.startsWith('SELECT tmdb_id, normalized_title, title FROM curator_dismissals')) {
        return mockState.dismissals;
      }

      if (sql.includes('FROM curator_dossier_items cdi INNER JOIN curator_dossiers cd')) {
        const curatorId = params[0] as string;
        const dossierIds = new Set(
          mockState.dossiers.filter((d) => d.curator_id === curatorId).map((d) => d.id),
        );
        return mockState.dossierItems
          .filter((item) => dossierIds.has(item.dossier_id))
          .map((item) => ({
            tmdb_id: item.tmdb_id,
            title: item.title,
            release_year: item.release_year,
          }));
      }

      if (sql.startsWith('INSERT INTO curator_dossiers')) {
        const row = {
          id: randomUUID(),
          curator_id: params[0] as string,
          mood_note: (params[1] as string | null) ?? null,
          parent_dossier_id: (params[2] as string | null) ?? null,
          editorial_intro: params[3] as string,
          model_used: params[4] as string,
          created_at: new Date().toISOString(),
        };
        mockState.dossiers.unshift(row);
        return [row];
      }

      if (sql.startsWith('INSERT INTO curator_dossier_items')) {
        const row = {
          id: randomUUID(),
          dossier_id: params[0] as string,
          position: params[1] as number,
          tmdb_id: params[2] as number,
          title: params[3] as string,
          original_title: (params[4] as string | null) ?? null,
          director: (params[5] as string | null) ?? null,
          release_year: (params[6] as number | null) ?? null,
          overview: (params[7] as string | null) ?? null,
          poster_url: (params[8] as string | null) ?? null,
          original_language: (params[9] as string | null) ?? null,
          rationale: params[10] as string,
          affinity_note: params[11] as string,
          intensity_warning: params[12] as string,
          action_status: 'pending' as const,
          added_movie_id: null,
          created_at: new Date().toISOString(),
        };
        mockState.dossierItems.push(row);
        return [row];
      }

      if (sql.startsWith('SELECT * FROM curator_dossiers WHERE curator_id = $1')) {
        const curatorId = params[0] as string;
        return mockState.dossiers.filter((d) => d.curator_id === curatorId);
      }

      if (sql.startsWith('SELECT * FROM curator_dossier_items WHERE dossier_id = ANY')) {
        const ids = new Set(params[0] as string[]);
        return mockState.dossierItems.filter((i) => ids.has(i.dossier_id));
      }

      if (sql.startsWith('SELECT * FROM curator_dossier_items WHERE id = $1')) {
        const itemId = params[0] as string;
        return mockState.dossierItems.filter((i) => i.id === itemId);
      }

      if (sql.startsWith('SELECT * FROM curator_dossiers WHERE id = $1')) {
        const dossierId = params[0] as string;
        return mockState.dossiers.filter((d) => d.id === dossierId);
      }

      if (sql.startsWith('SELECT curator_id FROM curator_dossiers WHERE id = $1')) {
        const dossierId = params[0] as string;
        return mockState.dossiers
          .filter((d) => d.id === dossierId)
          .map((d) => ({ curator_id: d.curator_id }));
      }

      if (sql.startsWith("UPDATE curator_dossier_items SET action_status = 'added'")) {
        const movieId = params[0] as string;
        const itemId = params[1] as string;
        const item = mockState.dossierItems.find((i) => i.id === itemId);
        if (!item) return [];
        item.action_status = 'added';
        item.added_movie_id = movieId;
        return [item];
      }

      if (sql.startsWith('INSERT INTO curator_dismissals')) {
        const tmdbId = params[0] as number;
        if (!mockState.dismissals.some((d) => d.tmdb_id === tmdbId)) {
          mockState.dismissals.push({
            id: randomUUID(),
            tmdb_id: tmdbId,
            normalized_title: params[1] as string,
            title: params[2] as string,
            curator_id: (params[3] as string | null) ?? null,
            created_at: new Date().toISOString(),
          });
        }
        return [];
      }

      if (sql.startsWith("UPDATE curator_dossier_items SET action_status = 'dismissed'")) {
        const itemId = params[0] as string;
        const item = mockState.dossierItems.find((i) => i.id === itemId);
        if (!item) return [];
        item.action_status = 'dismissed';
        return [item];
      }

      return [];
    }),
  }),
}));

import { DELETE as deleteCuratorRoute } from '@/app/api/curators/[id]/route';
import { draftCuratorProfileFromPrompt } from '@/lib/ai-curator';
import {
  addDossierItemToCatalog,
  dismissDossierItem,
  generateAndSaveDossier,
} from '@/lib/dossiers';

function registerTmdbFilm(film: TmdbMoviePreview) {
  mockState.tmdbDetailsMap.set(film.tmdbId, film);
  const searchItem: TmdbSearchItem = {
    tmdbId: film.tmdbId,
    title: film.title,
    originalTitle: film.originalTitle,
    releaseYear: film.releaseYear,
    posterUrl: film.posterUrl,
    overview: film.overview,
    originalLanguage: film.originalLanguage,
  };
  mockState.tmdbSearchMap.set(film.title, [searchItem]);
  if (film.originalTitle) {
    mockState.tmdbSearchMap.set(film.originalTitle, [searchItem]);
  }
}

describe('dossiers domain & anti-hallucination verification', () => {
  const presetId = '10000000-0000-4000-8000-000000000001';

  beforeEach(() => {
    const preset = CURATOR_PRESETS[0]!;
    const now = '2026-11-27T00:00:00.000Z';
    mockState.curators = [
      {
        id: presetId,
        slug: preset.slug,
        name: preset.name,
        subtitle: preset.subtitle,
        manifesto: preset.manifesto,
        referenceWorks: preset.referenceWorks,
        avoidNotes: preset.avoidNotes,
        obscurityLevel: preset.obscurityLevel,
        affinityTags: [...preset.affinityTags],
        isPreset: true,
        presetKey: preset.presetKey,
        createdAt: now,
        updatedAt: now,
      },
    ];
    mockState.movies = [
      {
        id: '90000000-0000-4000-8000-000000000001',
        tmdbId: 496243,
        source: 'tmdb',
        title: 'Parasita',
        originalTitle: '기생충',
        director: 'Bong Joon-ho',
        releaseYear: 2019,
        overview: 'Sinopse',
        posterUrl: 'https://image.tmdb.org/t/p/w500/parasite.jpg',
        originalLanguage: 'ko',
        status: 'watched',
        rating: 'loved',
        tags: [],
        watchedAt: now,
        createdAt: now,
        updatedAt: now,
      },
    ];
    mockState.dossiers = [];
    mockState.dossierItems = [];
    mockState.dismissals = [
      {
        id: randomUUID(),
        tmdb_id: 9549,
        normalized_title: 'martyrs',
        title: 'Martyrs',
        curator_id: presetId,
        created_at: now,
      },
    ];
    mockState.aiShouldThrow = false;
    mockState.tmdbSearchMap.clear();
    mockState.tmdbDetailsMap.clear();
  });

  it('drops hallucinated, cataloged, dismissed, and duplicate candidates while persisting 4 verified TMDB films', async () => {
    registerTmdbFilm({
      tmdbId: 496243,
      title: 'Parasita',
      originalTitle: '기생충',
      director: 'Bong Joon-ho',
      releaseYear: 2019,
      overview: 'Já no acervo',
      posterUrl: 'https://image.tmdb.org/t/p/w500/parasite.jpg',
      originalLanguage: 'ko',
    });
    registerTmdbFilm({
      tmdbId: 9549,
      title: 'Mártires',
      originalTitle: 'Martyrs',
      director: 'Pascal Laugier',
      releaseYear: 2008,
      overview: 'Já dispensado',
      posterUrl: 'https://image.tmdb.org/t/p/w500/martyrs.jpg',
      originalLanguage: 'fr',
    });

    const validFilms: TmdbMoviePreview[] = [
      {
        tmdbId: 9589,
        title: 'Bom Trabalho',
        originalTitle: 'Beau Travail',
        director: 'Claire Denis',
        releaseYear: 1999,
        overview: 'Sinopse 1',
        posterUrl: 'https://image.tmdb.org/t/p/w500/1.jpg',
        originalLanguage: 'fr',
      },
      {
        tmdbId: 7491,
        title: 'Violência Gratuita',
        originalTitle: 'Funny Games',
        director: 'Michael Haneke',
        releaseYear: 1997,
        overview: 'Sinopse 2',
        posterUrl: 'https://image.tmdb.org/t/p/w500/2.jpg',
        originalLanguage: 'de',
      },
      {
        tmdbId: 630240,
        title: 'Titane',
        originalTitle: 'Titane',
        director: 'Julia Ducournau',
        releaseYear: 2021,
        overview: 'Sinopse 3',
        posterUrl: 'https://image.tmdb.org/t/p/w500/3.jpg',
        originalLanguage: 'fr',
      },
      {
        tmdbId: 1396,
        title: 'Possessão',
        originalTitle: 'Possession',
        director: 'Andrzej Zulawski',
        releaseYear: 1981,
        overview: 'Sinopse 4',
        posterUrl: 'https://image.tmdb.org/t/p/w500/4.jpg',
        originalLanguage: 'en',
      },
    ];
    for (const film of validFilms) {
      registerTmdbFilm(film);
    }

    mockState.aiGenerateOutput = {
      editorialIntro: 'Quatro obras europeias radicais verificadas para esta sessão noturna.',
      candidates: [
        {
          title: 'Filme Inventado pela IA',
          originalTitle: 'Nonexistent Phantom Film',
          releaseYear: 2024,
          director: 'Diretor Fictício',
          rationale: 'Não existe no TMDB e deve ser descartado.',
          affinityNote: 'Teste anti-alucinação.',
          intensityWarning: 'Nenhuma.',
        },
        {
          title: 'Parasita',
          originalTitle: '기생충',
          releaseYear: 2019,
          director: 'Bong Joon-ho',
          rationale: 'Já está no acervo e deve ser filtrado.',
          affinityNote: 'Repetido do acervo.',
          intensityWarning: 'Tensão social.',
        },
        {
          title: 'Mártires',
          originalTitle: 'Martyrs',
          releaseYear: 2008,
          director: 'Pascal Laugier',
          rationale: 'Já dispensado anteriormente e deve ser filtrado.',
          affinityNote: 'Dispensado.',
          intensityWarning: 'Extrema.',
        },
        {
          title: 'Bom Trabalho',
          originalTitle: 'Beau Travail',
          releaseYear: 1999,
          director: 'Claire Denis',
          rationale: 'Coreografia corporal e silêncio cortante.',
          affinityNote: 'Dialoga com o rigor formal.',
          intensityWarning: 'Tensão contida.',
        },
        {
          title: 'Bom Trabalho',
          originalTitle: 'Beau Travail',
          releaseYear: 1999,
          director: 'Claire Denis',
          rationale: 'Duplicata na mesma leva deve ser descartada.',
          affinityNote: 'Duplicata.',
          intensityWarning: 'Tensão contida.',
        },
        {
          title: 'Violência Gratuita',
          originalTitle: 'Funny Games',
          releaseYear: 1997,
          director: 'Michael Haneke',
          rationale: 'Dissecção cirúrgica da crueldade.',
          affinityNote: 'Rigor moral europeu.',
          intensityWarning: 'Crueldade psicológica.',
        },
        {
          title: 'Titane',
          originalTitle: 'Titane',
          releaseYear: 2021,
          director: 'Julia Ducournau',
          rationale: 'Mutação corpórea e neon industrial.',
          affinityNote: 'Extremismo contemporâneo.',
          intensityWarning: 'Horror corporal gráfico.',
        },
        {
          title: 'Possessão',
          originalTitle: 'Possession',
          releaseYear: 1981,
          director: 'Andrzej Zulawski',
          rationale: 'Histeria coreografada e delírio urbano.',
          affinityNote: 'Clássico radical.',
          intensityWarning: 'Terror visceral.',
        },
      ],
    };

    const dossier = await generateAndSaveDossier({
      curatorId: presetId,
      moodNote: 'Noite de rigor formal',
    });

    expect(dossier.items).toHaveLength(4);
    expect(dossier.items.map((i) => i.tmdbId)).toEqual([9589, 7491, 630240, 1396]);
    expect(dossier.moodNote).toBe('Noite de rigor formal');
  });

  it('adds dossier item to catalog with curator affinity tags and handles alreadyInCatalog idempotently', async () => {
    registerTmdbFilm({
      tmdbId: 9589,
      title: 'Bom Trabalho',
      originalTitle: 'Beau Travail',
      director: 'Claire Denis',
      releaseYear: 1999,
      overview: 'Sinopse',
      posterUrl: 'https://image.tmdb.org/t/p/w500/1.jpg',
      originalLanguage: 'fr',
    });

    const itemId = '40000000-0000-4000-8000-000000000010';
    const dossierId = '30000000-0000-4000-8000-000000000010';
    mockState.dossiers.push({
      id: dossierId,
      curator_id: presetId,
      mood_note: null,
      parent_dossier_id: null,
      editorial_intro: 'Intro editorial.',
      model_used: 'google/gemini-2.5-flash',
      created_at: new Date().toISOString(),
    });
    mockState.dossierItems.push({
      id: itemId,
      dossier_id: dossierId,
      position: 1,
      tmdb_id: 9589,
      title: 'Bom Trabalho',
      original_title: 'Beau Travail',
      director: 'Claire Denis',
      release_year: 1999,
      overview: 'Sinopse',
      poster_url: 'https://image.tmdb.org/t/p/w500/1.jpg',
      original_language: 'fr',
      rationale: 'Motivo.',
      affinity_note: 'Afinidade.',
      intensity_warning: 'Aviso.',
      action_status: 'pending',
      added_movie_id: null,
      created_at: new Date().toISOString(),
    });

    const first = await addDossierItemToCatalog(itemId);
    expect(first.alreadyInCatalog).toBe(false);
    expect(first.item.actionStatus).toBe('added');
    expect(first.movie.tags.map((t) => t.name)).toEqual(['Extremo', 'Transgressor', 'Europeu']);

    const second = await addDossierItemToCatalog(itemId);
    expect(second.alreadyInCatalog).toBe(true);
    expect(second.movie.id).toBe(first.movie.id);
  });

  it('records dismissal permanently on dismissDossierItem', async () => {
    const itemId = '40000000-0000-4000-8000-000000000011';
    const dossierId = '30000000-0000-4000-8000-000000000011';
    mockState.dossiers.push({
      id: dossierId,
      curator_id: presetId,
      mood_note: null,
      parent_dossier_id: null,
      editorial_intro: 'Intro editorial.',
      model_used: 'google/gemini-2.5-flash',
      created_at: new Date().toISOString(),
    });
    mockState.dossierItems.push({
      id: itemId,
      dossier_id: dossierId,
      position: 1,
      tmdb_id: 7491,
      title: 'Violência Gratuita',
      original_title: 'Funny Games',
      director: 'Michael Haneke',
      release_year: 1997,
      overview: 'Sinopse',
      poster_url: null,
      original_language: 'de',
      rationale: 'Motivo.',
      affinity_note: 'Afinidade.',
      intensity_warning: 'Aviso.',
      action_status: 'pending',
      added_movie_id: null,
      created_at: new Date().toISOString(),
    });

    const updated = await dismissDossierItem(itemId);
    expect(updated.actionStatus).toBe('dismissed');
    expect(mockState.dismissals.some((d) => d.tmdb_id === 7491)).toBe(true);
  });

  it('drafts a curator profile from a short prompt', async () => {
    mockState.aiDraftOutput = {
      name: 'Solidão Urbana Japonesa 90s',
      subtitle: 'Asfalto chuvoso e deriva noturna',
      manifesto: 'Retratos minimalistas de isolamento urbano no Japão dos anos 90.',
      referenceWorks: 'Kiyoshi Kurosawa, Takeshi Kitano, Shinji Aoyama',
      avoidNotes: 'Melodrama televisivo.',
      obscurityLevel: 'cult',
      affinityTags: ['Urbano', 'Japonês'],
    };

    const draft = await draftCuratorProfileFromPrompt('Cinema japonês urbano dos anos 90');
    expect(draft.name).toBe('Solidão Urbana Japonesa 90s');
    expect(draft.obscurityLevel).toBe('cult');
    expect(draft.affinityTags).toEqual(['Urbano', 'Japonês']);
  });

  it('returns 403 when attempting to DELETE a preset curator via API route', async () => {
    const req = new NextRequest(`http://localhost:3000/api/curators/${presetId}`, {
      method: 'DELETE',
    });
    const res = await deleteCuratorRoute(req, { params: Promise.resolve({ id: presetId }) });
    expect(res.status).toBe(403);
  });
});
