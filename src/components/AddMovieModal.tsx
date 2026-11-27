'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { RATING_LABELS, STATUS_LABELS } from '@/lib/constants';
import type {
  MovieDTO,
  MovieRating,
  MovieStatus,
  TagCountDTO,
  TmdbMoviePreview,
  TmdbSearchItem,
} from '@/lib/types';
import { PosterArtwork } from '@/components/PosterArtwork';
import { TagInput } from '@/components/TagInput';

interface AddMovieModalProps {
  existingTags: TagCountDTO[];
  onClose: () => void;
  onAdded: (movie: MovieDTO) => void;
  onUnauthorized: () => void;
}

type AddMode = 'tmdb' | 'manual';

const RATING_OPTIONS: MovieRating[] = ['disliked', 'liked', 'loved'];
const STATUS_OPTIONS: MovieStatus[] = ['want_to_watch', 'watched'];

export function AddMovieModal({
  existingTags,
  onClose,
  onAdded,
  onUnauthorized,
}: AddMovieModalProps) {
  const [mode, setMode] = useState<AddMode>('tmdb');

  // Shared entry metadata
  const [status, setStatus] = useState<MovieStatus>('want_to_watch');
  const [rating, setRating] = useState<MovieRating | null>(null);
  const [tags, setTags] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  // TMDB search state
  const [searchQuery, setSearchQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [searchResults, setSearchResults] = useState<TmdbSearchItem[]>([]);
  const [hasSearched, setHasSearched] = useState(false);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [preview, setPreview] = useState<TmdbMoviePreview | null>(null);

  // Manual entry state
  const [manualTitle, setManualTitle] = useState('');
  const [manualDirector, setManualDirector] = useState('');
  const [manualYear, setManualYear] = useState('');
  const [manualPosterUrl, setManualPosterUrl] = useState('');
  const [manualOverview, setManualOverview] = useState('');

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape' && !saving) {
        onClose();
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose, saving]);

  function handleStatusChange(nextStatus: MovieStatus) {
    setStatus(nextStatus);
    if (nextStatus === 'want_to_watch') {
      setRating(null);
    }
  }

  async function handleTmdbSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const q = searchQuery.trim();
    if (!q) {
      setSearchError('Digite o título do filme para buscar.');
      return;
    }

    setSearching(true);
    setSearchError(null);
    setSaveError(null);
    setPreview(null);
    setHasSearched(true);

    try {
      const response = await fetch(`/api/tmdb/search?q=${encodeURIComponent(q)}`);
      if (response.status === 401) {
        onUnauthorized();
        return;
      }

      const payload = (await response.json().catch(() => null)) as {
        results?: TmdbSearchItem[];
        error?: string;
      } | null;

      if (!response.ok) {
        setSearchError(payload?.error || 'Falha ao consultar o TMDB.');
        setSearchResults([]);
        return;
      }

      setSearchResults(payload?.results ?? []);
    } catch {
      setSearchError('Erro de conexão ao buscar no TMDB.');
      setSearchResults([]);
    } finally {
      setSearching(false);
    }
  }

  async function handleSelectResult(item: TmdbSearchItem) {
    setLoadingPreview(true);
    setSearchError(null);
    setSaveError(null);

    try {
      const response = await fetch(`/api/tmdb/movie/${item.tmdbId}`);
      if (response.status === 401) {
        onUnauthorized();
        return;
      }

      const payload = (await response.json().catch(() => null)) as {
        movie?: TmdbMoviePreview;
        error?: string;
      } | null;

      if (!response.ok || !payload?.movie) {
        setSearchError(payload?.error || 'Não foi possível carregar os detalhes do filme.');
        return;
      }

      setPreview(payload.movie);
    } catch {
      setSearchError('Erro de conexão ao carregar detalhes do filme.');
    } finally {
      setLoadingPreview(false);
    }
  }

  async function handleSaveTmdb() {
    if (!preview) return;

    setSaving(true);
    setSaveError(null);

    try {
      const response = await fetch('/api/movies', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'tmdb',
          tmdbId: preview.tmdbId,
          status,
          rating: status === 'watched' ? rating : null,
          tags,
        }),
      });

      if (response.status === 401) {
        onUnauthorized();
        return;
      }

      const payload = (await response.json().catch(() => null)) as {
        movie?: MovieDTO;
        error?: string;
      } | null;

      if (!response.ok || !payload?.movie) {
        if (response.status === 409) {
          setSaveError(payload?.error || 'Este filme já está cadastrado no seu acervo.');
        } else {
          setSaveError(payload?.error || 'Não foi possível salvar o filme.');
        }
        return;
      }

      onAdded(payload.movie);
    } catch {
      setSaveError('Erro de conexão ao salvar o filme.');
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveManual(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const title = manualTitle.trim();
    if (!title) {
      setSaveError('Informe o título do filme.');
      return;
    }

    let parsedYear: number | null = null;
    if (manualYear.trim()) {
      const numericYear = Number(manualYear.trim());
      if (!Number.isInteger(numericYear) || numericYear < 1888 || numericYear > 2100) {
        setSaveError('Informe um ano válido entre 1888 e 2100.');
        return;
      }
      parsedYear = numericYear;
    }

    const trimmedPoster = manualPosterUrl.trim();
    if (trimmedPoster && !trimmedPoster.startsWith('https://')) {
      setSaveError('A URL do pôster deve começar com https://');
      return;
    }

    setSaving(true);
    setSaveError(null);

    try {
      const response = await fetch('/api/movies', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'manual',
          title,
          director: manualDirector.trim() || null,
          releaseYear: parsedYear,
          posterUrl: trimmedPoster || null,
          overview: manualOverview.trim() || null,
          status,
          rating: status === 'watched' ? rating : null,
          tags,
        }),
      });

      if (response.status === 401) {
        onUnauthorized();
        return;
      }

      const payload = (await response.json().catch(() => null)) as {
        movie?: MovieDTO;
        error?: string;
      } | null;

      if (!response.ok || !payload?.movie) {
        setSaveError(payload?.error || 'Não foi possível salvar o filme.');
        return;
      }

      onAdded(payload.movie);
    } catch {
      setSaveError('Erro de conexão ao salvar o filme.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 overflow-y-auto bg-[#141416]/90 px-4 py-6 sm:py-10"
      onClick={(event) => {
        if (event.target === event.currentTarget && !saving) {
          onClose();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="add-movie-title"
        className="mx-auto w-full max-w-2xl rounded-[2px] border border-[#2E2E34] bg-[#1E1E21] p-6 sm:p-8"
      >
        <div className="flex items-start justify-between gap-4 border-b border-[#2E2E34] pb-5">
          <div>
            <p className="text-[11px] uppercase tracking-[0.18em] text-[#A8A298]">
              Novo registro
            </p>
            <h2
              id="add-movie-title"
              className="mt-1 font-serif text-2xl sm:text-3xl font-medium text-[#F2EDE4]"
            >
              Adicionar filme
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="rounded-[2px] border border-[#2E2E34] bg-[#252529] px-3 py-1.5 text-xs uppercase tracking-[0.14em] text-[#A8A298] hover:border-[#A8A298] hover:text-[#F2EDE4] cursor-pointer"
          >
            Fechar
          </button>
        </div>

        <div className="mt-5 flex border-b border-[#2E2E34]">
          <button
            type="button"
            onClick={() => {
              setMode('tmdb');
              setSaveError(null);
            }}
            className={`border-b-2 px-1 pb-3 mr-6 text-xs uppercase tracking-[0.15em] transition-colors cursor-pointer ${
              mode === 'tmdb'
                ? 'border-[#7E2A38] text-[#F2EDE4] font-medium'
                : 'border-transparent text-[#A8A298] hover:text-[#F2EDE4]'
            }`}
          >
            Busca TMDB
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('manual');
              setSaveError(null);
            }}
            className={`border-b-2 px-1 pb-3 text-xs uppercase tracking-[0.15em] transition-colors cursor-pointer ${
              mode === 'manual'
                ? 'border-[#7E2A38] text-[#F2EDE4] font-medium'
                : 'border-transparent text-[#A8A298] hover:text-[#F2EDE4]'
            }`}
          >
            Cadastro manual
          </button>
        </div>

        {mode === 'tmdb' ? (
          <div className="mt-6 space-y-6">
            <form onSubmit={handleTmdbSearch} className="flex flex-col sm:flex-row gap-2.5">
              <input
                type="search"
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
                placeholder="Buscar título no TMDB..."
                aria-label="Buscar título no TMDB"
                className="min-w-0 flex-1 rounded-[2px] border border-[#2E2E34] bg-[#141416] px-3.5 py-2.5 text-sm text-[#F2EDE4] placeholder:text-[#A8A298]/50 focus:border-[#7E2A38] focus:outline-none"
              />
              <button
                type="submit"
                disabled={searching}
                className="rounded-[2px] border border-[#7E2A38] bg-[#7E2A38] px-5 py-2.5 text-xs font-medium uppercase tracking-[0.15em] text-[#F2EDE4] hover:border-[#943444] hover:bg-[#943444] disabled:opacity-60 cursor-pointer"
              >
                {searching ? 'Buscando...' : 'Buscar'}
              </button>
            </form>

            {searchError ? (
              <p role="alert" className="border-l-2 border-[#7E2A38] pl-3 text-xs text-[#F2EDE4]">
                {searchError}
              </p>
            ) : null}

            {loadingPreview ? (
              <div className="border border-[#2E2E34] bg-[#252529] p-4 text-xs uppercase tracking-[0.14em] text-[#A8A298] rounded-[2px]">
                Carregando ficha do filme...
              </div>
            ) : null}

            {preview ? (
              <div className="space-y-6 border border-[#2E2E34] bg-[#141416] p-5 rounded-[2px]">
                <div className="flex flex-col sm:flex-row gap-5">
                  <div className="w-28 sm:w-32 shrink-0">
                    <PosterArtwork
                      title={preview.title}
                      director={preview.director}
                      releaseYear={preview.releaseYear}
                      posterUrl={preview.posterUrl}
                      priority
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-3">
                      <h3 className="font-serif text-2xl font-medium leading-tight text-[#F2EDE4]">
                        {preview.title}
                      </h3>
                      <button
                        type="button"
                        onClick={() => setPreview(null)}
                        className="shrink-0 text-[11px] uppercase tracking-[0.12em] text-[#A8A298] hover:text-[#F2EDE4] cursor-pointer"
                      >
                        Trocar
                      </button>
                    </div>
                    {preview.originalTitle && preview.originalTitle !== preview.title ? (
                      <p className="mt-0.5 font-serif italic text-sm text-[#A8A298]">
                        {preview.originalTitle}
                      </p>
                    ) : null}
                    <p className="mt-2 text-xs text-[#A8A298]">
                      {[preview.director, preview.releaseYear].filter(Boolean).join(' · ') ||
                        'Ficha sem diretor ou ano'}
                    </p>
                    <p className="mt-3 text-sm leading-relaxed text-[#F2EDE4]/90 line-clamp-5">
                      {preview.overview || 'Sinopse indisponível.'}
                    </p>
                  </div>
                </div>

                <div className="space-y-4 border-t border-[#2E2E34] pt-5">
                  <div>
                    <p className="text-[11px] uppercase tracking-[0.14em] text-[#A8A298]">
                      Status inicial
                    </p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {STATUS_OPTIONS.map((option) => (
                        <button
                          key={option}
                          type="button"
                          onClick={() => handleStatusChange(option)}
                          className={`rounded-[2px] border px-3.5 py-2 text-xs uppercase tracking-[0.12em] transition-colors cursor-pointer ${
                            status === option
                              ? 'border-[#7E2A38] bg-[#7E2A38] text-[#F2EDE4]'
                              : 'border-[#2E2E34] bg-[#1E1E21] text-[#A8A298] hover:text-[#F2EDE4]'
                          }`}
                        >
                          {STATUS_LABELS[option]}
                        </button>
                      ))}
                    </div>
                  </div>

                  {status === 'watched' ? (
                    <div>
                      <p className="text-[11px] uppercase tracking-[0.14em] text-[#A8A298]">
                        Avaliação
                      </p>
                      <div className="mt-2 flex flex-wrap gap-2">
                        {RATING_OPTIONS.map((option) => (
                          <button
                            key={option}
                            type="button"
                            onClick={() => setRating(rating === option ? null : option)}
                            className={`rounded-[2px] border px-3.5 py-2 text-xs uppercase tracking-[0.12em] transition-colors cursor-pointer ${
                              rating === option
                                ? 'border-[#7E2A38] bg-[#252529] text-[#F2EDE4]'
                                : 'border-[#2E2E34] bg-[#1E1E21] text-[#A8A298] hover:text-[#F2EDE4]'
                            }`}
                          >
                            {RATING_LABELS[option]}
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : null}

                  <TagInput
                    tags={tags}
                    onChange={setTags}
                    suggestions={existingTags}
                    disabled={saving}
                    inputId="tmdb-tags-input"
                  />

                  {saveError ? (
                    <p role="alert" className="border-l-2 border-[#7E2A38] pl-3 text-xs text-[#F2EDE4]">
                      {saveError}
                    </p>
                  ) : null}

                  <div className="flex justify-end pt-2">
                    <button
                      type="button"
                      onClick={handleSaveTmdb}
                      disabled={saving}
                      className="rounded-[2px] border border-[#7E2A38] bg-[#7E2A38] px-6 py-2.5 text-xs font-medium uppercase tracking-[0.16em] text-[#F2EDE4] hover:border-[#943444] hover:bg-[#943444] disabled:opacity-60 cursor-pointer"
                    >
                      {saving ? 'Salvando...' : 'Adicionar ao acervo'}
                    </button>
                  </div>
                </div>
              </div>
            ) : hasSearched && !searching ? (
              searchResults.length > 0 ? (
                <ul className="divide-y divide-[#2E2E34] border border-[#2E2E34] bg-[#141416] rounded-[2px]">
                  {searchResults.map((item) => (
                    <li key={item.tmdbId}>
                      <button
                        type="button"
                        onClick={() => handleSelectResult(item)}
                        className="flex w-full items-start gap-4 p-3.5 text-left hover:bg-[#252529] transition-colors cursor-pointer"
                      >
                        <div className="w-12 shrink-0">
                          <PosterArtwork
                            title={item.title}
                            releaseYear={item.releaseYear}
                            posterUrl={item.posterUrl}
                          />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="font-serif text-lg font-medium text-[#F2EDE4] leading-snug">
                            {item.title}
                          </p>
                          <p className="mt-0.5 text-xs text-[#A8A298]">
                            {[
                              item.originalTitle && item.originalTitle !== item.title
                                ? item.originalTitle
                                : null,
                              item.releaseYear ? String(item.releaseYear) : null,
                            ]
                              .filter(Boolean)
                              .join(' · ') || 'Ano não informado'}
                          </p>
                          {item.overview ? (
                            <p className="mt-1.5 text-xs text-[#A8A298] line-clamp-2">
                              {item.overview}
                            </p>
                          ) : null}
                        </div>
                        <span className="shrink-0 self-center text-[11px] uppercase tracking-[0.12em] text-[#A8A298]">
                          Selecionar
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : !searchError ? (
                <div className="border border-[#2E2E34] bg-[#141416] p-5 text-sm text-[#A8A298] rounded-[2px]">
                  Nenhum resultado encontrado no TMDB. Você pode tentar outro termo ou usar o{' '}
                  <button
                    type="button"
                    onClick={() => setMode('manual')}
                    className="text-[#F2EDE4] underline decoration-[#7E2A38] underline-offset-4 cursor-pointer"
                  >
                    cadastro manual
                  </button>
                  .
                </div>
              ) : null
            ) : null}
          </div>
        ) : (
          <form onSubmit={handleSaveManual} className="mt-6 space-y-4">
            <div>
              <label
                htmlFor="manual-title"
                className="block text-[11px] uppercase tracking-[0.14em] text-[#A8A298]"
              >
                Título *
              </label>
              <input
                id="manual-title"
                type="text"
                required
                value={manualTitle}
                onChange={(event) => setManualTitle(event.target.value)}
                placeholder="Ex: Jeanne Dielman, 23 quai du Commerce, 1080 Bruxelles"
                className="mt-1.5 w-full rounded-[2px] border border-[#2E2E34] bg-[#141416] px-3.5 py-2.5 text-sm text-[#F2EDE4] placeholder:text-[#A8A298]/50 focus:border-[#7E2A38] focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="sm:col-span-2">
                <label
                  htmlFor="manual-director"
                  className="block text-[11px] uppercase tracking-[0.14em] text-[#A8A298]"
                >
                  Direção
                </label>
                <input
                  id="manual-director"
                  type="text"
                  value={manualDirector}
                  onChange={(event) => setManualDirector(event.target.value)}
                  placeholder="Ex: Chantal Akerman"
                  className="mt-1.5 w-full rounded-[2px] border border-[#2E2E34] bg-[#141416] px-3.5 py-2.5 text-sm text-[#F2EDE4] placeholder:text-[#A8A298]/50 focus:border-[#7E2A38] focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="manual-year"
                  className="block text-[11px] uppercase tracking-[0.14em] text-[#A8A298]"
                >
                  Ano
                </label>
                <input
                  id="manual-year"
                  type="number"
                  min={1888}
                  max={2100}
                  value={manualYear}
                  onChange={(event) => setManualYear(event.target.value)}
                  placeholder="1975"
                  className="mt-1.5 w-full rounded-[2px] border border-[#2E2E34] bg-[#141416] px-3.5 py-2.5 text-sm text-[#F2EDE4] placeholder:text-[#A8A298]/50 focus:border-[#7E2A38] focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="manual-poster"
                className="block text-[11px] uppercase tracking-[0.14em] text-[#A8A298]"
              >
                URL do pôster (opcional, https://)
              </label>
              <input
                id="manual-poster"
                type="url"
                value={manualPosterUrl}
                onChange={(event) => setManualPosterUrl(event.target.value)}
                placeholder="https://..."
                className="mt-1.5 w-full rounded-[2px] border border-[#2E2E34] bg-[#141416] px-3.5 py-2.5 text-sm text-[#F2EDE4] placeholder:text-[#A8A298]/50 focus:border-[#7E2A38] focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="manual-overview"
                className="block text-[11px] uppercase tracking-[0.14em] text-[#A8A298]"
              >
                Sinopse
              </label>
              <textarea
                id="manual-overview"
                rows={3}
                value={manualOverview}
                onChange={(event) => setManualOverview(event.target.value)}
                placeholder="Breve descrição ou nota de curadoria..."
                className="mt-1.5 w-full rounded-[2px] border border-[#2E2E34] bg-[#141416] px-3.5 py-2.5 text-sm text-[#F2EDE4] placeholder:text-[#A8A298]/50 focus:border-[#7E2A38] focus:outline-none"
              />
            </div>

            <div>
              <p className="text-[11px] uppercase tracking-[0.14em] text-[#A8A298]">Status</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {STATUS_OPTIONS.map((option) => (
                  <button
                    key={option}
                    type="button"
                    onClick={() => handleStatusChange(option)}
                    className={`rounded-[2px] border px-3.5 py-2 text-xs uppercase tracking-[0.12em] transition-colors cursor-pointer ${
                      status === option
                        ? 'border-[#7E2A38] bg-[#7E2A38] text-[#F2EDE4]'
                        : 'border-[#2E2E34] bg-[#141416] text-[#A8A298] hover:text-[#F2EDE4]'
                    }`}
                  >
                    {STATUS_LABELS[option]}
                  </button>
                ))}
              </div>
            </div>

            {status === 'watched' ? (
              <div>
                <p className="text-[11px] uppercase tracking-[0.14em] text-[#A8A298]">Avaliação</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {RATING_OPTIONS.map((option) => (
                    <button
                      key={option}
                      type="button"
                      onClick={() => setRating(rating === option ? null : option)}
                      className={`rounded-[2px] border px-3.5 py-2 text-xs uppercase tracking-[0.12em] transition-colors cursor-pointer ${
                        rating === option
                          ? 'border-[#7E2A38] bg-[#252529] text-[#F2EDE4]'
                          : 'border-[#2E2E34] bg-[#141416] text-[#A8A298] hover:text-[#F2EDE4]'
                      }`}
                    >
                      {RATING_LABELS[option]}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}

            <TagInput
              tags={tags}
              onChange={setTags}
              suggestions={existingTags}
              disabled={saving}
              inputId="manual-tags-input"
            />

            {saveError ? (
              <p role="alert" className="border-l-2 border-[#7E2A38] pl-3 text-xs text-[#F2EDE4]">
                {saveError}
              </p>
            ) : null}

            <div className="flex justify-end border-t border-[#2E2E34] pt-5">
              <button
                type="submit"
                disabled={saving}
                className="rounded-[2px] border border-[#7E2A38] bg-[#7E2A38] px-6 py-2.5 text-xs font-medium uppercase tracking-[0.16em] text-[#F2EDE4] hover:border-[#943444] hover:bg-[#943444] disabled:opacity-60 cursor-pointer"
              >
                {saving ? 'Salvando...' : 'Salvar filme'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
