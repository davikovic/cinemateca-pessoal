CREATE TABLE IF NOT EXISTS curators (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug            TEXT NOT NULL UNIQUE CHECK (char_length(trim(slug)) > 0),
  name            TEXT NOT NULL CHECK (char_length(trim(name)) > 0),
  subtitle        TEXT NOT NULL CHECK (char_length(trim(subtitle)) > 0),
  manifesto       TEXT NOT NULL CHECK (char_length(trim(manifesto)) > 0),
  reference_works TEXT NOT NULL DEFAULT '',
  avoid_notes     TEXT NOT NULL DEFAULT '',
  obscurity_level TEXT NOT NULL CHECK (obscurity_level IN ('balanced', 'cult', 'underground')),
  affinity_tags   TEXT[] NOT NULL DEFAULT '{}',
  is_preset       BOOLEAN NOT NULL DEFAULT FALSE,
  preset_key      TEXT UNIQUE,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT preset_requires_key CHECK (
    (is_preset = FALSE AND preset_key IS NULL)
    OR (is_preset = TRUE AND preset_key IS NOT NULL)
  )
);

CREATE TABLE IF NOT EXISTS curator_dossiers (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  curator_id        UUID NOT NULL REFERENCES curators(id) ON DELETE CASCADE,
  mood_note         TEXT,
  parent_dossier_id UUID REFERENCES curator_dossiers(id) ON DELETE SET NULL,
  editorial_intro   TEXT NOT NULL CHECK (char_length(trim(editorial_intro)) > 0),
  model_used        TEXT NOT NULL CHECK (char_length(trim(model_used)) > 0),
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS curator_dossier_items (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  dossier_id        UUID NOT NULL REFERENCES curator_dossiers(id) ON DELETE CASCADE,
  position          SMALLINT NOT NULL CHECK (position >= 1),
  tmdb_id           INTEGER NOT NULL CHECK (tmdb_id > 0),
  title             TEXT NOT NULL CHECK (char_length(trim(title)) > 0),
  original_title    TEXT,
  director          TEXT,
  release_year      SMALLINT CHECK (release_year IS NULL OR (release_year BETWEEN 1888 AND 2100)),
  overview          TEXT,
  poster_url        TEXT,
  original_language TEXT,
  rationale         TEXT NOT NULL CHECK (char_length(trim(rationale)) > 0),
  affinity_note     TEXT NOT NULL CHECK (char_length(trim(affinity_note)) > 0),
  intensity_warning TEXT NOT NULL,
  action_status     TEXT NOT NULL DEFAULT 'pending' CHECK (action_status IN ('pending', 'added', 'dismissed')),
  added_movie_id    UUID REFERENCES movies(id) ON DELETE SET NULL,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (dossier_id, position),
  UNIQUE (dossier_id, tmdb_id)
);

CREATE TABLE IF NOT EXISTS curator_dismissals (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tmdb_id          INTEGER UNIQUE CHECK (tmdb_id IS NULL OR tmdb_id > 0),
  normalized_title TEXT NOT NULL CHECK (char_length(trim(normalized_title)) > 0),
  title            TEXT NOT NULL CHECK (char_length(trim(title)) > 0),
  curator_id       UUID REFERENCES curators(id) ON DELETE SET NULL,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_curators_is_preset_created_at
  ON curators (is_preset DESC, created_at ASC);

CREATE INDEX IF NOT EXISTS idx_curator_dossiers_curator_created_at
  ON curator_dossiers (curator_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_curator_dossiers_parent_id
  ON curator_dossiers (parent_dossier_id)
  WHERE parent_dossier_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_curator_dossier_items_dossier_position
  ON curator_dossier_items (dossier_id, position ASC);

CREATE INDEX IF NOT EXISTS idx_curator_dossier_items_tmdb_id
  ON curator_dossier_items (tmdb_id);

CREATE INDEX IF NOT EXISTS idx_curator_dossier_items_added_movie_id
  ON curator_dossier_items (added_movie_id)
  WHERE added_movie_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_curator_dismissals_normalized_title
  ON curator_dismissals (normalized_title);

CREATE INDEX IF NOT EXISTS idx_curator_dismissals_created_at
  ON curator_dismissals (created_at DESC);

INSERT INTO curators (
  slug,
  name,
  subtitle,
  manifesto,
  reference_works,
  avoid_notes,
  obscurity_level,
  affinity_tags,
  is_preset,
  preset_key
) VALUES
  (
    'new-european-extremism',
    'Novo Extremismo Europeu',
    'Transgressão formal, fisicalidade radical e tensão moral sem concessões',
    'Curadoria voltada ao cinema europeu de fronteira que investiga o corpo, o trauma, o desejo e a violência psicológica sem anestesia narrativa. Priorize obras autorais de atmosfera sufocante, montagem incisiva e rigor estético onde o desconforto nasce da forma cinematográfica e do enfrentamento moral, nunca do choque gratuito.',
    'Gaspar Noé (Irreversível, Clímax), Claire Denis (Beau Travail, Trouble Every Day), Catherine Breillat (Romance, À Minha Irmã), Pascal Laugier (Martyrs), Julia Ducournau (Raw, Titane), Michael Haneke (Funny Games, A Professora de Piano), Bruno Dumont (A Humanidade, Twentynine Palms)',
    'Evite terror comercial hollywoodiano, slashers formulaicos, gore gratuito sem densidade autoral, comédias irônicas e dramas conciliadores com redenção fácil.',
    'cult',
    ARRAY['Extremo', 'Transgressor', 'Europeu'],
    TRUE,
    'new-european-extremism'
  ),
  (
    'sensory-hypnotic',
    'Cinema Sensorial & Hipnótico',
    'Transe visual, tempo dilatado, textura tátil e paisagens sonoras alucinógenas',
    'Curadoria dedicada a filmes em que luz, cor, som e duração constroem um estado alterado de percepção. Busque obras atmosféricas, oníricas e contemplativas que privilegiem a imersão sensorial e a poesia visual sobre a explicação literal, conduzindo o espectador por fluxos hipnóticos de memória, mistério e estranhamento.',
    'Apichatpong Weerasethakul (Tio Boonmee, Memória), Panos Cosmatos (Mandy, Além do Arco-Íris Negro), Nicolas Winding Refn (Drive, Demônio de Neon), Jonathan Glazer (Sob a Pele), Leos Carax (Holy Motors), Bi Gan (Longa Jornada Noite Adentro), Andrei Tarkovsky (Stalker, O Espelho)',
    'Evite decupagem televisiva convencional, diálogos expositivos em excesso, montagem frenética de ação genérica e humor cínico.',
    'cult',
    ARRAY['Sensorial', 'Hipnótico', 'Alucinógeno'],
    TRUE,
    'sensory-hypnotic'
  ),
  (
    'nihilist-post-horror',
    'Terror Niilista & Post-Horror',
    'Desolação existencial, horror psicológico, luto sombrio e fatalismo inquietante',
    'Curadoria focada no horror autoral contemporâneo e moderno em que o medo emerge do luto, do isolamento, da culpa e do colapso espiritual. Privilegie atmosferas opressivas, ambiguidade temática, construção paciente do pavor e desfechos desoladores que permanecem reverberando após os créditos finais.',
    'Ari Aster (Hereditário, Midsommar), Robert Eggers (A Bruxa, O Farol), Lars von Trier (Anticristo, A Casa que Jack Construiu), Kiyoshi Kurosawa (Pulse, Cure), Andrzej Żuławski (Possessão), Yorgos Lanthimos (O Sacrifício do Cervo Sagrado), Oz Perkins (A Enviada do Mal, Longlegs)',
    'Evite sustos fáceis baseados apenas em volume sonoro, franquias desgastadas, paródias metalinguísticas e finais consoladores.',
    'balanced',
    ARRAY['Niilista', 'Post-Horror', 'Perturbador'],
    TRUE,
    'nihilist-post-horror'
  ),
  (
    'catalog-dialogue',
    'Acervo em Diálogo',
    'Pontes autorais inesperadas tecidas a partir dos filmes mais amados do seu acervo',
    'Curadoria transversal que lê os filmes marcados como Amei e as tags recorrentes da cinemateca para descobrir afinidades subterrâneas entre épocas, geografias e escolas estéticas. Proponha diálogos surpreendentes, revelando precursores esquecidos, herdeiros espirituais e contrapontos precisos que ampliem o repertório pessoal.',
    'Diálogo vivo com as obras Amei do acervo, cruzando movimentos de vanguarda, cinema moderno europeu, novo cinema asiático, ensaios fílmicos e clássicos restaurados de cinemateca',
    'Evite recomendações óbvias de algoritmo genérico, duplicatas de filmes já presentes no acervo e escolhas desconectadas das obsessões temáticas reais da coleção.',
    'balanced',
    ARRAY['Curadoria', 'Autoral'],
    TRUE,
    'catalog-dialogue'
  )
ON CONFLICT (preset_key) DO NOTHING;
