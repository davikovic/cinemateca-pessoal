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

export type ObscurityLevel = 'balanced' | 'cult' | 'underground';

export type DossierItemActionStatus = 'pending' | 'added' | 'dismissed';

export interface CuratorDTO {
  id: string;
  slug: string;
  name: string;
  subtitle: string;
  manifesto: string;
  referenceWorks: string;
  avoidNotes: string;
  obscurityLevel: ObscurityLevel;
  affinityTags: string[];
  isPreset: boolean;
  presetKey: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CuratorInput {
  name: string;
  subtitle: string;
  manifesto: string;
  referenceWorks?: string;
  avoidNotes?: string;
  obscurityLevel: ObscurityLevel;
  affinityTags?: string[];
}

export interface CuratorDraftDTO {
  name: string;
  subtitle: string;
  manifesto: string;
  referenceWorks: string;
  avoidNotes: string;
  obscurityLevel: ObscurityLevel;
  affinityTags: string[];
}

export interface DossierItemDTO {
  id: string;
  dossierId: string;
  position: number;
  tmdbId: number;
  title: string;
  originalTitle: string | null;
  director: string | null;
  releaseYear: number | null;
  overview: string | null;
  posterUrl: string | null;
  originalLanguage: string | null;
  rationale: string;
  affinityNote: string;
  intensityWarning: string;
  actionStatus: DossierItemActionStatus;
  addedMovieId: string | null;
  createdAt: string;
}

export interface DossierDTO {
  id: string;
  curatorId: string;
  moodNote: string | null;
  parentDossierId: string | null;
  editorialIntro: string;
  modelUsed: string;
  createdAt: string;
  items: DossierItemDTO[];
}
