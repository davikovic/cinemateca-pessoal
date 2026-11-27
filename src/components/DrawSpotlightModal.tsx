'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { DrawResponseDTO, MovieDTO, TagCountDTO } from '@/lib/types';
import { PosterArtwork } from '@/components/PosterArtwork';

interface DrawSpotlightModalProps {
  existingTags: TagCountDTO[];
  initialTag?: string | null;
  onClose: () => void;
  onOpenMovie: (movie: MovieDTO) => void;
  onMovieUpdated: (movie: MovieDTO) => void;
  onOpenAdd: () => void;
  onUnauthorized: () => void;
}

export function DrawSpotlightModal({
  existingTags,
  initialTag = null,
  onClose,
  onOpenMovie,
  onMovieUpdated,
  onOpenAdd,
  onUnauthorized,
}: DrawSpotlightModalProps) {
  const [selectedTag, setSelectedTag] = useState<string>(initialTag ?? '');
  const [loading, setLoading] = useState(true);
  const [markingWatched, setMarkingWatched] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<DrawResponseDTO | null>(null);
  const requestCounter = useRef(0);

  const fetchDraw = useCallback(
    async (tagSlug: string, excludeId?: string) => {
      const requestId = ++requestCounter.current;

      try {
        const params = new URLSearchParams();
        if (tagSlug) params.set('tag', tagSlug);
        if (excludeId) params.set('excludeId', excludeId);
        const query = params.toString();

        const response = await fetch(`/api/draw${query ? `?${query}` : ''}`);
        if (requestId !== requestCounter.current) return;

        if (response.status === 401) {
          onUnauthorized();
          return;
        }

        const payload = (await response.json().catch(() => null)) as
          | (DrawResponseDTO & { error?: string })
          | null;

        if (!response.ok || !payload) {
          setError(payload?.error || 'Não foi possível sortear um filme.');
          setResult(null);
          return;
        }

        setResult(payload);
      } catch {
        if (requestId !== requestCounter.current) return;
        setError('Erro de conexão ao realizar o sorteio.');
      } finally {
        if (requestId === requestCounter.current) {
          setLoading(false);
        }
      }
    },
    [onUnauthorized]
  );

  const performDraw = useCallback(
    async (tagSlug: string, excludeId?: string) => {
      setLoading(true);
      setError(null);
      await fetchDraw(tagSlug, excludeId);
    },
    [fetchDraw]
  );

  useEffect(() => {
    let cancelled = false;
    const params = new URLSearchParams();
    if (selectedTag) params.set('tag', selectedTag);
    const query = params.toString();

    fetch(`/api/draw${query ? `?${query}` : ''}`)
      .then(async (response) => {
        if (cancelled) return;
        if (response.status === 401) {
          onUnauthorized();
          return;
        }
        const payload = (await response.json().catch(() => null)) as
          | (DrawResponseDTO & { error?: string })
          | null;
        if (cancelled) return;
        if (!response.ok || !payload) {
          setError(payload?.error || 'Não foi possível sortear um filme.');
          setResult(null);
          return;
        }
        setResult(payload);
      })
      .catch(() => {
        if (!cancelled) {
          setError('Erro de conexão ao realizar o sorteio.');
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [onUnauthorized, selectedTag]);

  function handleSelectTag(nextTag: string) {
    setLoading(true);
    setError(null);
    setSelectedTag(nextTag);
  }

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape' && !markingWatched) {
        onClose();
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose, markingWatched]);

  async function handleMarkAsWatched() {
    if (!result?.movie) return;
    setMarkingWatched(true);
    setError(null);

    try {
      const response = await fetch(`/api/movies/${result.movie.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'watched' }),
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
        setError(payload?.error || 'Não foi possível atualizar o filme.');
        return;
      }

      onMovieUpdated(payload.movie);
      onOpenMovie(payload.movie);
    } catch {
      setError('Erro de conexão ao atualizar o filme.');
    } finally {
      setMarkingWatched(false);
    }
  }

  const drawnMovie = result?.movie ?? null;

  return (
    <div
      className="fixed inset-0 z-50 overflow-y-auto bg-[#141416]/90 px-4 py-6 sm:py-12"
      onClick={(event) => {
        if (event.target === event.currentTarget && !markingWatched) {
          onClose();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="draw-spotlight-title"
        className="mx-auto w-full max-w-2xl rounded-[2px] border border-[#2E2E34] bg-[#1E1E21] p-6 sm:p-8"
      >
        <div className="flex items-start justify-between gap-4 border-b border-[#2E2E34] pb-5">
          <div>
            <p className="text-[11px] uppercase tracking-[0.18em] text-[#A8A298]">
              Curadoria aleatória · Quero ver
            </p>
            <h2
              id="draw-spotlight-title"
              className="mt-1 font-serif text-2xl sm:text-3xl font-medium text-[#F2EDE4]"
            >
              O que assistir hoje?
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={markingWatched}
            className="rounded-[2px] border border-[#2E2E34] bg-[#252529] px-3 py-1.5 text-xs uppercase tracking-[0.14em] text-[#A8A298] hover:border-[#A8A298] hover:text-[#F2EDE4] cursor-pointer"
          >
            Fechar
          </button>
        </div>

        <div className="mt-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <label
            htmlFor="draw-tag-select"
            className="text-[11px] uppercase tracking-[0.14em] text-[#A8A298]"
          >
            Filtrar por clima
          </label>
          <select
            id="draw-tag-select"
            value={selectedTag}
            onChange={(event) => handleSelectTag(event.target.value)}
            disabled={loading || markingWatched}
            className="w-full sm:w-64 rounded-[2px] border border-[#2E2E34] bg-[#141416] px-3 py-2 text-sm text-[#F2EDE4] focus:border-[#7E2A38] focus:outline-none"
          >
            <option value="">Qualquer clima (todos)</option>
            {existingTags.map((tag) => (
              <option key={tag.id} value={tag.slug}>
                {tag.name} ({tag.count})
              </option>
            ))}
          </select>
        </div>

        {error ? (
          <p role="alert" className="mt-5 border-l-2 border-[#7E2A38] pl-3 text-xs text-[#F2EDE4]">
            {error}
          </p>
        ) : null}

        <div className="mt-6">
          {loading ? (
            <div className="border border-[#2E2E34] bg-[#141416] p-8 text-center rounded-[2px]">
              <p className="text-xs uppercase tracking-[0.16em] text-[#A8A298]">
                Selecionando título na lista Quero ver...
              </p>
            </div>
          ) : drawnMovie ? (
            <div className="border border-[#2E2E34] bg-[#141416] p-5 sm:p-6 rounded-[2px]">
              <div className="flex flex-col sm:flex-row gap-6">
                <div className="w-40 sm:w-44 shrink-0 mx-auto sm:mx-0">
                  <PosterArtwork
                    title={drawnMovie.title}
                    director={drawnMovie.director}
                    releaseYear={drawnMovie.releaseYear}
                    posterUrl={drawnMovie.posterUrl}
                    priority
                  />
                </div>

                <div className="min-w-0 flex-1 flex flex-col">
                  <p className="text-[11px] uppercase tracking-[0.16em] text-[#A8A298]">
                    Sugestão entre {result?.totalCandidates ?? 1}{' '}
                    {(result?.totalCandidates ?? 1) === 1 ? 'filme disponível' : 'filmes disponíveis'}
                  </p>

                  <h3 className="mt-2 font-serif text-3xl font-medium leading-tight text-[#F2EDE4] break-words">
                    {drawnMovie.title}
                  </h3>

                  {drawnMovie.originalTitle && drawnMovie.originalTitle !== drawnMovie.title ? (
                    <p className="mt-1 font-serif italic text-sm text-[#A8A298]">
                      {drawnMovie.originalTitle}
                    </p>
                  ) : null}

                  <p className="mt-2 text-xs text-[#A8A298]">
                    {[drawnMovie.director, drawnMovie.releaseYear].filter(Boolean).join(' · ') ||
                      'Sem ficha técnica'}
                  </p>

                  {drawnMovie.overview ? (
                    <p className="mt-4 text-sm leading-relaxed text-[#F2EDE4]/90 line-clamp-5">
                      {drawnMovie.overview}
                    </p>
                  ) : null}

                  {drawnMovie.tags.length > 0 ? (
                    <div className="mt-4 flex flex-wrap gap-1.5">
                      {drawnMovie.tags.map((tag) => (
                        <span
                          key={tag.id}
                          className="rounded-[2px] border border-[#2E2E34] bg-[#1E1E21] px-2.5 py-0.5 text-[11px] text-[#A8A298]"
                        >
                          {tag.name}
                        </span>
                      ))}
                    </div>
                  ) : null}
                </div>
              </div>

              <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-[#2E2E34] pt-5">
                <button
                  type="button"
                  onClick={() => void performDraw(selectedTag, drawnMovie.id)}
                  disabled={loading || markingWatched}
                  className="rounded-[2px] border border-[#2E2E34] bg-[#252529] px-4 py-2.5 text-xs uppercase tracking-[0.14em] text-[#F2EDE4] hover:border-[#A8A298] transition-colors cursor-pointer"
                >
                  Sortear outro
                </button>

                <div className="flex flex-wrap gap-2.5">
                  <button
                    type="button"
                    onClick={() => onOpenMovie(drawnMovie)}
                    disabled={markingWatched}
                    className="rounded-[2px] border border-[#2E2E34] bg-[#1E1E21] px-4 py-2.5 text-xs uppercase tracking-[0.14em] text-[#A8A298] hover:border-[#A8A298] hover:text-[#F2EDE4] transition-colors cursor-pointer"
                  >
                    Abrir ficha
                  </button>
                  <button
                    type="button"
                    onClick={handleMarkAsWatched}
                    disabled={markingWatched}
                    className="rounded-[2px] border border-[#7E2A38] bg-[#7E2A38] px-4 py-2.5 text-xs font-medium uppercase tracking-[0.14em] text-[#F2EDE4] hover:border-[#943444] hover:bg-[#943444] transition-colors cursor-pointer"
                  >
                    {markingWatched ? 'Atualizando...' : 'Marcar como assistido'}
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="border border-[#2E2E34] bg-[#141416] px-6 py-10 text-center rounded-[2px]">
              {result?.reason === 'NO_MATCH_FOR_TAG' ? (
                <>
                  <p className="text-[11px] uppercase tracking-[0.16em] text-[#A8A298]">
                    Nenhum candidato
                  </p>
                  <h3 className="mt-2 font-serif text-2xl font-medium text-[#F2EDE4]">
                    Nenhum filme em &ldquo;Quero ver&rdquo; possui esta tag
                  </h3>
                  <p className="mx-auto mt-2 max-w-md text-sm text-[#A8A298]">
                    Limpe o filtro de clima para sortear entre todos os filmes pendentes do acervo.
                  </p>
                  <button
                    type="button"
                    onClick={() => handleSelectTag('')}
                    className="mt-5 rounded-[2px] border border-[#7E2A38] bg-[#7E2A38] px-5 py-2.5 text-xs font-medium uppercase tracking-[0.14em] text-[#F2EDE4] hover:bg-[#943444] cursor-pointer"
                  >
                    Limpar filtro de tag
                  </button>
                </>
              ) : (
                <>
                  <p className="text-[11px] uppercase tracking-[0.16em] text-[#A8A298]">
                    Lista Quero ver vazia
                  </p>
                  <h3 className="mt-2 font-serif text-2xl font-medium text-[#F2EDE4]">
                    Não há filmes aguardando sessão
                  </h3>
                  <p className="mx-auto mt-2 max-w-md text-sm text-[#A8A298]">
                    Adicione títulos com o status &ldquo;Quero ver&rdquo; para usar o sorteio.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenAdd();
                    }}
                    className="mt-5 rounded-[2px] border border-[#7E2A38] bg-[#7E2A38] px-5 py-2.5 text-xs font-medium uppercase tracking-[0.14em] text-[#F2EDE4] hover:bg-[#943444] cursor-pointer"
                  >
                    Adicionar filme
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
