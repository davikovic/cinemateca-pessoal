CREATE TABLE IF NOT EXISTS profiles (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name       TEXT NOT NULL CHECK (char_length(trim(name)) BETWEEN 1 AND 40),
  slug       TEXT NOT NULL UNIQUE CHECK (char_length(trim(slug)) BETWEEN 1 AND 60),
  monogram   TEXT NOT NULL CHECK (char_length(trim(monogram)) BETWEEN 1 AND 2),
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO profiles (name, slug, monogram, is_default)
VALUES ('Principal', 'principal', 'PR', TRUE)
ON CONFLICT (slug) DO NOTHING;

CREATE TABLE IF NOT EXISTS profile_movies (
  profile_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  movie_id   UUID NOT NULL REFERENCES movies(id) ON DELETE CASCADE,
  status     TEXT NOT NULL DEFAULT 'want_to_watch' CHECK (status IN ('want_to_watch', 'watched')),
  rating     TEXT CHECK (rating IS NULL OR rating IN ('disliked', 'liked', 'loved')),
  watched_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (profile_id, movie_id),
  CONSTRAINT pm_rating_only_when_watched CHECK (status = 'watched' OR rating IS NULL)
);

INSERT INTO profile_movies (profile_id, movie_id, status, rating, watched_at, updated_at)
SELECT p.id, m.id, m.status, m.rating, m.watched_at, m.updated_at
FROM movies m
CROSS JOIN profiles p
WHERE p.is_default = TRUE
ON CONFLICT (profile_id, movie_id) DO NOTHING;

CREATE TABLE IF NOT EXISTS movie_lists (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id  UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  title       TEXT NOT NULL CHECK (char_length(trim(title)) BETWEEN 1 AND 100),
  description TEXT NOT NULL DEFAULT '',
  is_shared   BOOLEAN NOT NULL DEFAULT FALSE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS movie_list_items (
  list_id  UUID NOT NULL REFERENCES movie_lists(id) ON DELETE CASCADE,
  movie_id UUID NOT NULL REFERENCES movies(id) ON DELETE CASCADE,
  position INTEGER NOT NULL CHECK (position >= 1),
  added_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (list_id, movie_id)
);

ALTER TABLE curator_dossiers
  ADD COLUMN IF NOT EXISTS profile_id UUID REFERENCES profiles(id) ON DELETE SET NULL;

UPDATE curator_dossiers
SET profile_id = (SELECT id FROM profiles WHERE is_default = TRUE LIMIT 1)
WHERE profile_id IS NULL;

ALTER TABLE curator_dismissals
  ADD COLUMN IF NOT EXISTS profile_id UUID REFERENCES profiles(id) ON DELETE CASCADE;

UPDATE curator_dismissals
SET profile_id = (SELECT id FROM profiles WHERE is_default = TRUE LIMIT 1)
WHERE profile_id IS NULL;

ALTER TABLE curator_dismissals
  DROP CONSTRAINT IF EXISTS curator_dismissals_tmdb_id_key;

CREATE UNIQUE INDEX IF NOT EXISTS idx_curator_dismissals_profile_tmdb
  ON curator_dismissals (profile_id, tmdb_id)
  WHERE tmdb_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_profile_movies_profile_status
  ON profile_movies (profile_id, status);

CREATE INDEX IF NOT EXISTS idx_profile_movies_movie_id
  ON profile_movies (movie_id);

CREATE INDEX IF NOT EXISTS idx_movie_lists_profile_updated
  ON movie_lists (profile_id, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_movie_lists_shared
  ON movie_lists (is_shared, updated_at DESC)
  WHERE is_shared = TRUE;

CREATE INDEX IF NOT EXISTS idx_movie_list_items_list_position
  ON movie_list_items (list_id, position ASC);

CREATE INDEX IF NOT EXISTS idx_curator_dossiers_profile_curator_created
  ON curator_dossiers (profile_id, curator_id, created_at DESC);
