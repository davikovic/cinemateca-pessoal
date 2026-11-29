import 'server-only';
import { randomInt } from 'node:crypto';
import { getSql } from './db';
import { normalizeTagList, slugifyTag, TagValidationError, type NormalizedTag } from './tags';
import { getTmdbMovieDetails } from './tmdb';
import type {
  DrawResponseDTO,
  MovieDTO,
  MovieRating,
  MovieSource,
  MovieStatus,
  ProfileMovieRatingSummaryDTO,
  TagCountDTO,
  TagDTO,
} from './types';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_PG_INT = 2_147_483_647;

export class ValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ValidationError';
  }
}

export class NotFoundError extends Error {
  constructor(message = 'Filme não encontrado.') {
    super(message);
    this.name = 'NotFoundError';
  }
}

export class ConflictError extends Error {
  existingMovieId: string;

  constructor(message: string, existingMovieId: string) {
    super(message);
    this.name = 'ConflictError';
    this.existingMovieId = existingMovieId;
  }
}

interface MovieRow {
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
  watched_at: string | Date | null;
  created_at: string | Date;
  updated_at: string | Date;
}

interface MovieTagRow {
  movie_id: string;
  id: string;
  name: string;
  slug: string;
}

function toIsoString(value: string | Date): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function toNullableIsoString(value: string | Date | null): string | null {
  if (value === null || value === undefined) {
    return null;
  }
  return toIsoString(value);
}

function mapMovieRow(row: MovieRow, tags: TagDTO[]): MovieDTO {
  return {
    id: row.id,
    tmdbId: row.tmdb_id,
    source: row.source,
    title: row.title,
    originalTitle: row.original_title,
    director: row.director,
    releaseYear: row.release_year,
    overview: row.overview,
    posterUrl: row.poster_url,
    originalLanguage: row.original_language,
    status: row.status,
    rating: row.rating,
    tags,
    watchedAt: toNullableIsoString(row.watched_at),
    createdAt: toIsoString(row.created_at),
    updatedAt: toIsoString(row.updated_at),
  };
}

export function validateUuid(value: unknown, fieldName = 'ID'): string {
  if (typeof value !== 'string' || !UUID_REGEX.test(value.trim())) {
    throw new ValidationError(`${fieldName} inválido.`);
  }
  return value.trim();
}

export function validateTitle(value: unknown): string {
  if (typeof value !== 'string') {
    throw new ValidationError('O título é obrigatório.');
  }
  const trimmed = value.trim();
  if (trimmed.length === 0) {
    throw new ValidationError('O título é obrigatório.');
  }
  if (trimmed.length > 300) {
    throw new ValidationError('O título deve ter no máximo 300 caracteres.');
  }
  return trimmed;
}

export function validateOptionalText(
  value: unknown,
  maxLength: number,
  fieldLabel: string,
): string | null {
  if (value === undefined || value === null) {
    return null;
  }
  if (typeof value !== 'string') {
    throw new ValidationError(`${fieldLabel} inválido.`);
  }
  const trimmed = value.trim();
  if (trimmed.length === 0) {
    return null;
  }
  if (trimmed.length > maxLength) {
    throw new ValidationError(`${fieldLabel} deve ter no máximo ${maxLength} caracteres.`);
  }
  return trimmed;
}

export function validateReleaseYear(value: unknown): number | null {
  if (value === undefined || value === null || value === '') {
    return null;
  }
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1888 || value > 2100) {
    throw new ValidationError('Ano de lançamento inválido (1888–2100).');
  }
  return value;
}

export function validatePosterUrl(value: unknown): string | null {
  if (value === undefined || value === null) {
    return null;
  }
  if (typeof value !== 'string') {
    throw new ValidationError('URL do pôster inválida.');
  }
  const trimmed = value.trim();
  if (trimmed.length === 0) {
    return null;
  }
  if (trimmed.length > 2048) {
    throw new ValidationError('URL do pôster muito longa.');
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new ValidationError('URL do pôster inválida.');
  }

  if (parsed.protocol !== 'https:') {
    throw new ValidationError('A URL do pôster deve usar protocolo https://.');
  }

  return trimmed;
}

export function validateStatus(value: unknown): MovieStatus {
  if (value === undefined || value === null) {
    return 'want_to_watch';
  }
  if (value !== 'want_to_watch' && value !== 'watched') {
    throw new ValidationError('Status inválido.');
  }
  return value;
}

export function validateRating(value: unknown, status: MovieStatus): MovieRating | null {
  if (value === undefined || value === null || value === '') {
    return null;
  }
  if (value !== 'disliked' && value !== 'liked' && value !== 'loved') {
    throw new ValidationError('Avaliação inválida.');
  }
  if (status !== 'watched') {
    throw new ValidationError('Avaliação só pode ser definida para filmes assistidos.');
  }
  return value;
}

function escapeLikePattern(input: string): string {
  return input.replace(/[\\%_]/g, '\\$&');
}

interface OtherProfileRatingRow {
  movie_id: string;
  profile_id: string;
  name: string;
  monogram: string;
  status: MovieStatus;
  rating: MovieRating | null;
}

async function attachTagsToMovies(
  rows: MovieRow[],
  profileId?: string,
): Promise<MovieDTO[]> {
  if (rows.length === 0) {
    return [];
  }

  const sql = getSql();
  const movieIds = rows.map((row) => row.id);
  const tagRowsPromise = sql.query(
    `SELECT mt.movie_id, t.id, t.name, t.slug
     FROM movie_tags mt
     INNER JOIN tags t ON t.id = mt.tag_id
     WHERE mt.movie_id = ANY($1::uuid[])
     ORDER BY mt.created_at ASC, t.name ASC`,
    [movieIds],
  );

  const otherProfilesPromise = profileId
    ? sql.query(
        `SELECT pm.movie_id, p.id AS profile_id, p.name, p.monogram, pm.status, pm.rating
         FROM profile_movies pm
         INNER JOIN profiles p ON p.id = pm.profile_id
         WHERE pm.movie_id = ANY($1::uuid[]) AND pm.profile_id <> $2
         ORDER BY p.is_default DESC, p.created_at ASC`,
        [movieIds, profileId],
      )
    : Promise.resolve([]);

  const [rawTagRows, rawOtherRows] = await Promise.all([tagRowsPromise, otherProfilesPromise]);
  const tagRows = rawTagRows as MovieTagRow[];
  const otherRows = rawOtherRows as OtherProfileRatingRow[];

  const tagsByMovieId = new Map<string, TagDTO[]>();
  for (const row of tagRows) {
    const existing = tagsByMovieId.get(row.movie_id) ?? [];
    existing.push({
      id: row.id,
      name: row.name,
      slug: row.slug,
    });
    tagsByMovieId.set(row.movie_id, existing);
  }

  const otherByMovieId = new Map<string, ProfileMovieRatingSummaryDTO[]>();
  for (const row of otherRows) {
    const existing = otherByMovieId.get(row.movie_id) ?? [];
    existing.push({
      profileId: row.profile_id,
      name: row.name,
      monogram: row.monogram,
      status: row.status,
      rating: row.rating,
    });
    otherByMovieId.set(row.movie_id, existing);
  }

  return rows.map((row) => {
    const dto = mapMovieRow(row, tagsByMovieId.get(row.id) ?? []);
    if (profileId) {
      dto.otherProfiles = otherByMovieId.get(row.id) ?? [];
    }
    return dto;
  });
}

async function getMovieById(id: string, profileId?: string): Promise<MovieDTO> {
  const sql = getSql();
  const rows = (profileId
    ? await sql.query(
        `SELECT
           m.id, m.tmdb_id, m.source, m.title, m.original_title, m.director,
           m.release_year, m.overview, m.poster_url, m.original_language,
           COALESCE(pm.status, 'want_to_watch') AS status,
           pm.rating AS rating,
           pm.watched_at AS watched_at,
           m.created_at,
           m.updated_at
         FROM movies m
         LEFT JOIN profile_movies pm ON pm.movie_id = m.id AND pm.profile_id = $2
         WHERE m.id = $1
         LIMIT 1`,
        [id, profileId],
      )
    : await sql.query('SELECT * FROM movies WHERE id = $1 LIMIT 1', [id])) as MovieRow[];
  const row = rows[0];
  if (!row) {
    throw new NotFoundError();
  }
  const [movie] = await attachTagsToMovies([row], profileId);
  return movie!;
}

async function syncMovieTags(movieId: string, tags: NormalizedTag[]): Promise<void> {
  const sql = getSql();

  if (tags.length === 0) {
    await sql.query('DELETE FROM movie_tags WHERE movie_id = $1', [movieId]);
    return;
  }

  const names = tags.map((tag) => tag.name);
  const slugs = tags.map((tag) => tag.slug);

  const upsertedTags = (await sql.query(
    `INSERT INTO tags (name, slug)
     SELECT u.name, u.slug
     FROM unnest($1::text[], $2::text[]) AS u(name, slug)
     ON CONFLICT (slug) DO UPDATE SET slug = EXCLUDED.slug
     RETURNING id`,
    [names, slugs],
  )) as { id: string }[];

  const tagIds = upsertedTags.map((row) => row.id);

  await sql.transaction([
    sql`DELETE FROM movie_tags WHERE movie_id = ${movieId}`,
    ...tagIds.map(
      (tagId) =>
        sql`INSERT INTO movie_tags (movie_id, tag_id) VALUES (${movieId}, ${tagId}) ON CONFLICT (movie_id, tag_id) DO NOTHING`,
    ),
  ]);
}

export async function listMovies(filters?: {
  status?: string | null;
  tag?: string | null;
  q?: string | null;
  profileId?: string;
}): Promise<{ movies: MovieDTO[]; tags: TagCountDTO[] }> {
  const sql = getSql();
  const conditions: string[] = [];
  const params: unknown[] = [];
  const profileId = filters?.profileId;

  let joinClause = '';
  let selectClause = 'm.*';
  if (profileId) {
    params.push(profileId);
    joinClause = `LEFT JOIN profile_movies pm ON pm.movie_id = m.id AND pm.profile_id = $${params.length}`;
    selectClause = `m.id, m.tmdb_id, m.source, m.title, m.original_title, m.director,
      m.release_year, m.overview, m.poster_url, m.original_language,
      COALESCE(pm.status, 'want_to_watch') AS status,
      pm.rating AS rating,
      pm.watched_at AS watched_at,
      m.created_at,
      m.updated_at`;
  }

  const rawStatus = filters?.status?.trim();
  if (rawStatus && rawStatus !== 'all') {
    const status = validateStatus(rawStatus);
    params.push(status);
    conditions.push(
      profileId
        ? `COALESCE(pm.status, 'want_to_watch') = $${params.length}`
        : `m.status = $${params.length}`,
    );
  }

  const rawTag = filters?.tag?.trim();
  if (rawTag) {
    const tagSlug = slugifyTag(rawTag);
    params.push(tagSlug);
    conditions.push(
      `EXISTS (
        SELECT 1
        FROM movie_tags mt
        INNER JOIN tags t ON t.id = mt.tag_id
        WHERE mt.movie_id = m.id AND t.slug = $${params.length}
      )`,
    );
  }

  const rawSearch = filters?.q?.trim();
  if (rawSearch) {
    const pattern = `%${escapeLikePattern(rawSearch)}%`;
    params.push(pattern);
    const placeholder = `$${params.length}`;
    conditions.push(
      `(m.title ILIKE ${placeholder} ESCAPE '\\'
        OR COALESCE(m.original_title, '') ILIKE ${placeholder} ESCAPE '\\'
        OR COALESCE(m.director, '') ILIKE ${placeholder} ESCAPE '\\')`,
    );
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const moviesQuery = `SELECT ${selectClause} FROM movies m ${joinClause} ${whereClause} ORDER BY m.created_at DESC`;

  const [rawMovieRows, rawTagCountRows] = await Promise.all([
    sql.query(moviesQuery, params),
    sql.query(
      `SELECT t.id, t.name, t.slug, COUNT(mt.movie_id)::int AS count
       FROM tags t
       INNER JOIN movie_tags mt ON mt.tag_id = t.id
       GROUP BY t.id, t.name, t.slug
       ORDER BY count DESC, t.name ASC`,
    ),
  ]);

  const movieRows = rawMovieRows as MovieRow[];
  const tagCountRows = rawTagCountRows as TagCountDTO[];

  const movies = await attachTagsToMovies(movieRows, profileId);

  return {
    movies,
    tags: tagCountRows,
  };
}

export async function createMovieFromTmdb(input: {
  tmdbId: unknown;
  status?: unknown;
  rating?: unknown;
  tags?: unknown;
  profileId?: string;
}): Promise<MovieDTO> {
  if (
    typeof input.tmdbId !== 'number' ||
    !Number.isInteger(input.tmdbId) ||
    input.tmdbId <= 0 ||
    input.tmdbId > MAX_PG_INT
  ) {
    throw new ValidationError('tmdbId inválido.');
  }

  const status = validateStatus(input.status);
  const rating = validateRating(input.rating, status);
  const tags = normalizeTagList(input.tags);

  const sql = getSql();
  const existingRows = (await sql.query(
    'SELECT id FROM movies WHERE tmdb_id = $1 LIMIT 1',
    [input.tmdbId],
  )) as { id: string }[];

  if (existingRows[0]) {
    throw new ConflictError('Este filme já está no acervo.', existingRows[0].id);
  }

  const details = await getTmdbMovieDetails(input.tmdbId);
  const watchedAt = status === 'watched' ? new Date().toISOString() : null;

  let insertedId: string;
  try {
    const insertedRows = (await sql.query(
      `INSERT INTO movies (
         tmdb_id, source, title, original_title, director, release_year,
         overview, poster_url, original_language, status, rating, watched_at
       )
       VALUES ($1, 'tmdb', $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
       RETURNING id`,
      [
        details.tmdbId,
        details.title,
        details.originalTitle,
        details.director,
        details.releaseYear,
        details.overview,
        details.posterUrl,
        details.originalLanguage,
        status,
        rating,
        watchedAt,
      ],
    )) as { id: string }[];

    insertedId = insertedRows[0]!.id;
  } catch (error) {
    const pgCode =
      typeof error === 'object' && error !== null && 'code' in error
        ? String((error as { code: unknown }).code)
        : null;

    if (pgCode === '23505') {
      const duplicate = (await sql.query(
        'SELECT id FROM movies WHERE tmdb_id = $1 LIMIT 1',
        [input.tmdbId],
      )) as { id: string }[];
      throw new ConflictError(
        'Este filme já está no acervo.',
        duplicate[0]?.id ?? '',
      );
    }
    throw error;
  }

  if (tags.length > 0) {
    await syncMovieTags(insertedId, tags);
  }

  if (input.profileId) {
    await sql.query(
      `INSERT INTO profile_movies (profile_id, movie_id, status, rating, watched_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, NOW())
       ON CONFLICT (profile_id, movie_id) DO UPDATE
       SET status = EXCLUDED.status,
           rating = EXCLUDED.rating,
           watched_at = EXCLUDED.watched_at,
           updated_at = NOW()`,
      [input.profileId, insertedId, status, rating, watchedAt],
    );
  }

  return getMovieById(insertedId, input.profileId);
}

export async function createManualMovie(input: {
  title: unknown;
  director?: unknown;
  releaseYear?: unknown;
  overview?: unknown;
  posterUrl?: unknown;
  status?: unknown;
  rating?: unknown;
  tags?: unknown;
  profileId?: string;
}): Promise<MovieDTO> {
  const title = validateTitle(input.title);
  const director = validateOptionalText(input.director, 300, 'Diretor');
  const releaseYear = validateReleaseYear(input.releaseYear);
  const overview = validateOptionalText(input.overview, 5000, 'Sinopse');
  const posterUrl = validatePosterUrl(input.posterUrl);
  const status = validateStatus(input.status);
  const rating = validateRating(input.rating, status);
  const tags = normalizeTagList(input.tags);

  const sql = getSql();
  const watchedAt = status === 'watched' ? new Date().toISOString() : null;

  const insertedRows = (await sql.query(
    `INSERT INTO movies (
       tmdb_id, source, title, original_title, director, release_year,
       overview, poster_url, original_language, status, rating, watched_at
     )
     VALUES (NULL, 'manual', $1, NULL, $2, $3, $4, $5, NULL, $6, $7, $8)
     RETURNING id`,
    [title, director, releaseYear, overview, posterUrl, status, rating, watchedAt],
  )) as { id: string }[];

  const insertedId = insertedRows[0]!.id;

  if (tags.length > 0) {
    await syncMovieTags(insertedId, tags);
  }

  if (input.profileId) {
    await sql.query(
      `INSERT INTO profile_movies (profile_id, movie_id, status, rating, watched_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, NOW())
       ON CONFLICT (profile_id, movie_id) DO UPDATE
       SET status = EXCLUDED.status,
           rating = EXCLUDED.rating,
           watched_at = EXCLUDED.watched_at,
           updated_at = NOW()`,
      [input.profileId, insertedId, status, rating, watchedAt],
    );
  }

  return getMovieById(insertedId, input.profileId);
}

export async function updateMovie(
  id: string,
  patch: {
    status?: unknown;
    rating?: unknown;
    tags?: unknown;
    title?: unknown;
    director?: unknown;
    releaseYear?: unknown;
    overview?: unknown;
    posterUrl?: unknown;
    profileId?: string;
  },
): Promise<MovieDTO> {
  const movieId = validateUuid(id);
  const sql = getSql();
  const profileId = patch.profileId;

  const existingRows = (profileId
    ? await sql.query(
        `SELECT
           m.id, m.tmdb_id, m.source, m.title, m.original_title, m.director,
           m.release_year, m.overview, m.poster_url, m.original_language,
           COALESCE(pm.status, 'want_to_watch') AS status,
           pm.rating AS rating,
           pm.watched_at AS watched_at,
           m.created_at,
           m.updated_at
         FROM movies m
         LEFT JOIN profile_movies pm ON pm.movie_id = m.id AND pm.profile_id = $2
         WHERE m.id = $1
         LIMIT 1`,
        [movieId, profileId],
      )
    : await sql.query('SELECT * FROM movies WHERE id = $1 LIMIT 1', [movieId])) as MovieRow[];
  const existing = existingRows[0];

  if (!existing) {
    throw new NotFoundError();
  }

  const nextTitle = patch.title !== undefined ? validateTitle(patch.title) : existing.title;
  const nextDirector =
    patch.director !== undefined
      ? validateOptionalText(patch.director, 300, 'Diretor')
      : existing.director;
  const nextReleaseYear =
    patch.releaseYear !== undefined
      ? validateReleaseYear(patch.releaseYear)
      : existing.release_year;
  const nextOverview =
    patch.overview !== undefined
      ? validateOptionalText(patch.overview, 5000, 'Sinopse')
      : existing.overview;
  const nextPosterUrl =
    patch.posterUrl !== undefined
      ? validatePosterUrl(patch.posterUrl)
      : existing.poster_url;

  const nextStatus =
    patch.status !== undefined ? validateStatus(patch.status) : existing.status;

  let nextRating: MovieRating | null;
  let nextWatchedAt: string | null;

  if (nextStatus === 'want_to_watch') {
    if (patch.rating !== undefined && patch.rating !== null && patch.rating !== '') {
      throw new ValidationError('Avaliação só pode ser definida para filmes assistidos.');
    }
    nextRating = null;
    nextWatchedAt = null;
  } else {
    nextRating =
      patch.rating !== undefined
        ? validateRating(patch.rating, 'watched')
        : existing.rating;
    nextWatchedAt = existing.watched_at
      ? toIsoString(existing.watched_at)
      : new Date().toISOString();
  }

  const nextTags = patch.tags !== undefined ? normalizeTagList(patch.tags) : undefined;

  if (profileId) {
    await sql.query(
      `UPDATE movies
       SET title = $1,
           director = $2,
           release_year = $3,
           overview = $4,
           poster_url = $5,
           updated_at = NOW()
       WHERE id = $6`,
      [
        nextTitle,
        nextDirector,
        nextReleaseYear,
        nextOverview,
        nextPosterUrl,
        movieId,
      ],
    );

    await sql.query(
      `INSERT INTO profile_movies (profile_id, movie_id, status, rating, watched_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, NOW())
       ON CONFLICT (profile_id, movie_id) DO UPDATE
       SET status = EXCLUDED.status,
           rating = EXCLUDED.rating,
           watched_at = EXCLUDED.watched_at,
           updated_at = NOW()`,
      [profileId, movieId, nextStatus, nextRating, nextWatchedAt],
    );
  } else {
    await sql.query(
      `UPDATE movies
       SET title = $1,
           director = $2,
           release_year = $3,
           overview = $4,
           poster_url = $5,
           status = $6,
           rating = $7,
           watched_at = $8,
           updated_at = NOW()
       WHERE id = $9`,
      [
        nextTitle,
        nextDirector,
        nextReleaseYear,
        nextOverview,
        nextPosterUrl,
        nextStatus,
        nextRating,
        nextWatchedAt,
        movieId,
      ],
    );
  }

  if (nextTags !== undefined) {
    await syncMovieTags(movieId, nextTags);
  }

  return getMovieById(movieId, profileId);
}

export async function deleteMovie(id: string): Promise<void> {
  const movieId = validateUuid(id);
  const sql = getSql();
  const deletedRows = (await sql.query(
    'DELETE FROM movies WHERE id = $1 RETURNING id',
    [movieId],
  )) as { id: string }[];

  if (deletedRows.length === 0) {
    throw new NotFoundError();
  }
}

export async function drawMovie(options?: {
  tag?: string | null;
  excludeId?: string | null;
  profileId?: string;
}): Promise<DrawResponseDTO> {
  const rawTag = options?.tag?.trim() ?? '';
  const filterTag = rawTag ? slugifyTag(rawTag) : null;
  const profileId = options?.profileId;

  const rawExcludeId = options?.excludeId?.trim() ?? '';
  const excludeId = rawExcludeId ? validateUuid(rawExcludeId, 'excludeId') : null;

  const sql = getSql();
  const candidateRows = (profileId
    ? filterTag
      ? await sql.query(
          `SELECT m.id
           FROM movies m
           INNER JOIN movie_tags mt ON mt.movie_id = m.id
           INNER JOIN tags t ON t.id = mt.tag_id
           LEFT JOIN profile_movies pm ON pm.movie_id = m.id AND pm.profile_id = $2
           WHERE COALESCE(pm.status, 'want_to_watch') = 'want_to_watch' AND t.slug = $1`,
          [filterTag, profileId],
        )
      : await sql.query(
          `SELECT m.id
           FROM movies m
           LEFT JOIN profile_movies pm ON pm.movie_id = m.id AND pm.profile_id = $1
           WHERE COALESCE(pm.status, 'want_to_watch') = 'want_to_watch'`,
          [profileId],
        )
    : filterTag
      ? await sql.query(
          `SELECT m.id
           FROM movies m
           INNER JOIN movie_tags mt ON mt.movie_id = m.id
           INNER JOIN tags t ON t.id = mt.tag_id
           WHERE m.status = 'want_to_watch' AND t.slug = $1`,
          [filterTag],
        )
      : await sql.query(
          `SELECT m.id
           FROM movies m
           WHERE m.status = 'want_to_watch'`,
        )) as { id: string }[];

  const candidateIds = candidateRows.map((row) => row.id);
  const totalCandidates = candidateIds.length;

  if (totalCandidates === 0) {
    return {
      movie: null,
      totalCandidates: 0,
      filterTag,
      reason: filterTag ? 'NO_MATCH_FOR_TAG' : 'EMPTY_WATCHLIST',
    };
  }

  const pool =
    excludeId && totalCandidates > 1
      ? candidateIds.filter((id) => id !== excludeId)
      : candidateIds;

  const chosenId = pool[randomInt(0, pool.length)]!;
  const movie = await getMovieById(chosenId, profileId);

  return {
    movie,
    totalCandidates,
    filterTag,
  };
}

export function isValidationError(error: unknown): boolean {
  return error instanceof ValidationError || error instanceof TagValidationError;
}
