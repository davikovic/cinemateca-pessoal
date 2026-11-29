import 'server-only';
import { getTmdbApiKey } from './env';
import type { TmdbMoviePreview, TmdbSearchItem, WatchProvidersDTO } from './types';
import { normalizeProviderGroup, type RawTmdbProvider } from './watch-providers';

const TMDB_API_BASE = 'https://api.themoviedb.org/3';
const TMDB_IMAGE_BASE = 'https://image.tmdb.org/t/p/w500';
const TMDB_TIMEOUT_MS = 10_000;

export class TmdbNotFoundError extends Error {
  constructor(message = 'Filme não encontrado no TMDB.') {
    super(message);
    this.name = 'TmdbNotFoundError';
  }
}

export class TmdbUpstreamError extends Error {
  constructor(message = 'Não foi possível consultar o TMDB no momento.') {
    super(message);
    this.name = 'TmdbUpstreamError';
  }
}

interface TmdbRawSearchMovie {
  id: number;
  title?: string | null;
  original_title?: string | null;
  release_date?: string | null;
  poster_path?: string | null;
  overview?: string | null;
  original_language?: string | null;
}

interface TmdbSearchResponse {
  results?: TmdbRawSearchMovie[];
}

interface TmdbCrewMember {
  job?: string | null;
  name?: string | null;
}

interface TmdbMovieDetailsResponse {
  id: number;
  title?: string | null;
  original_title?: string | null;
  release_date?: string | null;
  poster_path?: string | null;
  overview?: string | null;
  original_language?: string | null;
  credits?: {
    crew?: TmdbCrewMember[];
  };
}

interface TmdbPosterImage {
  file_path?: string | null;
  vote_average?: number | null;
}

interface TmdbImagesResponse {
  posters?: TmdbPosterImage[];
}

function buildPosterUrl(posterPath: string | null | undefined): string | null {
  const trimmed = posterPath?.trim();
  if (!trimmed) {
    return null;
  }
  const normalizedPath = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  return `${TMDB_IMAGE_BASE}${normalizedPath}`;
}

function parseReleaseYear(releaseDate: string | null | undefined): number | null {
  if (!releaseDate || releaseDate.length < 4) {
    return null;
  }
  const year = Number(releaseDate.slice(0, 4));
  if (!Number.isInteger(year) || year < 1888 || year > 2100) {
    return null;
  }
  return year;
}

function extractDirectors(crew: TmdbCrewMember[] | undefined): string | null {
  if (!Array.isArray(crew) || crew.length === 0) {
    return null;
  }

  const seen = new Set<string>();
  const directors: string[] = [];

  for (const member of crew) {
    if (member.job === 'Director') {
      const name = member.name?.trim();
      if (name && !seen.has(name)) {
        seen.add(name);
        directors.push(name);
      }
    }
  }

  return directors.length > 0 ? directors.join(', ') : null;
}

async function tmdbFetch<T>(
  pathname: string,
  params: Record<string, string> = {},
): Promise<T> {
  const apiKey = getTmdbApiKey();
  const isBearerToken = apiKey.startsWith('eyJ');

  const url = new URL(`${TMDB_API_BASE}${pathname}`);
  for (const [key, value] of Object.entries(params)) {
    url.searchParams.set(key, value);
  }
  if (!isBearerToken) {
    url.searchParams.set('api_key', apiKey);
  }

  const headers: Record<string, string> = {
    Accept: 'application/json',
  };
  if (isBearerToken) {
    headers.Authorization = `Bearer ${apiKey}`;
  }

  let response: Response;
  try {
    response = await fetch(url.toString(), {
      method: 'GET',
      headers,
      cache: 'no-store',
      signal: AbortSignal.timeout(TMDB_TIMEOUT_MS),
    });
  } catch {
    throw new TmdbUpstreamError();
  }

  if (response.status === 404) {
    throw new TmdbNotFoundError();
  }

  if (!response.ok) {
    throw new TmdbUpstreamError();
  }

  try {
    return (await response.json()) as T;
  } catch {
    throw new TmdbUpstreamError();
  }
}

export async function searchTmdbMovies(query: string): Promise<TmdbSearchItem[]> {
  const trimmed = query.trim();
  if (!trimmed) {
    return [];
  }

  const data = await tmdbFetch<TmdbSearchResponse>('/search/movie', {
    query: trimmed,
    language: 'pt-BR',
    include_adult: 'false',
    page: '1',
  });

  const rawResults = Array.isArray(data.results) ? data.results.slice(0, 10) : [];

  return rawResults.map((item) => ({
    tmdbId: item.id,
    title: item.title?.trim() || item.original_title?.trim() || 'Sem título',
    originalTitle: item.original_title?.trim() || null,
    releaseYear: parseReleaseYear(item.release_date),
    posterUrl: buildPosterUrl(item.poster_path),
    overview: item.overview?.trim() || null,
    originalLanguage: item.original_language?.trim() || null,
  }));
}

export async function getTmdbMovieDetails(tmdbId: number): Promise<TmdbMoviePreview> {
  if (!Number.isInteger(tmdbId) || tmdbId <= 0) {
    throw new TmdbNotFoundError('ID do TMDB inválido.');
  }

  const pt = await tmdbFetch<TmdbMovieDetailsResponse>(`/movie/${tmdbId}`, {
    language: 'pt-BR',
    append_to_response: 'credits',
  });

  const originalLanguage = pt.original_language?.trim() || null;
  let title = pt.title?.trim() || pt.original_title?.trim() || '';
  let overview = pt.overview?.trim() || null;
  let posterPath = pt.poster_path?.trim() || null;

  if ((!overview || !posterPath) && originalLanguage && originalLanguage !== 'pt') {
    try {
      const orig = await tmdbFetch<TmdbMovieDetailsResponse>(`/movie/${tmdbId}`, {
        language: originalLanguage,
      });
      if (!overview && orig.overview?.trim()) {
        overview = orig.overview.trim();
      }
      if (!posterPath && orig.poster_path?.trim()) {
        posterPath = orig.poster_path.trim();
      }
      if (!title && orig.title?.trim()) {
        title = orig.title.trim();
      }
    } catch {
      // Non-fatal fallback failure: preserve primary pt-BR metadata
    }
  }

  if ((!overview || !posterPath) && originalLanguage !== 'en') {
    try {
      const en = await tmdbFetch<TmdbMovieDetailsResponse>(`/movie/${tmdbId}`, {
        language: 'en-US',
      });
      if (!overview && en.overview?.trim()) {
        overview = en.overview.trim();
      }
      if (!posterPath && en.poster_path?.trim()) {
        posterPath = en.poster_path.trim();
      }
      if (!title && en.title?.trim()) {
        title = en.title.trim();
      }
    } catch {
      // Non-fatal fallback failure
    }
  }

  if (!posterPath) {
    try {
      const includeLangs = ['pt', originalLanguage, 'en', 'null']
        .filter((lang, index, list): lang is string => Boolean(lang) && list.indexOf(lang) === index)
        .join(',');

      const images = await tmdbFetch<TmdbImagesResponse>(`/movie/${tmdbId}/images`, {
        include_image_language: includeLangs,
      });

      const posters = Array.isArray(images.posters)
        ? images.posters.filter((p) => Boolean(p.file_path?.trim()))
        : [];

      if (posters.length > 0) {
        const bestPoster = posters.reduce((best, current) =>
          (current.vote_average ?? 0) > (best.vote_average ?? 0) ? current : best,
        );
        posterPath = bestPoster.file_path?.trim() || null;
      }
    } catch {
      // Non-fatal fallback failure
    }
  }

  return {
    tmdbId: pt.id,
    title: title || 'Sem título',
    originalTitle: pt.original_title?.trim() || null,
    director: extractDirectors(pt.credits?.crew),
    releaseYear: parseReleaseYear(pt.release_date),
    posterUrl: buildPosterUrl(posterPath),
    overview,
    originalLanguage,
  };
}

interface TmdbWatchProvidersCountry {
  link?: string | null;
  flatrate?: RawTmdbProvider[];
  free?: RawTmdbProvider[];
  ads?: RawTmdbProvider[];
  rent?: RawTmdbProvider[];
  buy?: RawTmdbProvider[];
}

interface TmdbWatchProvidersResponse {
  id?: number;
  results?: Record<string, TmdbWatchProvidersCountry>;
}

const WATCH_PROVIDERS_TTL_MS = 6 * 60 * 60 * 1000;
const watchProvidersCache = new Map<string, { expiresAt: number; data: WatchProvidersDTO }>();

export function clearWatchProvidersCache(): void {
  watchProvidersCache.clear();
}

export async function getTmdbWatchProviders(
  tmdbId: number,
  movieTitle?: string,
): Promise<WatchProvidersDTO> {
  if (!Number.isInteger(tmdbId) || tmdbId <= 0) {
    throw new TmdbNotFoundError('ID do TMDB inválido.');
  }

  const normalizedTitle = movieTitle?.trim() || '';
  const cacheKey = `${tmdbId}:${normalizedTitle.toLowerCase()}`;
  const cached = watchProvidersCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  const response = await tmdbFetch<TmdbWatchProvidersResponse>(`/movie/${tmdbId}/watch/providers`);
  const br = response.results?.BR;
  const fallbackUrl = br?.link?.trim() || `https://www.themoviedb.org/movie/${tmdbId}/watch?locale=BR`;

  const resolvedTitle =
    normalizedTitle ||
    (await getTmdbMovieDetails(tmdbId).then((m) => m.title).catch(() => ''));

  const freeRaw = [...(br?.free ?? []), ...(br?.ads ?? [])];

  const data: WatchProvidersDTO = {
    tmdbId,
    region: 'BR',
    tmdbWatchUrl: br ? fallbackUrl : null,
    flatrate: normalizeProviderGroup(br?.flatrate, 'flatrate', resolvedTitle, fallbackUrl),
    free: normalizeProviderGroup(freeRaw, 'free', resolvedTitle, fallbackUrl),
    rent: normalizeProviderGroup(br?.rent, 'rent', resolvedTitle, fallbackUrl),
    buy: normalizeProviderGroup(br?.buy, 'buy', resolvedTitle, fallbackUrl),
  };

  watchProvidersCache.set(cacheKey, {
    expiresAt: Date.now() + WATCH_PROVIDERS_TTL_MS,
    data,
  });

  return data;
}
