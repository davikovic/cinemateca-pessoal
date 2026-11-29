import 'server-only';
import { getSql } from './db';
import { NotFoundError, validateUuid, ValidationError } from './movies';
import type {
  MovieDTO,
  MovieListDetailDTO,
  MovieListSummaryDTO,
  MovieRating,
  MovieSource,
  MovieStatus,
  TagDTO,
} from './types';

const MAX_LIST_TITLE_LENGTH = 100;
const MAX_LIST_DESCRIPTION_LENGTH = 500;

export class ForbiddenListError extends Error {
  constructor(message = 'Apenas o perfil criador pode alterar esta lista.') {
    super(message);
    this.name = 'ForbiddenListError';
  }
}

interface ListSummaryRow {
  id: string;
  profile_id: string;
  owner_name: string;
  owner_monogram: string;
  title: string;
  description: string;
  is_shared: boolean;
  movie_count: number;
  preview_posters: (string | null)[] | null;
  contains_movie?: boolean;
  created_at: string | Date;
  updated_at: string | Date;
}

interface ListItemMovieRow {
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

function validateListTitle(raw: unknown): string {
  if (typeof raw !== 'string') {
    throw new ValidationError('O título da lista é obrigatório.');
  }
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    throw new ValidationError('O título da lista é obrigatório.');
  }
  if (trimmed.length > MAX_LIST_TITLE_LENGTH) {
    throw new ValidationError(`O título deve ter no máximo ${MAX_LIST_TITLE_LENGTH} caracteres.`);
  }
  return trimmed;
}

function validateListDescription(raw: unknown): string {
  if (raw === undefined || raw === null) {
    return '';
  }
  if (typeof raw !== 'string') {
    throw new ValidationError('Descrição inválida.');
  }
  const trimmed = raw.trim();
  if (trimmed.length > MAX_LIST_DESCRIPTION_LENGTH) {
    throw new ValidationError(
      `A descrição deve ter no máximo ${MAX_LIST_DESCRIPTION_LENGTH} caracteres.`,
    );
  }
  return trimmed;
}

function mapListSummaryRow(row: ListSummaryRow, viewerProfileId: string): MovieListSummaryDTO {
  const dto: MovieListSummaryDTO = {
    id: row.id,
    profileId: row.profile_id,
    ownerName: row.owner_name,
    ownerMonogram: row.owner_monogram,
    isOwner: row.profile_id === viewerProfileId,
    title: row.title,
    description: row.description,
    isShared: Boolean(row.is_shared),
    movieCount: Number(row.movie_count ?? 0),
    previewPosters: Array.isArray(row.preview_posters) ? row.preview_posters.slice(0, 4) : [],
    createdAt: toIsoString(row.created_at),
    updatedAt: toIsoString(row.updated_at),
  };

  if (typeof row.contains_movie === 'boolean') {
    dto.containsMovie = row.contains_movie;
  }

  return dto;
}

export async function listMovieLists(
  profileId: string,
  options?: { movieId?: string | null; onlyOwned?: boolean },
): Promise<MovieListSummaryDTO[]> {
  const validProfileId = validateUuid(profileId, 'ID do perfil');
  const movieId = options?.movieId ? validateUuid(options.movieId, 'ID do filme') : null;
  const onlyOwned = Boolean(options?.onlyOwned);
  const sql = getSql();

  const whereClause = onlyOwned
    ? 'l.profile_id = $1'
    : '(l.profile_id = $1 OR l.is_shared = TRUE)';

  const params: unknown[] = movieId ? [validProfileId, movieId] : [validProfileId];
  const containsSelect = movieId
    ? `, EXISTS (SELECT 1 FROM movie_list_items mli2 WHERE mli2.list_id = l.id AND mli2.movie_id = $2) AS contains_movie`
    : '';

  const rows = (await sql.query(
    `SELECT
       l.id,
       l.profile_id,
       p.name AS owner_name,
       p.monogram AS owner_monogram,
       l.title,
       l.description,
       l.is_shared,
       l.created_at,
       l.updated_at,
       COUNT(mli.movie_id)::int AS movie_count,
       COALESCE(
         (
           SELECT ARRAY_AGG(m.poster_url ORDER BY mli_p.position ASC)
           FROM (
             SELECT movie_id, position
             FROM movie_list_items
             WHERE list_id = l.id
             ORDER BY position ASC
             LIMIT 4
           ) mli_p
           INNER JOIN movies m ON m.id = mli_p.movie_id
         ),
         '{}'::text[]
       ) AS preview_posters
       ${containsSelect}
     FROM movie_lists l
     INNER JOIN profiles p ON p.id = l.profile_id
     LEFT JOIN movie_list_items mli ON mli.list_id = l.id
     WHERE ${whereClause}
     GROUP BY l.id, p.name, p.monogram
     ORDER BY (l.profile_id = $1) DESC, l.updated_at DESC, l.created_at DESC`,
    params,
  )) as ListSummaryRow[];

  return rows.map((row) => mapListSummaryRow(row, validProfileId));
}

export async function getMovieListDetail(
  listId: string,
  profileId: string,
): Promise<MovieListDetailDTO> {
  const validListId = validateUuid(listId, 'ID da lista');
  const validProfileId = validateUuid(profileId, 'ID do perfil');
  const sql = getSql();

  const summaryRows = (await sql.query(
    `SELECT
       l.id,
       l.profile_id,
       p.name AS owner_name,
       p.monogram AS owner_monogram,
       l.title,
       l.description,
       l.is_shared,
       l.created_at,
       l.updated_at,
       COUNT(mli.movie_id)::int AS movie_count,
       '{}'::text[] AS preview_posters
     FROM movie_lists l
     INNER JOIN profiles p ON p.id = l.profile_id
     LEFT JOIN movie_list_items mli ON mli.list_id = l.id
     WHERE l.id = $1
     GROUP BY l.id, p.name, p.monogram
     LIMIT 1`,
    [validListId],
  )) as ListSummaryRow[];

  const summaryRow = summaryRows[0];
  if (!summaryRow) {
    throw new NotFoundError('Lista não encontrada.');
  }
  if (summaryRow.profile_id !== validProfileId && !summaryRow.is_shared) {
    throw new NotFoundError('Lista não encontrada.');
  }

  const movieRows = (await sql.query(
    `SELECT
       m.id,
       m.tmdb_id,
       m.source,
       m.title,
       m.original_title,
       m.director,
       m.release_year,
       m.overview,
       m.poster_url,
       m.original_language,
       COALESCE(pm.status, 'want_to_watch') AS status,
       pm.rating AS rating,
       pm.watched_at AS watched_at,
       m.created_at,
       m.updated_at
     FROM movie_list_items mli
     INNER JOIN movies m ON m.id = mli.movie_id
     LEFT JOIN profile_movies pm ON pm.movie_id = m.id AND pm.profile_id = $2
     WHERE mli.list_id = $1
     ORDER BY mli.position ASC`,
    [validListId, validProfileId],
  )) as ListItemMovieRow[];

  const movieIds = movieRows.map((m) => m.id);
  const tagsByMovieId = new Map<string, TagDTO[]>();
  if (movieIds.length > 0) {
    const tagRows = (await sql.query(
      `SELECT mt.movie_id, t.id, t.name, t.slug
       FROM movie_tags mt
       INNER JOIN tags t ON t.id = mt.tag_id
       WHERE mt.movie_id = ANY($1::uuid[])
       ORDER BY mt.created_at ASC, t.name ASC`,
      [movieIds],
    )) as MovieTagRow[];

    for (const row of tagRows) {
      const existing = tagsByMovieId.get(row.movie_id) ?? [];
      existing.push({ id: row.id, name: row.name, slug: row.slug });
      tagsByMovieId.set(row.movie_id, existing);
    }
  }

  const movies: MovieDTO[] = movieRows.map((row) => ({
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
    tags: tagsByMovieId.get(row.id) ?? [],
    watchedAt: row.watched_at ? toIsoString(row.watched_at) : null,
    createdAt: toIsoString(row.created_at),
    updatedAt: toIsoString(row.updated_at),
  }));

  return {
    ...mapListSummaryRow(summaryRow, validProfileId),
    previewPosters: movies.slice(0, 4).map((m) => m.posterUrl),
    movies,
  };
}

async function assertListOwner(listId: string, profileId: string): Promise<void> {
  const sql = getSql();
  const rows = (await sql.query(
    'SELECT profile_id FROM movie_lists WHERE id = $1 LIMIT 1',
    [listId],
  )) as { profile_id: string }[];

  if (!rows[0]) {
    throw new NotFoundError('Lista não encontrada.');
  }
  if (rows[0].profile_id !== profileId) {
    throw new ForbiddenListError();
  }
}

export async function createMovieList(
  profileId: string,
  input: { title: unknown; description?: unknown; isShared?: unknown },
): Promise<MovieListSummaryDTO> {
  const validProfileId = validateUuid(profileId, 'ID do perfil');
  const title = validateListTitle(input.title);
  const description = validateListDescription(input.description);
  const isShared = Boolean(input.isShared);
  const sql = getSql();

  const rows = (await sql.query(
    `INSERT INTO movie_lists (profile_id, title, description, is_shared)
     VALUES ($1, $2, $3, $4)
     RETURNING id`,
    [validProfileId, title, description, isShared],
  )) as { id: string }[];

  const created = await getMovieListDetail(rows[0]!.id, validProfileId);
  return {
    id: created.id,
    profileId: created.profileId,
    ownerName: created.ownerName,
    ownerMonogram: created.ownerMonogram,
    isOwner: created.isOwner,
    title: created.title,
    description: created.description,
    isShared: created.isShared,
    movieCount: created.movieCount,
    previewPosters: created.previewPosters,
    createdAt: created.createdAt,
    updatedAt: created.updatedAt,
  };
}

export async function updateMovieList(
  listId: string,
  profileId: string,
  patch: { title?: unknown; description?: unknown; isShared?: unknown },
): Promise<MovieListSummaryDTO> {
  const validListId = validateUuid(listId, 'ID da lista');
  const validProfileId = validateUuid(profileId, 'ID do perfil');
  await assertListOwner(validListId, validProfileId);

  const sql = getSql();
  const existingRows = (await sql.query(
    'SELECT title, description, is_shared FROM movie_lists WHERE id = $1 LIMIT 1',
    [validListId],
  )) as { title: string; description: string; is_shared: boolean }[];
  const existing = existingRows[0]!;

  const nextTitle = patch.title !== undefined ? validateListTitle(patch.title) : existing.title;
  const nextDescription =
    patch.description !== undefined
      ? validateListDescription(patch.description)
      : existing.description;
  const nextIsShared =
    patch.isShared !== undefined ? Boolean(patch.isShared) : existing.is_shared;

  await sql.query(
    `UPDATE movie_lists
     SET title = $1,
         description = $2,
         is_shared = $3,
         updated_at = NOW()
     WHERE id = $4`,
    [nextTitle, nextDescription, nextIsShared, validListId],
  );

  const detail = await getMovieListDetail(validListId, validProfileId);
  return {
    id: detail.id,
    profileId: detail.profileId,
    ownerName: detail.ownerName,
    ownerMonogram: detail.ownerMonogram,
    isOwner: detail.isOwner,
    title: detail.title,
    description: detail.description,
    isShared: detail.isShared,
    movieCount: detail.movieCount,
    previewPosters: detail.previewPosters,
    createdAt: detail.createdAt,
    updatedAt: detail.updatedAt,
  };
}

export async function deleteMovieList(
  listId: string,
  profileId: string,
): Promise<{ deletedId: string }> {
  const validListId = validateUuid(listId, 'ID da lista');
  const validProfileId = validateUuid(profileId, 'ID do perfil');
  await assertListOwner(validListId, validProfileId);

  const sql = getSql();
  await sql.query('DELETE FROM movie_lists WHERE id = $1', [validListId]);
  return { deletedId: validListId };
}

export async function addMovieToList(
  listId: string,
  profileId: string,
  movieId: string,
): Promise<MovieListDetailDTO> {
  const validListId = validateUuid(listId, 'ID da lista');
  const validProfileId = validateUuid(profileId, 'ID do perfil');
  const validMovieId = validateUuid(movieId, 'ID do filme');
  await assertListOwner(validListId, validProfileId);

  const sql = getSql();
  const movieRows = (await sql.query(
    'SELECT id FROM movies WHERE id = $1 LIMIT 1',
    [validMovieId],
  )) as { id: string }[];
  if (!movieRows[0]) {
    throw new NotFoundError('Filme não encontrado.');
  }

  await sql.query(
    `INSERT INTO movie_list_items (list_id, movie_id, position)
     SELECT $1, $2, COALESCE(MAX(position), 0) + 1
     FROM movie_list_items
     WHERE list_id = $1
     ON CONFLICT (list_id, movie_id) DO NOTHING`,
    [validListId, validMovieId],
  );

  await sql.query('UPDATE movie_lists SET updated_at = NOW() WHERE id = $1', [validListId]);
  return getMovieListDetail(validListId, validProfileId);
}

export async function removeMovieFromList(
  listId: string,
  profileId: string,
  movieId: string,
): Promise<MovieListDetailDTO> {
  const validListId = validateUuid(listId, 'ID da lista');
  const validProfileId = validateUuid(profileId, 'ID do perfil');
  const validMovieId = validateUuid(movieId, 'ID do filme');
  await assertListOwner(validListId, validProfileId);

  const sql = getSql();
  await sql.query(
    'DELETE FROM movie_list_items WHERE list_id = $1 AND movie_id = $2',
    [validListId, validMovieId],
  );

  const remaining = (await sql.query(
    'SELECT movie_id FROM movie_list_items WHERE list_id = $1 ORDER BY position ASC',
    [validListId],
  )) as { movie_id: string }[];

  if (remaining.length > 0) {
    await sql.transaction(
      remaining.map(
        (item, index) =>
          sql`UPDATE movie_list_items SET position = ${index + 1} WHERE list_id = ${validListId} AND movie_id = ${item.movie_id}`,
      ),
    );
  }

  await sql.query('UPDATE movie_lists SET updated_at = NOW() WHERE id = $1', [validListId]);
  return getMovieListDetail(validListId, validProfileId);
}

export async function reorderMovieList(
  listId: string,
  profileId: string,
  movieIds: unknown,
): Promise<MovieListDetailDTO> {
  const validListId = validateUuid(listId, 'ID da lista');
  const validProfileId = validateUuid(profileId, 'ID do perfil');
  await assertListOwner(validListId, validProfileId);

  if (!Array.isArray(movieIds) || movieIds.length === 0) {
    throw new ValidationError('Ordem de filmes inválida.');
  }

  const validMovieIds = movieIds.map((id) => validateUuid(id, 'ID do filme'));
  const uniqueIds = new Set(validMovieIds);
  if (uniqueIds.size !== validMovieIds.length) {
    throw new ValidationError('Ordem de filmes contém duplicatas.');
  }

  const sql = getSql();
  const existingRows = (await sql.query(
    'SELECT movie_id FROM movie_list_items WHERE list_id = $1',
    [validListId],
  )) as { movie_id: string }[];

  if (existingRows.length !== validMovieIds.length) {
    throw new ValidationError('A lista de ordenação deve conter todos os filmes da lista.');
  }

  const existingSet = new Set(existingRows.map((r) => r.movie_id));
  if (!validMovieIds.every((id) => existingSet.has(id))) {
    throw new ValidationError('A lista de ordenação contém filmes que não pertencem à lista.');
  }

  await sql.transaction(
    validMovieIds.map(
      (id, index) =>
        sql`UPDATE movie_list_items SET position = ${index + 1} WHERE list_id = ${validListId} AND movie_id = ${id}`,
    ),
  );

  await sql.query('UPDATE movie_lists SET updated_at = NOW() WHERE id = $1', [validListId]);
  return getMovieListDetail(validListId, validProfileId);
}
