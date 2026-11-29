'use client';

import {
  useCallback,
  useDeferredValue,
  useEffect,
  useRef,
  useState,
} from 'react';
import { useRouter } from 'next/navigation';
import type { MovieDTO, MovieStatus, TagCountDTO } from '@/lib/types';
import { AddMovieModal } from '@/components/AddMovieModal';
import { DrawSpotlightModal } from '@/components/DrawSpotlightModal';
import { EditorialNav } from '@/components/EditorialNav';
import { MovieDetailDrawer } from '@/components/MovieDetailDrawer';
import { PosterGrid } from '@/components/PosterGrid';

type StatusFilter = 'all' | MovieStatus;

const STATUS_TABS: { value: StatusFilter; label: string }[] = [
  { value: 'all', label: 'Todos' },
  { value: 'want_to_watch', label: 'Quero ver' },
  { value: 'watched', label: 'Assistido' },
];

export function CinematecaApp() {
  const router = useRouter();

  const [movies, setMovies] = useState<MovieDTO[]>([]);
  const [catalogTags, setCatalogTags] = useState<TagCountDTO[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [wantToWatchCount, setWantToWatchCount] = useState(0);
  const [initialLoaded, setInitialLoaded] = useState(false);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [tagFilter, setTagFilter] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const deferredSearch = useDeferredValue(searchQuery);

  const [showAddModal, setShowAddModal] = useState(false);
  const [showDrawModal, setShowDrawModal] = useState(false);
  const [selectedMovie, setSelectedMovie] = useState<MovieDTO | null>(null);
  const [loggingOut, setLoggingOut] = useState(false);

  const fetchIdRef = useRef(0);

  const handleUnauthorized = useCallback(() => {
    router.replace('/pin');
  }, [router]);

  const fetchSummary = useCallback(async () => {
    try {
      const response = await fetch('/api/movies');
      if (response.status === 401) {
        handleUnauthorized();
        return;
      }
      if (!response.ok) return;

      const data = (await response.json().catch(() => null)) as {
        movies?: MovieDTO[];
        tags?: TagCountDTO[];
      } | null;

      if (!data?.movies) return;
      setTotalCount(data.movies.length);
      setWantToWatchCount(
        data.movies.filter((movie) => movie.status === 'want_to_watch').length
      );
      setCatalogTags(data.tags ?? []);
      setInitialLoaded(true);
    } catch {
      // Non-fatal background summary sync
    }
  }, [handleUnauthorized]);

  const fetchCatalog = useCallback(
    async (
      nextStatus: StatusFilter,
      nextTag: string | null,
      nextQuery: string,
      alsoRefreshSummary = false
    ) => {
      const requestId = ++fetchIdRef.current;

      const params = new URLSearchParams();
      if (nextStatus !== 'all') params.set('status', nextStatus);
      if (nextTag) params.set('tag', nextTag);
      const trimmed = nextQuery.trim();
      if (trimmed) params.set('q', trimmed);

      const qs = params.toString();
      const isUnfiltered = !qs;

      try {
        const filteredPromise = fetch(`/api/movies${qs ? `?${qs}` : ''}`);
        const summaryPromise =
          alsoRefreshSummary && !isUnfiltered ? fetchSummary() : Promise.resolve();

        const [response] = await Promise.all([filteredPromise, summaryPromise]);

        if (requestId !== fetchIdRef.current) return;

        if (response.status === 401) {
          handleUnauthorized();
          return;
        }

        const data = (await response.json().catch(() => null)) as {
          movies?: MovieDTO[];
          tags?: TagCountDTO[];
          error?: string;
        } | null;

        if (!response.ok || !data?.movies) {
          setError(data?.error || 'Não foi possível carregar o acervo.');
          return;
        }

        setError(null);
        setMovies(data.movies);

        if (isUnfiltered) {
          setTotalCount(data.movies.length);
          setWantToWatchCount(
            data.movies.filter((movie) => movie.status === 'want_to_watch').length
          );
          setCatalogTags(data.tags ?? []);
          setInitialLoaded(true);
        } else if (!initialLoaded && data.tags) {
          setCatalogTags(data.tags);
        }
      } catch {
        if (requestId !== fetchIdRef.current) return;
        setError('Erro de conexão ao carregar a cinemateca.');
      } finally {
        if (requestId === fetchIdRef.current) {
          setLoading(false);
        }
      }
    },
    [fetchSummary, handleUnauthorized, initialLoaded]
  );

  const loadCatalog = useCallback(
    async (
      nextStatus: StatusFilter,
      nextTag: string | null,
      nextQuery: string,
      alsoRefreshSummary = false
    ) => {
      setLoading(true);
      setError(null);
      await fetchCatalog(nextStatus, nextTag, nextQuery, alsoRefreshSummary);
    },
    [fetchCatalog]
  );

  useEffect(() => {
    let cancelled = false;
    const params = new URLSearchParams();
    if (statusFilter !== 'all') params.set('status', statusFilter);
    if (tagFilter) params.set('tag', tagFilter);
    const trimmed = deferredSearch.trim();
    if (trimmed) params.set('q', trimmed);

    const qs = params.toString();
    const isUnfiltered = !qs;

    fetch(`/api/movies${qs ? `?${qs}` : ''}`)
      .then(async (response) => {
        if (cancelled) return;
        if (response.status === 401) {
          handleUnauthorized();
          return;
        }
        const data = (await response.json().catch(() => null)) as {
          movies?: MovieDTO[];
          tags?: TagCountDTO[];
          error?: string;
        } | null;
        if (cancelled) return;
        if (!response.ok || !data?.movies) {
          setError(data?.error || 'Não foi possível carregar o acervo.');
          return;
        }

        setError(null);
        setMovies(data.movies);

        if (isUnfiltered) {
          setTotalCount(data.movies.length);
          setWantToWatchCount(
            data.movies.filter((movie) => movie.status === 'want_to_watch').length
          );
          setCatalogTags(data.tags ?? []);
          setInitialLoaded(true);
        } else if (data.tags) {
          setCatalogTags((prev) => (prev.length === 0 ? data.tags ?? [] : prev));
        }
      })
      .catch(() => {
        if (!cancelled) {
          setError('Erro de conexão ao carregar a cinemateca.');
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
  }, [statusFilter, tagFilter, deferredSearch, handleUnauthorized]);

  async function handleLogout() {
    setLoggingOut(true);
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
    } finally {
      router.replace('/pin');
      router.refresh();
    }
  }

  function handleClearFilters() {
    setStatusFilter('all');
    setTagFilter(null);
    setSearchQuery('');
  }

  function handleMovieAdded(created: MovieDTO) {
    setShowAddModal(false);
    setSelectedMovie(created);
    void loadCatalog(statusFilter, tagFilter, deferredSearch, true);
  }

  function handleMovieUpdated(updated: MovieDTO) {
    setSelectedMovie((current) => (current?.id === updated.id ? updated : current));
    void loadCatalog(statusFilter, tagFilter, deferredSearch, true);
  }

  function handleMovieDeleted(deletedId: string) {
    setSelectedMovie((current) => (current?.id === deletedId ? null : current));
    void loadCatalog(statusFilter, tagFilter, deferredSearch, true);
  }

  const hasActiveFilters =
    statusFilter !== 'all' || Boolean(tagFilter) || searchQuery.trim().length > 0;

  return (
    <div className="min-h-screen bg-[#141416] text-[#F2EDE4]">
      <div className="mx-auto max-w-7xl px-6 md:px-12 py-8 md:py-14">
        <header className="border-b border-[#2E2E34] pb-8">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
            <div className="min-w-0">
              <EditorialNav
                active="acervo"
                onProfileChanged={() => {
                  setSelectedMovie(null);
                  void loadCatalog(statusFilter, tagFilter, deferredSearch, true);
                }}
              />
              <p className="text-[11px] uppercase tracking-[0.22em] text-[#A8A298]">
                Arquivo cinematográfico
              </p>
              <h1 className="mt-2 font-serif text-4xl sm:text-5xl font-medium tracking-tight text-[#F2EDE4]">
                Cinemateca Pessoal
              </h1>
              <p className="mt-2.5 text-sm text-[#A8A298]">
                {initialLoaded
                  ? `${totalCount} ${totalCount === 1 ? 'filme' : 'filmes'} · ${wantToWatchCount} quero ver`
                  : 'Carregando acervo...'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => setShowAddModal(true)}
                className="rounded-[2px] border border-[#7E2A38] bg-[#7E2A38] px-4 py-2.5 text-xs font-medium uppercase tracking-[0.15em] text-[#F2EDE4] hover:border-[#943444] hover:bg-[#943444] transition-colors cursor-pointer"
              >
                Adicionar filme
              </button>

              <button
                type="button"
                onClick={() => setShowDrawModal(true)}
                className="rounded-[2px] border border-[#2E2E34] bg-[#1E1E21] px-4 py-2.5 text-xs uppercase tracking-[0.15em] text-[#F2EDE4] hover:border-[#A8A298] transition-colors cursor-pointer"
              >
                O que assistir hoje?
              </button>

              <button
                type="button"
                onClick={handleLogout}
                disabled={loggingOut}
                className="rounded-[2px] border border-[#2E2E34] bg-[#141416] px-3.5 py-2.5 text-xs uppercase tracking-[0.15em] text-[#A8A298] hover:border-[#A8A298] hover:text-[#F2EDE4] transition-colors disabled:opacity-50 cursor-pointer"
              >
                {loggingOut ? 'Saindo...' : 'Sair'}
              </button>
            </div>
          </div>

          <nav
            aria-label="Filtros do acervo"
            className="mt-8 flex flex-col md:flex-row md:items-center justify-between gap-4 border-t border-[rgba(242,237,228,0.12)] pt-5"
          >
            <div className="flex flex-wrap items-center gap-6" role="tablist" aria-label="Status">
              {STATUS_TABS.map((tab) => {
                const active = statusFilter === tab.value;
                return (
                  <button
                    key={tab.value}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setStatusFilter(tab.value)}
                    className={`border-b-2 pb-1.5 text-xs uppercase tracking-[0.16em] transition-colors cursor-pointer ${
                      active
                        ? 'border-[#7E2A38] text-[#F2EDE4] font-medium'
                        : 'border-transparent text-[#A8A298] hover:text-[#F2EDE4]'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            <div className="w-full md:w-72">
              <label htmlFor="archive-search" className="sr-only">
                Filtrar por título ou direção
              </label>
              <input
                id="archive-search"
                type="search"
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
                placeholder="Filtrar por título ou direção..."
                className="w-full rounded-[2px] border border-[#2E2E34] bg-[#1E1E21] px-3.5 py-2 text-sm text-[#F2EDE4] placeholder:text-[#A8A298]/60 focus:border-[#7E2A38] focus:outline-none"
              />
            </div>
          </nav>

          {catalogTags.length > 0 ? (
            <div
              aria-label="Filtro rápido por tags de clima"
              className="mt-4 flex flex-wrap items-center gap-2"
            >
              <button
                type="button"
                onClick={() => setTagFilter(null)}
                className={`rounded-[2px] border px-3 py-1 text-xs transition-colors cursor-pointer ${
                  tagFilter === null
                    ? 'border-[#7E2A38] bg-[#252529] text-[#F2EDE4]'
                    : 'border-[#2E2E34] bg-[#1E1E21] text-[#A8A298] hover:border-[#A8A298] hover:text-[#F2EDE4]'
                }`}
              >
                Todas as tags
              </button>

              {catalogTags.map((tag) => {
                const active = tagFilter === tag.slug;
                return (
                  <button
                    key={tag.id}
                    type="button"
                    onClick={() => setTagFilter(active ? null : tag.slug)}
                    className={`rounded-[2px] border px-3 py-1 text-xs transition-colors cursor-pointer ${
                      active
                        ? 'border-[#7E2A38] bg-[#252529] text-[#F2EDE4]'
                        : 'border-[#2E2E34] bg-[#1E1E21] text-[#A8A298] hover:border-[#A8A298] hover:text-[#F2EDE4]'
                    }`}
                  >
                    {tag.name} · {tag.count}
                  </button>
                );
              })}
            </div>
          ) : null}
        </header>

        <main className="pt-10 pb-16">
          {error ? (
            <div
              role="alert"
              className="mb-8 flex flex-wrap items-center justify-between gap-4 border border-[#7E2A38] bg-[#1E1E21] px-5 py-4 rounded-[2px]"
            >
              <p className="text-sm text-[#F2EDE4]">{error}</p>
              <button
                type="button"
                onClick={() => void loadCatalog(statusFilter, tagFilter, deferredSearch, true)}
                className="rounded-[2px] border border-[#2E2E34] bg-[#252529] px-3.5 py-1.5 text-xs uppercase tracking-[0.12em] text-[#F2EDE4] hover:border-[#A8A298] cursor-pointer"
              >
                Tentar novamente
              </button>
            </div>
          ) : null}

          <PosterGrid
            movies={movies}
            loading={loading}
            hasActiveFilters={hasActiveFilters}
            onSelectMovie={(movie) => setSelectedMovie(movie)}
            onOpenAdd={() => setShowAddModal(true)}
            onClearFilters={handleClearFilters}
          />
        </main>
      </div>

      {showAddModal ? (
        <AddMovieModal
          existingTags={catalogTags}
          onClose={() => setShowAddModal(false)}
          onAdded={handleMovieAdded}
          onUnauthorized={handleUnauthorized}
        />
      ) : null}

      {selectedMovie ? (
        <MovieDetailDrawer
          key={selectedMovie.id}
          movie={selectedMovie}
          existingTags={catalogTags}
          onClose={() => setSelectedMovie(null)}
          onUpdated={handleMovieUpdated}
          onDeleted={handleMovieDeleted}
          onUnauthorized={handleUnauthorized}
        />
      ) : null}

      {showDrawModal ? (
        <DrawSpotlightModal
          existingTags={catalogTags}
          initialTag={tagFilter}
          onClose={() => setShowDrawModal(false)}
          onOpenMovie={(movie) => {
            setShowDrawModal(false);
            setSelectedMovie(movie);
          }}
          onMovieUpdated={handleMovieUpdated}
          onOpenAdd={() => setShowAddModal(true)}
          onUnauthorized={handleUnauthorized}
        />
      ) : null}
    </div>
  );
}
