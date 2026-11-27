CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS movies (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tmdb_id           INTEGER UNIQUE,
  source            TEXT NOT NULL CHECK (source IN ('tmdb', 'manual')),
  title             TEXT NOT NULL CHECK (char_length(trim(title)) > 0),
  original_title    TEXT,
  director          TEXT,
  release_year      SMALLINT CHECK (release_year IS NULL OR (release_year BETWEEN 1888 AND 2100)),
  overview          TEXT,
  poster_url        TEXT,
  original_language TEXT,
  status            TEXT NOT NULL DEFAULT 'want_to_watch' CHECK (status IN ('want_to_watch', 'watched')),
  rating            TEXT CHECK (rating IS NULL OR rating IN ('disliked', 'liked', 'loved')),
  watched_at        TIMESTAMPTZ,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT rating_only_when_watched CHECK (status = 'watched' OR rating IS NULL)
);

CREATE TABLE IF NOT EXISTS tags (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name       TEXT NOT NULL CHECK (char_length(trim(name)) BETWEEN 1 AND 32),
  slug       TEXT NOT NULL UNIQUE CHECK (char_length(trim(slug)) BETWEEN 1 AND 48),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS movie_tags (
  movie_id   UUID NOT NULL REFERENCES movies(id) ON DELETE CASCADE,
  tag_id     UUID NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (movie_id, tag_id)
);

CREATE INDEX IF NOT EXISTS idx_movies_status_created_at
  ON movies (status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_movie_tags_tag_id
  ON movie_tags (tag_id, movie_id);
