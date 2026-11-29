import type { MovieRating, MovieStatus } from './types';

export const SESSION_COOKIE_NAME = 'cinemateca_session';
export const PROFILE_COOKIE_NAME = 'cinemateca_profile';

export const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 30;
export const PROFILE_COOKIE_MAX_AGE_SECONDS = 60 * 60 * 24 * 365;

export const STATUS_LABELS: Record<MovieStatus, string> = {
  want_to_watch: 'Quero ver',
  watched: 'Assistido',
};

export const RATING_LABELS: Record<MovieRating, string> = {
  disliked: 'Não gostei',
  liked: 'Gostei',
  loved: 'Amei',
};
