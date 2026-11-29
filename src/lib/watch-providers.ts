import type { WatchProviderCategory, WatchProviderItemDTO } from './types';

export function normalizeProviderName(rawName: string): string {
  const trimmed = rawName.trim();
  if (/^Netflix\b/i.test(trimmed)) {
    return 'Netflix';
  }
  if (/^Amazon Prime Video\b/i.test(trimmed)) {
    return 'Amazon Prime Video';
  }
  if (/^Apple TV\+/i.test(trimmed)) {
    return 'Apple TV+';
  }
  if (/^Apple TV\b/i.test(trimmed)) {
    return 'Apple TV Store';
  }
  if (/^Max\b/i.test(trimmed) || /^HBO Max\b/i.test(trimmed)) {
    return 'Max';
  }
  if (/^Disney\+/i.test(trimmed) || /^Disney Plus\b/i.test(trimmed)) {
    return 'Disney+';
  }
  if (/^Paramount\+/i.test(trimmed) || /^Paramount Plus\b/i.test(trimmed)) {
    return 'Paramount+';
  }
  if (/^MUBI\b/i.test(trimmed)) {
    return 'MUBI';
  }
  if (/^Globoplay\b/i.test(trimmed)) {
    return 'Globoplay';
  }
  if (/^Telecine\b/i.test(trimmed)) {
    return 'Telecine';
  }
  return trimmed;
}

export function buildProviderWatchUrl(
  providerName: string,
  movieTitle: string,
  fallbackUrl: string | null,
): string {
  const normalized = normalizeProviderName(providerName);
  const query = encodeURIComponent(movieTitle.trim());

  if (!query) {
    return fallbackUrl || 'https://www.themoviedb.org/';
  }

  switch (normalized) {
    case 'Netflix':
      return `https://www.netflix.com/search?q=${query}`;
    case 'Amazon Prime Video':
      return `https://www.primevideo.com/search/ref=atv_nb_sr?phrase=${query}`;
    case 'MUBI':
      return `https://mubi.com/pt/search/films?query=${query}`;
    case 'Max':
      return `https://play.max.com/search?q=${query}`;
    case 'Disney+':
      return `https://www.disneyplus.com/pt-br/search?q=${query}`;
    case 'Apple TV+':
    case 'Apple TV Store':
      return `https://tv.apple.com/br/search?term=${query}`;
    case 'Globoplay':
      return `https://globoplay.globo.com/busca/?q=${query}`;
    case 'Paramount+':
      return `https://www.paramountplus.com/br/search/?q=${query}`;
    case 'Telecine':
      return `https://globoplay.globo.com/busca/?q=${query}`;
    case 'Reserva Imovision':
      return `https://reservaimovision.com.br/?s=${query}`;
    case 'Filmicca':
      return `https://www.filmicca.com.br/search?q=${query}`;
    case 'Looke':
      return `https://www.looke.com.br/search?q=${query}`;
    case 'YouTube':
      return `https://www.youtube.com/results?search_query=${query}`;
    case 'Google Play Movies':
      return `https://play.google.com/store/search?q=${query}&c=movies`;
    default:
      return fallbackUrl || `https://www.themoviedb.org/search?query=${query}`;
  }
}

export interface RawTmdbProvider {
  provider_id: number;
  provider_name?: string | null;
  logo_path?: string | null;
}

export function normalizeProviderGroup(
  rawList: RawTmdbProvider[] | undefined,
  category: WatchProviderCategory,
  movieTitle: string,
  fallbackUrl: string | null,
): WatchProviderItemDTO[] {
  if (!Array.isArray(rawList) || rawList.length === 0) {
    return [];
  }

  const seen = new Set<string>();
  const items: WatchProviderItemDTO[] = [];

  for (const raw of rawList) {
    const rawName = raw.provider_name?.trim();
    if (!rawName) continue;

    const normalizedName = normalizeProviderName(rawName);
    const dedupeKey = normalizedName.toLowerCase();
    if (seen.has(dedupeKey)) {
      continue;
    }
    seen.add(dedupeKey);

    const logoPath = raw.logo_path?.trim();
    const logoUrl = logoPath
      ? `https://image.tmdb.org/t/p/w92${logoPath.startsWith('/') ? logoPath : `/${logoPath}`}`
      : null;

    items.push({
      providerId: raw.provider_id,
      name: normalizedName,
      logoUrl,
      watchUrl: buildProviderWatchUrl(normalizedName, movieTitle, fallbackUrl),
      category,
    });
  }

  return items;
}
