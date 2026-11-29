'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { RATING_LABELS, STATUS_LABELS } from '@/lib/constants';
import type {
  MovieDTO,
  MovieListSummaryDTO,
  MovieRating,
  MovieStatus,
  TagCountDTO,
  WatchProviderItemDTO,
  WatchProvidersDTO,
} from '@/lib/types';
import { PosterArtwork } from '@/components/PosterArtwork';
import { TagInput } from '@/components/TagInput';

interface MovieDetailDrawerProps {
  movie: MovieDTO;
  existingTags: TagCountDTO[];
  onClose: () => void;
  onUpdated: (movie: MovieDTO) => void;
  onDeleted: (movieId: string) => void;
  onUnauthorized: () => void;
}

const STATUS_OPTIONS: MovieStatus[] = ['want_to_watch', 'watched'];
const RATING_OPTIONS: MovieRating[] = ['disliked', 'liked', 'loved'];

export function MovieDetailDrawer({
  movie,
  existingTags,
  onClose,
  onUpdated,
  onDeleted,
  onUnauthorized,
}: MovieDetailDrawerProps) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [editingMeta, setEditingMeta] = useState(false);

  const [editTitle, setEditTitle] = useState(movie.title);
  const [editDirector, setEditDirector] = useState(movie.director ?? '');
  const [editYear, setEditYear] = useState(movie.releaseYear ? String(movie.releaseYear) : '');
  const [editPosterUrl, setEditPosterUrl] = useState(movie.posterUrl ?? '');
  const [editOverview, setEditOverview] = useState(movie.overview ?? '');

  const [providers, setProviders] = useState<WatchProvidersDTO | null>(null);
  const [loadingProviders, setLoadingProviders] = useState(Boolean(movie.tmdbId));
  const [providersError, setProvidersError] = useState(false);

  const [ownedLists, setOwnedLists] = useState<MovieListSummaryDTO[]>([]);
  const [loadingLists, setLoadingLists] = useState(true);
  const [togglingListId, setTogglingListId] = useState<string | null>(null);

  useEffect(() => {
    if (!movie.tmdbId) {
      return;
    }

    let active = true;

    async function loadProviders() {
      try {
        const res = await fetch(
          `/api/tmdb/movie/${movie.tmdbId}/providers?title=${encodeURIComponent(movie.title)}`,
        );
        if (!active) return;
        if (!res.ok) {
          setProvidersError(true);
          return;
        }
        const data = (await res.json().catch(() => null)) as {
          providers?: WatchProvidersDTO;
        } | null;
        if (!active) return;
        setProviders(data?.providers ?? null);
      } catch {
        if (active) setProvidersError(true);
      } finally {
        if (active) setLoadingProviders(false);
      }
    }

    void loadProviders();
    return () => {
      active = false;
    };
  }, [movie.title, movie.tmdbId]);

  useEffect(() => {
    let active = true;

    async function loadLists() {
      try {
        const res = await fetch(`/api/lists?movieId=${encodeURIComponent(movie.id)}`);
        if (!active || !res.ok) {
          return;
        }
        const data = (await res.json().catch(() => null)) as {
          lists?: MovieListSummaryDTO[];
        } | null;
        if (!active || !data?.lists) return;
        setOwnedLists(data.lists);
      } catch {
        // Silent fallback when lists endpoint is not mocked
      } finally {
        if (active) setLoadingLists(false);
      }
    }

    void loadLists();
    return () => {
      active = false;
    };
  }, [movie.id]);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape' && !saving) {
        onClose();
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose, saving]);

  function handleToggleEditMeta() {
    if (!editingMeta) {
      setEditTitle(movie.title);
      setEditDirector(movie.director ?? '');
      setEditYear(movie.releaseYear ? String(movie.releaseYear) : '');
      setEditPosterUrl(movie.posterUrl ?? '');
      setEditOverview(movie.overview ?? '');
      setError(null);
    }
    setEditingMeta((current) => !current);
  }

  async function patchMovie(payload: Record<string, unknown>): Promise<boolean> {
    setSaving(true);
    setError(null);

    try {
      const response = await fetch(`/api/movies/${movie.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      if (response.status === 401) {
        onUnauthorized();
        return false;
      }

      const data = (await response.json().catch(() => null)) as {
        movie?: MovieDTO;
        error?: string;
      } | null;

      if (!response.ok || !data?.movie) {
        setError(data?.error || 'Não foi possível atualizar o filme.');
        return false;
      }

      onUpdated(data.movie);
      return true;
    } catch {
      setError('Erro de conexão ao atualizar o filme.');
      return false;
    } finally {
      setSaving(false);
    }
  }

  function handleStatusChange(nextStatus: MovieStatus) {
    if (nextStatus === movie.status) return;
    if (nextStatus === 'want_to_watch') {
      void patchMovie({ status: 'want_to_watch', rating: null });
    } else {
      void patchMovie({ status: 'watched' });
    }
  }

  function handleRatingChange(nextRating: MovieRating) {
    if (movie.status !== 'watched') return;
    const target = movie.rating === nextRating ? null : nextRating;
    void patchMovie({ rating: target });
  }

  function handleTagsChange(nextTags: string[]) {
    void patchMovie({ tags: nextTags });
  }

  async function handleToggleListMembership(list: MovieListSummaryDTO) {
    if (togglingListId) return;
    setTogglingListId(list.id);
    setError(null);
    const currentlyInList = Boolean(list.containsMovie);

    setOwnedLists((prev) =>
      prev.map((item) =>
        item.id === list.id ? { ...item, containsMovie: !currentlyInList } : item,
      ),
    );

    try {
      const url = currentlyInList
        ? `/api/lists/${list.id}/items?movieId=${encodeURIComponent(movie.id)}`
        : `/api/lists/${list.id}/items`;

      const res = await fetch(url, {
        method: currentlyInList ? 'DELETE' : 'POST',
        headers: currentlyInList ? undefined : { 'Content-Type': 'application/json' },
        body: currentlyInList ? undefined : JSON.stringify({ movieId: movie.id }),
      });

      if (res.status === 401) {
        onUnauthorized();
        return;
      }

      if (!res.ok) {
        const data = (await res.json().catch(() => null)) as { error?: string } | null;
        setError(data?.error || 'Não foi possível atualizar a lista.');
        setOwnedLists((prev) =>
          prev.map((item) =>
            item.id === list.id ? { ...item, containsMovie: currentlyInList } : item,
          ),
        );
        return;
      }
    } catch {
      setError('Erro de conexão ao atualizar a lista.');
      setOwnedLists((prev) =>
        prev.map((item) =>
          item.id === list.id ? { ...item, containsMovie: currentlyInList } : item,
        ),
      );
    } finally {
      setTogglingListId(null);
    }
  }

  async function handleSaveMetadata(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const title = editTitle.trim();
    if (!title) {
      setError('O título não pode ficar vazio.');
      return;
    }

    let parsedYear: number | null = null;
    if (editYear.trim()) {
      const numericYear = Number(editYear.trim());
      if (!Number.isInteger(numericYear) || numericYear < 1888 || numericYear > 2100) {
        setError('Informe um ano válido entre 1888 e 2100.');
        return;
      }
      parsedYear = numericYear;
    }

    const trimmedPoster = editPosterUrl.trim();
    if (trimmedPoster && !trimmedPoster.startsWith('https://')) {
      setError('A URL do pôster deve começar com https://');
      return;
    }

    const ok = await patchMovie({
      title,
      director: editDirector.trim() || null,
      releaseYear: parsedYear,
      posterUrl: trimmedPoster || null,
      overview: editOverview.trim() || null,
    });

    if (ok) {
      setEditingMeta(false);
    }
  }

  async function handleDelete() {
    setSaving(true);
    setError(null);

    try {
      const response = await fetch(`/api/movies/${movie.id}`, {
        method: 'DELETE',
      });

      if (response.status === 401) {
        onUnauthorized();
        return;
      }

      if (!response.ok) {
        const data = (await response.json().catch(() => null)) as { error?: string } | null;
        setError(data?.error || 'Não foi possível remover o filme.');
        return;
      }

      onDeleted(movie.id);
    } catch {
      setError('Erro de conexão ao remover o filme.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-[#141416]/90"
      onClick={(event) => {
        if (event.target === event.currentTarget && !saving) {
          onClose();
        }
      }}
    >
      <aside
        role="dialog"
        aria-modal="true"
        aria-labelledby="detail-movie-title"
        className="h-full w-full max-w-xl overflow-y-auto border-l border-[#2E2E34] bg-[#1E1E21] p-6 sm:p-8"
      >
        <div className="flex items-center justify-between gap-4 border-b border-[#2E2E34] pb-4">
          <span className="text-[11px] uppercase tracking-[0.18em] text-[#A8A298]">
            {movie.source === 'tmdb' ? 'Ficha · TMDB' : 'Ficha · Registro manual'}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleToggleEditMeta}
              disabled={saving}
              className="rounded-[2px] border border-[#2E2E34] bg-[#252529] px-3 py-1.5 text-xs uppercase tracking-[0.12em] text-[#A8A298] hover:border-[#A8A298] hover:text-[#F2EDE4] cursor-pointer"
            >
              {editingMeta ? 'Cancelar edição' : 'Editar dados'}
            </button>
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="rounded-[2px] border border-[#2E2E34] bg-[#252529] px-3 py-1.5 text-xs uppercase tracking-[0.12em] text-[#A8A298] hover:border-[#A8A298] hover:text-[#F2EDE4] cursor-pointer"
            >
              Fechar
            </button>
          </div>
        </div>

        <div className="mt-6 flex flex-col sm:flex-row gap-6">
          <div className="w-36 sm:w-40 shrink-0">
            <PosterArtwork
              title={movie.title}
              director={movie.director}
              releaseYear={movie.releaseYear}
              posterUrl={movie.posterUrl}
              priority
            />
          </div>

          <div className="min-w-0 flex-1">
            <h2
              id="detail-movie-title"
              className="font-serif text-3xl font-medium leading-tight text-[#F2EDE4] break-words"
            >
              {movie.title}
            </h2>

            {movie.originalTitle && movie.originalTitle !== movie.title ? (
              <p className="mt-1 font-serif italic text-base text-[#A8A298]">
                {movie.originalTitle}
              </p>
            ) : null}

            <dl className="mt-4 space-y-1.5 text-sm">
              <div className="flex gap-2">
                <dt className="text-[#A8A298]">Direção:</dt>
                <dd className="text-[#F2EDE4]">{movie.director || 'Não informada'}</dd>
              </div>
              <div className="flex gap-2">
                <dt className="text-[#A8A298]">Ano:</dt>
                <dd className="text-[#F2EDE4]">{movie.releaseYear ?? 'Não informado'}</dd>
              </div>
            </dl>
          </div>
        </div>

        {editingMeta ? (
          <form
            onSubmit={handleSaveMetadata}
            className="mt-6 space-y-4 border border-[#2E2E34] bg-[#141416] p-5 rounded-[2px]"
          >
            <div>
              <label
                htmlFor="edit-title"
                className="block text-[11px] uppercase tracking-[0.14em] text-[#A8A298]"
              >
                Título *
              </label>
              <input
                id="edit-title"
                type="text"
                required
                value={editTitle}
                onChange={(event) => setEditTitle(event.target.value)}
                className="mt-1.5 w-full rounded-[2px] border border-[#2E2E34] bg-[#1E1E21] px-3 py-2 text-sm text-[#F2EDE4] focus:border-[#7E2A38] focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label
                  htmlFor="edit-director"
                  className="block text-[11px] uppercase tracking-[0.14em] text-[#A8A298]"
                >
                  Direção
                </label>
                <input
                  id="edit-director"
                  type="text"
                  value={editDirector}
                  onChange={(event) => setEditDirector(event.target.value)}
                  className="mt-1.5 w-full rounded-[2px] border border-[#2E2E34] bg-[#1E1E21] px-3 py-2 text-sm text-[#F2EDE4] focus:border-[#7E2A38] focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="edit-year"
                  className="block text-[11px] uppercase tracking-[0.14em] text-[#A8A298]"
                >
                  Ano
                </label>
                <input
                  id="edit-year"
                  type="number"
                  min={1888}
                  max={2100}
                  value={editYear}
                  onChange={(event) => setEditYear(event.target.value)}
                  className="mt-1.5 w-full rounded-[2px] border border-[#2E2E34] bg-[#1E1E21] px-3 py-2 text-sm text-[#F2EDE4] focus:border-[#7E2A38] focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="edit-poster"
                className="block text-[11px] uppercase tracking-[0.14em] text-[#A8A298]"
              >
                URL do pôster (https://)
              </label>
              <input
                id="edit-poster"
                type="url"
                value={editPosterUrl}
                onChange={(event) => setEditPosterUrl(event.target.value)}
                className="mt-1.5 w-full rounded-[2px] border border-[#2E2E34] bg-[#1E1E21] px-3 py-2 text-sm text-[#F2EDE4] focus:border-[#7E2A38] focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="edit-overview"
                className="block text-[11px] uppercase tracking-[0.14em] text-[#A8A298]"
              >
                Sinopse
              </label>
              <textarea
                id="edit-overview"
                rows={4}
                value={editOverview}
                onChange={(event) => setEditOverview(event.target.value)}
                className="mt-1.5 w-full rounded-[2px] border border-[#2E2E34] bg-[#1E1E21] px-3 py-2 text-sm text-[#F2EDE4] focus:border-[#7E2A38] focus:outline-none"
              />
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={saving}
                className="rounded-[2px] border border-[#7E2A38] bg-[#7E2A38] px-5 py-2 text-xs font-medium uppercase tracking-[0.14em] text-[#F2EDE4] hover:border-[#943444] hover:bg-[#943444] disabled:opacity-60 cursor-pointer"
              >
                {saving ? 'Salvando...' : 'Salvar alterações'}
              </button>
            </div>
          </form>
        ) : (
          <div className="mt-6 border-t border-[#2E2E34] pt-5">
            <p className="text-[11px] uppercase tracking-[0.14em] text-[#A8A298]">Sinopse</p>
            <p className="mt-2 text-sm leading-relaxed text-[#F2EDE4]/90">
              {movie.overview || 'Sinopse não disponível.'}
            </p>
          </div>
        )}

        <div className="mt-6 space-y-6 border-t border-[#2E2E34] pt-6">
          <div>
            <p className="text-[11px] uppercase tracking-[0.14em] text-[#A8A298]">Status</p>
            <div className="mt-2.5 flex flex-wrap gap-2">
              {STATUS_OPTIONS.map((option) => {
                const active = movie.status === option;
                return (
                  <button
                    key={option}
                    type="button"
                    disabled={saving}
                    aria-pressed={active}
                    onClick={() => handleStatusChange(option)}
                    className={`rounded-[2px] border px-4 py-2 text-xs uppercase tracking-[0.14em] transition-colors cursor-pointer ${
                      active
                        ? 'border-[#7E2A38] bg-[#7E2A38] text-[#F2EDE4]'
                        : 'border-[#2E2E34] bg-[#141416] text-[#A8A298] hover:border-[#A8A298] hover:text-[#F2EDE4]'
                    }`}
                  >
                    {STATUS_LABELS[option]}
                  </button>
                );
              })}
            </div>
          </div>

          {movie.status === 'watched' ? (
            <div>
              <p className="text-[11px] uppercase tracking-[0.14em] text-[#A8A298]">Avaliação</p>
              <div className="mt-2.5 flex flex-wrap gap-2">
                {RATING_OPTIONS.map((option) => {
                  const active = movie.rating === option;
                  return (
                    <button
                      key={option}
                      type="button"
                      disabled={saving}
                      aria-pressed={active}
                      onClick={() => handleRatingChange(option)}
                      className={`rounded-[2px] border px-4 py-2 text-xs uppercase tracking-[0.12em] transition-colors cursor-pointer ${
                        active
                          ? 'border-[#7E2A38] bg-[#252529] text-[#F2EDE4]'
                          : 'border-[#2E2E34] bg-[#141416] text-[#A8A298] hover:border-[#A8A298] hover:text-[#F2EDE4]'
                      }`}
                    >
                      {RATING_LABELS[option]}
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}

          <TagInput
            tags={movie.tags.map((tag) => tag.name)}
            onChange={handleTagsChange}
            suggestions={existingTags}
            disabled={saving}
            inputId="detail-tags-input"
          />

          {movie.otherProfiles && movie.otherProfiles.length > 0 ? (
            <div className="border-t border-[#2E2E34] pt-5">
              <p className="text-[11px] uppercase tracking-[0.14em] text-[#A8A298]">
                Outros perfis
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                {movie.otherProfiles.map((other) => (
                  <span
                    key={other.profileId}
                    className="rounded-[2px] border border-[#2E2E34] bg-[#141416] px-2.5 py-1 text-xs text-[#F2EDE4]"
                  >
                    <span className="text-[#A8A298]">{other.name}: </span>
                    {other.rating ? RATING_LABELS[other.rating] : STATUS_LABELS[other.status]}
                  </span>
                ))}
              </div>
            </div>
          ) : null}

          <div className="border-t border-[#2E2E34] pt-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11px] uppercase tracking-[0.14em] text-[#A8A298]">
                Onde assistir (Brasil)
              </p>
              {providers?.tmdbWatchUrl ? (
                <a
                  href={providers.tmdbWatchUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[11px] uppercase tracking-[0.12em] text-[#A8A298] hover:text-[#F2EDE4] underline"
                >
                  TMDB / JustWatch
                </a>
              ) : null}
            </div>

            {!movie.tmdbId ? (
              <p className="text-xs text-[#A8A298]">
                Cadastro manual sem vínculo TMDB — disponibilidade indisponível.
              </p>
            ) : loadingProviders ? (
              <p className="text-xs text-[#A8A298]">Consultando disponibilidade no Brasil...</p>
            ) : providersError ? (
              <p className="text-xs text-[#A8A298]">
                Não foi possível consultar provedores no momento.
              </p>
            ) : providers &&
              (providers.flatrate.length > 0 ||
                providers.free.length > 0 ||
                providers.rent.length > 0 ||
                providers.buy.length > 0) ? (
              <div className="space-y-3">
                {(
                  [
                    ['Assinatura', providers.flatrate],
                    ['Grátis', providers.free],
                    ['Aluguel', providers.rent],
                    ['Compra', providers.buy],
                  ] as Array<[string, WatchProviderItemDTO[]]>
                )
                  .filter(([, group]) => group.length > 0)
                  .map(([groupLabel, group]) => (
                    <div key={groupLabel} className="space-y-1.5">
                      <p className="text-[10px] uppercase tracking-[0.14em] text-[#A8A298]">
                        {groupLabel}
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {group.map((provider) => (
                          <a
                            key={`${groupLabel}-${provider.providerId}-${provider.name}`}
                            href={provider.watchUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-2 rounded-[2px] border border-[#2E2E34] bg-[#141416] px-3 py-1.5 text-xs text-[#F2EDE4] hover:border-[#7E2A38] transition-colors"
                          >
                            <span>Assistir · {provider.name}</span>
                          </a>
                        ))}
                      </div>
                    </div>
                  ))}
              </div>
            ) : (
              <p className="text-xs text-[#A8A298]">
                Nenhuma opção registrada no Brasil no momento via JustWatch.
              </p>
            )}
          </div>

          {!loadingLists && ownedLists.length > 0 ? (
            <div className="border-t border-[#2E2E34] pt-5 space-y-2.5">
              <p className="text-[11px] uppercase tracking-[0.14em] text-[#A8A298]">
                Adicionar à lista
              </p>
              <div className="space-y-1.5">
                {ownedLists.map((list) => (
                  <label
                    key={list.id}
                    className="flex items-center gap-2.5 text-xs text-[#F2EDE4] cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={Boolean(list.containsMovie)}
                      disabled={togglingListId === list.id}
                      onChange={() => void handleToggleListMembership(list)}
                      className="h-4 w-4 accent-[#7E2A38]"
                    />
                    <span>{list.title}</span>
                  </label>
                ))}
              </div>
            </div>
          ) : null}

          {error ? (
            <p role="alert" className="border-l-2 border-[#7E2A38] pl-3 text-xs text-[#F2EDE4]">
              {error}
            </p>
          ) : null}
        </div>

        <div className="mt-8 border-t border-[#2E2E34] pt-6">
          {confirmDelete ? (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border border-[#7E2A38] bg-[#141416] p-4 rounded-[2px]">
              <p className="text-xs text-[#F2EDE4]">
                Remover este título permanentemente do acervo?
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  disabled={saving}
                  className="rounded-[2px] border border-[#2E2E34] bg-[#252529] px-3 py-1.5 text-xs uppercase tracking-[0.12em] text-[#A8A298] hover:text-[#F2EDE4] cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={handleDelete}
                  disabled={saving}
                  className="rounded-[2px] border border-[#7E2A38] bg-[#7E2A38] px-3.5 py-1.5 text-xs uppercase tracking-[0.12em] text-[#F2EDE4] hover:bg-[#943444] cursor-pointer"
                >
                  {saving ? 'Removendo...' : 'Confirmar remoção'}
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              disabled={saving}
              className="rounded-[2px] border border-[#2E2E34] bg-[#141416] px-4 py-2 text-xs uppercase tracking-[0.14em] text-[#A8A298] hover:border-[#7E2A38] hover:text-[#F2EDE4] transition-colors cursor-pointer"
            >
              Remover do acervo
            </button>
          )}
        </div>
      </aside>
    </div>
  );
}
