export type MovieStatus = 'want_to_watch' | 'watched';

export type MovieRating = 'disliked' | 'liked' | 'loved';

export type MovieSource = 'tmdb' | 'manual';

export interface TagDTO {
  id: string;
  name: string;
  slug: string;
}

export interface TagCountDTO {
  id: string;
  name: string;
  slug: string;
  count: number;
}

export interface MovieDTO {
  id: string;
  tmdbId: number | null;
  source: MovieSource;
  title: string;
  originalTitle: string | null;
  director: string | null;
  releaseYear: number | null;
  overview: string | null;
  posterUrl: string | null;
  originalLanguage: string | null;
  status: MovieStatus;
  rating: MovieRating | null;
  tags: TagDTO[];
  watchedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface TmdbSearchItem {
  tmdbId: number;
  title: string;
  originalTitle: string | null;
  releaseYear: number | null;
  posterUrl: string | null;
  overview: string | null;
  originalLanguage: string | null;
}

export type TmdbMoviePreview = TmdbSearchItem & {
  director: string | null;
};

export interface DrawResponseDTO {
  movie: MovieDTO | null;
  totalCandidates: number;
  filterTag: string | null;
  reason?: 'EMPTY_WATCHLIST' | 'NO_MATCH_FOR_TAG';
}
