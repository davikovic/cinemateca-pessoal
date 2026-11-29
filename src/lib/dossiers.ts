import 'server-only';
import {
  AiCuratorError,
  generateCuratorDossierCandidates,
  type CatalogTasteContext,
  type GeneratedDossierCandidate,
} from './ai-curator';
import { getCuratorById } from './curators';
import { getSql } from './db';
import {
  ConflictError,
  createMovieFromTmdb,
  listMovies,
  NotFoundError,
  validateUuid,
  ValidationError,
} from './movies';
import { getTmdbMovieDetails, searchTmdbMovies } from './tmdb';
import type {
  DossierDTO,
  DossierItemActionStatus,
  DossierItemDTO,
  MovieDTO,
  TmdbMoviePreview,
  TmdbSearchItem,
} from './types';

const TARGET_DOSSIER_ITEMS = 4;
const MAX_MOOD_NOTE_LENGTH = 500;
const TMDB_VERIFY_CONCURRENCY = 4;

interface DossierRow {
  id: string;
  curator_id: string;
  mood_note: string | null;
  parent_dossier_id: string | null;
  editorial_intro: string;
  model_used: string;
  created_at: string | Date;
}

interface DossierItemRow {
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
  action_status: DossierItemActionStatus;
  added_movie_id: string | null;
  created_at: string | Date;
}

interface DismissalRow {
  tmdb_id: number | null;
  normalized_title: string;
  title: string;
}

interface RecentPickRow {
  tmdb_id: number;
  title: string;
  release_year: number | null;
}

interface VerifiedCandidate {
  tmdb: TmdbMoviePreview;
  rationale: string;
  affinityNote: string;
  intensityWarning: string;
}

function toIsoString(value: string | Date): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

export function normalizeMovieTitle(title: string): string {
  return title
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function mapDossierItemRow(row: DossierItemRow): DossierItemDTO {
  return {
    id: row.id,
    dossierId: row.dossier_id,
    position: Number(row.position),
    tmdbId: Number(row.tmdb_id),
    title: row.title,
    originalTitle: row.original_title,
    director: row.director,
    releaseYear: row.release_year,
    overview: row.overview,
    posterUrl: row.poster_url,
    originalLanguage: row.original_language,
    rationale: row.rationale,
    affinityNote: row.affinity_note,
    intensityWarning: row.intensity_warning,
    actionStatus: row.action_status,
    addedMovieId: row.added_movie_id,
    createdAt: toIsoString(row.created_at),
  };
}

function mapDossierRow(row: DossierRow, items: DossierItemDTO[]): DossierDTO {
  return {
    id: row.id,
    curatorId: row.curator_id,
    moodNote: row.mood_note,
    parentDossierId: row.parent_dossier_id,
    editorialIntro: row.editorial_intro,
    modelUsed: row.model_used,
    createdAt: toIsoString(row.created_at),
    items,
  };
}

function titlesMatch(candidateTitle: string, candidateOriginal: string | null, item: TmdbSearchItem): boolean {
  const cNorm = normalizeMovieTitle(candidateTitle);
  const oNorm = candidateOriginal ? normalizeMovieTitle(candidateOriginal) : '';
  const tTitle = normalizeMovieTitle(item.title);
  const tOrig = item.originalTitle ? normalizeMovieTitle(item.originalTitle) : '';

  const candidates = [cNorm, oNorm].filter(Boolean);
  const targets = [tTitle, tOrig].filter(Boolean);

  return candidates.some((c) => targets.some((t) => c === t || t.includes(c) || c.includes(t)));
}

function yearsCompatible(expectedYear: number, actualYear: number | null): boolean {
  if (!actualYear) {
    return true;
  }
  return Math.abs(expectedYear - actualYear) <= 1;
}

function pickBestTmdbMatch(
  candidate: GeneratedDossierCandidate,
  results: TmdbSearchItem[],
): TmdbSearchItem | null {
  if (results.length === 0) {
    return null;
  }

  const exactYearAndTitle = results.find(
    (r) =>
      r.releaseYear === candidate.releaseYear &&
      titlesMatch(candidate.title, candidate.originalTitle, r),
  );
  if (exactYearAndTitle) {
    return exactYearAndTitle;
  }

  const nearYearAndTitle = results.find(
    (r) =>
      yearsCompatible(candidate.releaseYear, r.releaseYear) &&
      titlesMatch(candidate.title, candidate.originalTitle, r),
  );
  if (nearYearAndTitle) {
    return nearYearAndTitle;
  }

  const exactYearFirst = results.find((r) => r.releaseYear === candidate.releaseYear);
  return exactYearFirst ?? null;
}

async function resolveCandidateOnTmdb(
  candidate: GeneratedDossierCandidate,
): Promise<TmdbMoviePreview | null> {
  const queries: string[] = [];
  if (candidate.originalTitle?.trim()) {
    queries.push(candidate.originalTitle.trim());
  }
  if (candidate.title.trim() && !queries.includes(candidate.title.trim())) {
    queries.push(candidate.title.trim());
  }

  for (const query of queries) {
    try {
      const results = await searchTmdbMovies(query);
      const match = pickBestTmdbMatch(candidate, results);
      if (match) {
        const details = await getTmdbMovieDetails(match.tmdbId);
        return details;
      }
    } catch {
      // Try next query or discard unverified candidate
    }
  }

  return null;
}

async function mapWithConcurrency<T, R>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let nextIndex = 0;

  async function runWorker(): Promise<void> {
    while (nextIndex < items.length) {
      const current = nextIndex;
      nextIndex += 1;
      results[current] = await worker(items[current]!);
    }
  }

  const workerCount = Math.min(limit, items.length);
  await Promise.all(Array.from({ length: workerCount }, () => runWorker()));
  return results;
}

function buildCatalogContext(movies: MovieDTO[]): CatalogTasteContext {
  const loved: string[] = [];
  const liked: string[] = [];
  const disliked: string[] = [];
  const wantToWatch: string[] = [];
  const tagCounts = new Map<string, number>();

  for (const movie of movies) {
    const label = movie.releaseYear ? `${movie.title} (${movie.releaseYear})` : movie.title;

    if (movie.status === 'want_to_watch') {
      if (wantToWatch.length < 20) wantToWatch.push(label);
    } else if (movie.rating === 'loved') {
      if (loved.length < 25) loved.push(label);
    } else if (movie.rating === 'liked') {
      if (liked.length < 20) liked.push(label);
    } else if (movie.rating === 'disliked') {
      if (disliked.length < 15) disliked.push(label);
    }

    for (const tag of movie.tags) {
      tagCounts.set(tag.name, (tagCounts.get(tag.name) ?? 0) + 1);
    }
  }

  const topTags = Array.from(tagCounts.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 12)
    .map(([name]) => name);

  return { loved, liked, disliked, wantToWatch, topTags };
}

export async function listDossiersByCurator(
  curatorId: string,
  limit: number = 10,
  profileId?: string,
): Promise<DossierDTO[]> {
  const validCuratorId = validateUuid(curatorId, 'ID do curador');
  await getCuratorById(validCuratorId);

  const sql = getSql();
  const safeLimit = Math.max(1, Math.min(30, Math.floor(limit)));
  const dossierRows = (profileId
    ? await sql.query(
        `SELECT *
         FROM curator_dossiers
         WHERE curator_id = $1 AND profile_id = $2
         ORDER BY created_at DESC
         LIMIT $3`,
        [validCuratorId, profileId, safeLimit],
      )
    : await sql.query(
        `SELECT *
         FROM curator_dossiers
         WHERE curator_id = $1
         ORDER BY created_at DESC
         LIMIT $2`,
        [validCuratorId, safeLimit],
      )) as DossierRow[];

  if (dossierRows.length === 0) {
    return [];
  }

  const dossierIds = dossierRows.map((row) => row.id);
  const itemRows = (await sql.query(
    `SELECT *
     FROM curator_dossier_items
     WHERE dossier_id = ANY($1::uuid[])
     ORDER BY dossier_id, position ASC`,
    [dossierIds],
  )) as DossierItemRow[];

  const itemsByDossierId = new Map<string, DossierItemDTO[]>();
  for (const row of itemRows) {
    const list = itemsByDossierId.get(row.dossier_id) ?? [];
    list.push(mapDossierItemRow(row));
    itemsByDossierId.set(row.dossier_id, list);
  }

  return dossierRows.map((row) => mapDossierRow(row, itemsByDossierId.get(row.id) ?? []));
}

export async function generateAndSaveDossier(params: {
  curatorId: unknown;
  moodNote?: unknown;
  parentDossierId?: unknown;
  profileId?: string;
}): Promise<DossierDTO> {
  const curatorId = validateUuid(params.curatorId, 'ID do curador');
  const curator = await getCuratorById(curatorId);
  const profileId = params.profileId;

  let moodNote: string | null = null;
  if (params.moodNote !== undefined && params.moodNote !== null) {
    if (typeof params.moodNote !== 'string') {
      throw new ValidationError('Nota editorial inválida.');
    }
    const trimmed = params.moodNote.trim();
    if (trimmed.length > MAX_MOOD_NOTE_LENGTH) {
      throw new ValidationError(`A nota editorial deve ter no máximo ${MAX_MOOD_NOTE_LENGTH} caracteres.`);
    }
    moodNote = trimmed.length > 0 ? trimmed : null;
  }

  let parentDossierId: string | null = null;
  if (params.parentDossierId !== undefined && params.parentDossierId !== null && params.parentDossierId !== '') {
    parentDossierId = validateUuid(params.parentDossierId, 'ID do dossiê anterior');
  }

  const sql = getSql();

  const [{ movies }, rawDismissals, rawRecentPicks] = await Promise.all([
    listMovies(profileId ? { profileId } : undefined),
    profileId
      ? sql.query(
          'SELECT tmdb_id, normalized_title, title FROM curator_dismissals WHERE profile_id = $1',
          [profileId],
        )
      : sql.query('SELECT tmdb_id, normalized_title, title FROM curator_dismissals'),
    profileId
      ? sql.query(
          `SELECT cdi.tmdb_id, cdi.title, cdi.release_year
           FROM curator_dossier_items cdi
           INNER JOIN curator_dossiers cd ON cd.id = cdi.dossier_id
           WHERE cd.curator_id = $1 AND cd.profile_id = $2
           ORDER BY cdi.created_at DESC
           LIMIT 30`,
          [curatorId, profileId],
        )
      : sql.query(
          `SELECT cdi.tmdb_id, cdi.title, cdi.release_year
           FROM curator_dossier_items cdi
           INNER JOIN curator_dossiers cd ON cd.id = cdi.dossier_id
           WHERE cd.curator_id = $1
           ORDER BY cdi.created_at DESC
           LIMIT 30`,
          [curatorId],
        ),
  ]);

  const dismissalRows = rawDismissals as unknown as DismissalRow[];
  const recentPickRows = rawRecentPicks as unknown as RecentPickRow[];

  const excludedTmdbIds = new Set<number>();
  const excludedTitles = new Set<string>();
  const exclusionLabels: string[] = [];

  for (const movie of movies) {
    if (movie.tmdbId !== null) {
      excludedTmdbIds.add(movie.tmdbId);
    }
    excludedTitles.add(normalizeMovieTitle(movie.title));
    if (movie.originalTitle) {
      excludedTitles.add(normalizeMovieTitle(movie.originalTitle));
    }
    if (exclusionLabels.length < 80) {
      exclusionLabels.push(movie.releaseYear ? `${movie.title} (${movie.releaseYear})` : movie.title);
    }
  }

  for (const dismissal of dismissalRows) {
    if (dismissal.tmdb_id !== null) {
      excludedTmdbIds.add(Number(dismissal.tmdb_id));
    }
    excludedTitles.add(dismissal.normalized_title);
    if (exclusionLabels.length < 110) {
      exclusionLabels.push(dismissal.title);
    }
  }

  const previousPickTmdbIds = new Set<number>();
  const previousPickTitles = new Set<string>();
  const previousPicks: string[] = [];

  for (const pick of recentPickRows) {
    previousPickTmdbIds.add(Number(pick.tmdb_id));
    previousPickTitles.add(normalizeMovieTitle(pick.title));
    if (previousPicks.length < 24) {
      previousPicks.push(pick.release_year ? `${pick.title} (${pick.release_year})` : pick.title);
    }
  }

  const catalogContext = buildCatalogContext(movies);

  const generated = await generateCuratorDossierCandidates({
    curator,
    catalogContext,
    exclusions: exclusionLabels,
    moodNote,
    previousPicks,
  });

  const resolvedList = await mapWithConcurrency(
    generated.candidates,
    TMDB_VERIFY_CONCURRENCY,
    async (candidate) => ({
      candidate,
      tmdb: await resolveCandidateOnTmdb(candidate),
    }),
  );

  const verified: VerifiedCandidate[] = [];
  const batchSeenTmdbIds = new Set<number>();
  const batchSeenTitles = new Set<string>();

  for (const entry of resolvedList) {
    if (verified.length >= TARGET_DOSSIER_ITEMS) {
      break;
    }

    const { candidate, tmdb } = entry;
    if (!tmdb) {
      continue;
    }

    const normTitle = normalizeMovieTitle(tmdb.title);
    const normOrig = tmdb.originalTitle ? normalizeMovieTitle(tmdb.originalTitle) : '';

    if (
      excludedTmdbIds.has(tmdb.tmdbId) ||
      excludedTitles.has(normTitle) ||
      (normOrig && excludedTitles.has(normOrig)) ||
      previousPickTmdbIds.has(tmdb.tmdbId) ||
      previousPickTitles.has(normTitle) ||
      batchSeenTmdbIds.has(tmdb.tmdbId) ||
      batchSeenTitles.has(normTitle)
    ) {
      continue;
    }

    batchSeenTmdbIds.add(tmdb.tmdbId);
    batchSeenTitles.add(normTitle);
    if (normOrig) {
      batchSeenTitles.add(normOrig);
    }

    verified.push({
      tmdb,
      rationale: candidate.rationale.trim(),
      affinityNote: candidate.affinityNote.trim(),
      intensityWarning: candidate.intensityWarning.trim(),
    });
  }

  if (verified.length === 0) {
    throw new AiCuratorError(
      'Não foi possível validar novas recomendações no TMDB para esta solicitação. Tente ajustar a nota ou pedir outra leva.',
    );
  }

  const insertedDossiers = (profileId
    ? await sql.query(
        `INSERT INTO curator_dossiers (curator_id, mood_note, parent_dossier_id, editorial_intro, model_used, profile_id)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING *`,
        [curatorId, moodNote, parentDossierId, generated.editorialIntro, generated.modelUsed, profileId],
      )
    : await sql.query(
        `INSERT INTO curator_dossiers (curator_id, mood_note, parent_dossier_id, editorial_intro, model_used)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING *`,
        [curatorId, moodNote, parentDossierId, generated.editorialIntro, generated.modelUsed],
      )) as DossierRow[];

  const dossierRow = insertedDossiers[0]!;
  const insertedItems: DossierItemDTO[] = [];

  for (let i = 0; i < verified.length; i += 1) {
    const item = verified[i]!;
    const rows = (await sql.query(
      `INSERT INTO curator_dossier_items (
         dossier_id, position, tmdb_id, title, original_title, director,
         release_year, overview, poster_url, original_language,
         rationale, affinity_note, intensity_warning
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
       RETURNING *`,
      [
        dossierRow.id,
        i + 1,
        item.tmdb.tmdbId,
        item.tmdb.title,
        item.tmdb.originalTitle,
        item.tmdb.director,
        item.tmdb.releaseYear,
        item.tmdb.overview,
        item.tmdb.posterUrl,
        item.tmdb.originalLanguage,
        item.rationale,
        item.affinityNote,
        item.intensityWarning,
      ],
    )) as DossierItemRow[];

    insertedItems.push(mapDossierItemRow(rows[0]!));
  }

  return mapDossierRow(dossierRow, insertedItems);
}

export async function addDossierItemToCatalog(
  itemId: string,
  profileId?: string,
): Promise<{
  item: DossierItemDTO;
  movie: MovieDTO;
  alreadyInCatalog: boolean;
}> {
  const validItemId = validateUuid(itemId, 'ID do item do dossiê');
  const sql = getSql();

  const itemRows = (await sql.query(
    'SELECT * FROM curator_dossier_items WHERE id = $1 LIMIT 1',
    [validItemId],
  )) as DossierItemRow[];
  const itemRow = itemRows[0];

  if (!itemRow) {
    throw new NotFoundError('Item do dossiê não encontrado.');
  }

  const dossierRows = (await sql.query(
    'SELECT * FROM curator_dossiers WHERE id = $1 LIMIT 1',
    [itemRow.dossier_id],
  )) as DossierRow[];
  const dossierRow = dossierRows[0];
  if (!dossierRow) {
    throw new NotFoundError('Dossiê não encontrado.');
  }

  const curator = await getCuratorById(dossierRow.curator_id);

  // Check if movie is already in catalog by tmdb_id
  const { movies: allMovies } = await listMovies(profileId ? { profileId } : undefined);
  const existingMovie = allMovies.find((m) => m.tmdbId === Number(itemRow.tmdb_id));

  if (existingMovie) {
    const updatedRows = (await sql.query(
      `UPDATE curator_dossier_items
       SET action_status = 'added',
           added_movie_id = $1
       WHERE id = $2
       RETURNING *`,
      [existingMovie.id, validItemId],
    )) as DossierItemRow[];

    return {
      item: mapDossierItemRow(updatedRows[0]!),
      movie: existingMovie,
      alreadyInCatalog: true,
    };
  }

  let createdMovie: MovieDTO;
  let alreadyInCatalog = false;

  try {
    createdMovie = await createMovieFromTmdb({
      tmdbId: Number(itemRow.tmdb_id),
      status: 'want_to_watch',
      tags: curator.affinityTags,
      profileId,
    });
  } catch (error) {
    if (error instanceof ConflictError) {
      const { movies: refreshed } = await listMovies(profileId ? { profileId } : undefined);
      const found = refreshed.find((m) => m.id === error.existingMovieId);
      if (!found) {
        throw error;
      }
      createdMovie = found;
      alreadyInCatalog = true;
    } else {
      throw error;
    }
  }

  const updatedRows = (await sql.query(
    `UPDATE curator_dossier_items
     SET action_status = 'added',
         added_movie_id = $1
     WHERE id = $2
     RETURNING *`,
    [createdMovie.id, validItemId],
  )) as DossierItemRow[];

  return {
    item: mapDossierItemRow(updatedRows[0]!),
    movie: createdMovie,
    alreadyInCatalog,
  };
}

export async function dismissDossierItem(
  itemId: string,
  profileId?: string,
): Promise<DossierItemDTO> {
  const validItemId = validateUuid(itemId, 'ID do item do dossiê');
  const sql = getSql();

  const itemRows = (await sql.query(
    'SELECT * FROM curator_dossier_items WHERE id = $1 LIMIT 1',
    [validItemId],
  )) as DossierItemRow[];
  const itemRow = itemRows[0];

  if (!itemRow) {
    throw new NotFoundError('Item do dossiê não encontrado.');
  }

  const dossierRows = (await sql.query(
    'SELECT curator_id FROM curator_dossiers WHERE id = $1 LIMIT 1',
    [itemRow.dossier_id],
  )) as { curator_id: string }[];
  const curatorId = dossierRows[0]?.curator_id ?? null;

  if (profileId) {
    await sql.query(
      `INSERT INTO curator_dismissals (tmdb_id, normalized_title, title, curator_id, profile_id)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (profile_id, tmdb_id) WHERE tmdb_id IS NOT NULL DO NOTHING`,
      [Number(itemRow.tmdb_id), normalizeMovieTitle(itemRow.title), itemRow.title, curatorId, profileId],
    );
  } else {
    await sql.query(
      `INSERT INTO curator_dismissals (tmdb_id, normalized_title, title, curator_id)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (tmdb_id) DO NOTHING`,
      [Number(itemRow.tmdb_id), normalizeMovieTitle(itemRow.title), itemRow.title, curatorId],
    );
  }

  const updatedRows = (await sql.query(
    `UPDATE curator_dossier_items
     SET action_status = 'dismissed'
     WHERE id = $1
     RETURNING *`,
    [validItemId],
  )) as DossierItemRow[];

  return mapDossierItemRow(updatedRows[0]!);
}
