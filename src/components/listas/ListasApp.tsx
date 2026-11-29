'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import type { MovieDTO, MovieListDetailDTO, MovieListSummaryDTO } from '@/lib/types';
import { EditorialNav } from '@/components/EditorialNav';
import { MovieDetailDrawer } from '@/components/MovieDetailDrawer';
import { PosterArtwork } from '@/components/PosterArtwork';

export function ListasApp() {
  const router = useRouter();

  const [lists, setLists] = useState<MovieListSummaryDTO[]>([]);
  const [selectedListId, setSelectedListId] = useState<string | null>(null);
  const [detail, setDetail] = useState<MovieListDetailDTO | null>(null);

  const [loadingLists, setLoadingLists] = useState(true);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mutating, setMutating] = useState(false);

  const [modalMode, setModalMode] = useState<'closed' | 'create' | 'edit'>('closed');
  const [formTitle, setFormTitle] = useState('');
  const [formDescription, setFormDescription] = useState('');
  const [formShared, setFormShared] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [selectedMovie, setSelectedMovie] = useState<MovieDTO | null>(null);
  const [loggingOut, setLoggingOut] = useState(false);
  const [reloadTick, setReloadTick] = useState(0);

  const handleUnauthorized = useCallback(() => {
    router.replace('/pin');
  }, [router]);

  useEffect(() => {
    let active = true;

    async function loadLists() {
      try {
        const res = await fetch('/api/lists');
        if (!active) return;
        if (res.status === 401) {
          handleUnauthorized();
          return;
        }
        const data = (await res.json().catch(() => null)) as {
          lists?: MovieListSummaryDTO[];
          error?: string;
        } | null;
        if (!active) return;
        if (!res.ok || !data?.lists) {
          setError(data?.error || 'Não foi possível carregar as listas.');
          return;
        }
        setLists(data.lists);
        setSelectedListId((prev) =>
          prev && data.lists!.some((l) => l.id === prev) ? prev : data.lists![0]?.id ?? null,
        );
      } catch {
        if (active) setError('Erro de conexão ao carregar listas.');
      } finally {
        if (active) setLoadingLists(false);
      }
    }

    void loadLists();
    return () => {
      active = false;
    };
  }, [handleUnauthorized, reloadTick]);

  useEffect(() => {
    if (!selectedListId) {
      return;
    }

    let active = true;
    const targetId = selectedListId;

    async function loadDetail() {
      try {
        const res = await fetch(`/api/lists/${targetId}`);
        if (!active) return;
        if (res.status === 401) {
          handleUnauthorized();
          return;
        }
        const data = (await res.json().catch(() => null)) as {
          list?: MovieListDetailDTO;
          error?: string;
        } | null;
        if (!active) return;
        if (!res.ok || !data?.list) {
          setError(data?.error || 'Não foi possível carregar os filmes da lista.');
          return;
        }
        setDetail(data.list);
      } catch {
        if (active) setError('Erro de conexão ao carregar detalhes da lista.');
      } finally {
        if (active) setLoadingDetail(false);
      }
    }

    void loadDetail();
    return () => {
      active = false;
    };
  }, [handleUnauthorized, reloadTick, selectedListId]);

  function openCreateModal() {
    setFormTitle('');
    setFormDescription('');
    setFormShared(false);
    setFormError(null);
    setModalMode('create');
  }

  function openEditModal() {
    if (!detail || !detail.isOwner) return;
    setFormTitle(detail.title);
    setFormDescription(detail.description);
    setFormShared(detail.isShared);
    setFormError(null);
    setModalMode('edit');
  }

  async function handleSaveList(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cleanTitle = formTitle.trim();
    if (!cleanTitle) {
      setFormError('O título da lista é obrigatório.');
      return;
    }

    setMutating(true);
    setFormError(null);
    try {
      const isEdit = modalMode === 'edit' && detail;
      const url = isEdit ? `/api/lists/${detail!.id}` : '/api/lists';
      const method = isEdit ? 'PATCH' : 'POST';

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: cleanTitle,
          description: formDescription.trim(),
          isShared: formShared,
        }),
      });
      if (res.status === 401) {
        handleUnauthorized();
        return;
      }
      const data = (await res.json().catch(() => null)) as {
        list?: MovieListSummaryDTO;
        error?: string;
      } | null;
      if (!res.ok || !data?.list) {
        setFormError(data?.error || 'Não foi possível salvar a lista.');
        return;
      }

      const saved = data.list;
      setLists((prev) => {
        const exists = prev.some((l) => l.id === saved.id);
        return exists ? prev.map((l) => (l.id === saved.id ? saved : l)) : [saved, ...prev];
      });
      setSelectedListId(saved.id);
      setModalMode('closed');
      setReloadTick((t) => t + 1);
    } catch {
      setFormError('Erro de conexão ao salvar lista.');
    } finally {
      setMutating(false);
    }
  }

  async function handleDeleteList() {
    if (!detail || !detail.isOwner) return;
    setMutating(true);
    setError(null);
    try {
      const res = await fetch(`/api/lists/${detail.id}`, { method: 'DELETE' });
      if (res.status === 401) {
        handleUnauthorized();
        return;
      }
      if (!res.ok) {
        const data = (await res.json().catch(() => null)) as { error?: string } | null;
        setError(data?.error || 'Não foi possível excluir a lista.');
        return;
      }

      const remaining = lists.filter((l) => l.id !== detail.id);
      setLists(remaining);
      setSelectedListId(remaining[0]?.id ?? null);
      setDetail(null);
    } catch {
      setError('Erro de conexão ao excluir lista.');
    } finally {
      setMutating(false);
    }
  }

  async function handleMoveMovie(index: number, direction: -1 | 1) {
    if (!detail || !detail.isOwner) return;
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= detail.movies.length) return;

    const reordered = [...detail.movies];
    const [moved] = reordered.splice(index, 1);
    reordered.splice(targetIndex, 0, moved!);

    setMutating(true);
    setError(null);
    try {
      const res = await fetch(`/api/lists/${detail.id}/reorder`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ movieIds: reordered.map((m) => m.id) }),
      });
      if (res.status === 401) {
        handleUnauthorized();
        return;
      }
      const data = (await res.json().catch(() => null)) as {
        list?: MovieListDetailDTO;
        error?: string;
      } | null;
      if (!res.ok || !data?.list) {
        setError(data?.error || 'Não foi possível reordenar a lista.');
        return;
      }
      setDetail(data.list);
    } catch {
      setError('Erro de conexão ao reordenar lista.');
    } finally {
      setMutating(false);
    }
  }

  async function handleRemoveMovie(movieId: string) {
    if (!detail || !detail.isOwner) return;
    setMutating(true);
    setError(null);
    try {
      const res = await fetch(`/api/lists/${detail.id}/items?movieId=${encodeURIComponent(movieId)}`, {
        method: 'DELETE',
      });
      if (res.status === 401) {
        handleUnauthorized();
        return;
      }
      const data = (await res.json().catch(() => null)) as {
        list?: MovieListDetailDTO;
        error?: string;
      } | null;
      if (!res.ok || !data?.list) {
        setError(data?.error || 'Não foi possível remover o filme da lista.');
        return;
      }
      setDetail(data.list);
      setLists((prev) =>
        prev.map((l) =>
          l.id === detail.id ? { ...l, movieCount: data.list!.movies.length } : l,
        ),
      );
    } catch {
      setError('Erro de conexão ao remover filme da lista.');
    } finally {
      setMutating(false);
    }
  }

  async function handleLogout() {
    setLoggingOut(true);
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
    } finally {
      router.replace('/pin');
    }
  }

  const ownedLists = lists.filter((l) => l.isOwner);
  const sharedLists = lists.filter((l) => !l.isOwner);

  return (
    <div className="min-h-screen bg-[#141416] text-[#F2EDE4]">
      <div className="mx-auto max-w-7xl px-6 md:px-12 py-8 md:py-14">
        <header className="border-b border-[#2E2E34] pb-8">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
            <div className="min-w-0">
              <EditorialNav
                active="listas"
                onProfileChanged={() => {
                  setLoadingLists(true);
                  setReloadTick((t) => t + 1);
                }}
              />
              <p className="text-[11px] uppercase tracking-[0.22em] text-[#A8A298]">
                Ciclos & coleções
              </p>
              <h1 className="mt-2 font-serif text-4xl sm:text-5xl font-medium tracking-tight text-[#F2EDE4]">
                Listas da Cinemateca
              </h1>
              <p className="mt-2.5 text-sm text-[#A8A298]">
                Organize mostras temáticas, ciclos de diretores e recortes compartilhados.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={openCreateModal}
                className="rounded-[2px] border border-[#7E2A38] bg-[#7E2A38] px-4 py-2.5 text-xs font-medium uppercase tracking-[0.15em] text-[#F2EDE4] hover:border-[#943444] hover:bg-[#943444] transition-colors cursor-pointer"
              >
                Nova lista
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
        </header>

        {error ? (
          <div
            role="alert"
            className="mt-6 rounded-[2px] border border-[#7E2A38] bg-[#252529] px-4 py-3 text-sm text-[#F2EDE4]"
          >
            {error}
          </div>
        ) : null}

        {loadingLists ? (
          <p className="py-16 text-sm text-[#A8A298]">Carregando listas...</p>
        ) : lists.length === 0 ? (
          <div className="mt-10 border border-[#2E2E34] bg-[#1E1E21]/50 px-6 py-14 text-center rounded-[2px]">
            <p className="font-serif text-2xl text-[#F2EDE4]">Nenhuma lista criada ainda</p>
            <p className="mt-2 text-sm text-[#A8A298]">
              Crie sua primeira lista acima ou adicione filmes diretamente pela ficha de detalhes.
            </p>
          </div>
        ) : (
          <div className="mt-10 grid grid-cols-1 lg:grid-cols-[270px_1fr] gap-10">
            <main className="min-w-0 space-y-6">
              {loadingDetail && !detail ? (
                <p className="text-sm text-[#A8A298]">Carregando lista...</p>
              ) : detail ? (
                <>
                  <section className="border-b border-[#2E2E34] pb-6 space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                      <div className="min-w-0 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2 text-[11px] uppercase tracking-[0.16em] text-[#A8A298]">
                          <span>
                            {detail.movieCount} {detail.movieCount === 1 ? 'filme' : 'filmes'}
                          </span>
                          {detail.isShared ? (
                            <span className="rounded-[2px] border border-[#2E2E34] bg-[#1E1E21] px-2 py-0.5 text-[#F2EDE4]">
                              Compartilhada
                            </span>
                          ) : null}
                          {!detail.isOwner ? (
                            <span className="rounded-[2px] border border-[#7E2A38]/70 px-2 py-0.5 text-[#F2EDE4]">
                              Por {detail.ownerName} · Somente leitura
                            </span>
                          ) : null}
                        </div>
                        <h2 className="font-serif text-3xl sm:text-4xl font-medium text-[#F2EDE4] break-words">
                          {detail.title}
                        </h2>
                        {detail.description ? (
                          <p className="text-sm text-[#A8A298] break-words">
                            {detail.description}
                          </p>
                        ) : null}
                      </div>

                      {detail.isOwner ? (
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={openEditModal}
                            disabled={mutating}
                            className="rounded-[2px] border border-[#2E2E34] bg-[#1E1E21] px-3 py-2 text-xs uppercase tracking-[0.14em] text-[#F2EDE4] hover:border-[#A8A298] cursor-pointer"
                          >
                            Editar lista
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteList()}
                            disabled={mutating}
                            className="rounded-[2px] border border-[#2E2E34] bg-[#141416] px-3 py-2 text-xs uppercase tracking-[0.14em] text-[#A8A298] hover:border-[#7E2A38] hover:text-[#F2EDE4] cursor-pointer"
                          >
                            Excluir
                          </button>
                        </div>
                      ) : null}
                    </div>
                  </section>

                  {detail.movies.length === 0 ? (
                    <div className="border border-[#2E2E34] bg-[#1E1E21]/40 px-6 py-10 text-center rounded-[2px]">
                      <p className="font-serif text-xl text-[#F2EDE4]">Lista vazia</p>
                      <p className="mt-1.5 text-sm text-[#A8A298]">
                        Abra qualquer filme no Acervo e marque esta lista na seção Listas.
                      </p>
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-5">
                      {detail.movies.map((movie, index) => (
                        <article
                          key={movie.id}
                          className="flex flex-col border border-[#2E2E34] bg-[#1E1E21] p-3 rounded-[2px] space-y-2.5"
                        >
                          <button
                            type="button"
                            onClick={() => setSelectedMovie(movie)}
                            className="text-left cursor-pointer group"
                          >
                            <PosterArtwork
                              title={movie.title}
                              director={movie.director}
                              releaseYear={movie.releaseYear}
                              posterUrl={movie.posterUrl}
                            />
                            <h3 className="mt-2.5 font-serif text-lg leading-snug text-[#F2EDE4] group-hover:underline break-words">
                              {index + 1}. {movie.title}
                            </h3>
                            {movie.director ? (
                              <p className="text-[11px] text-[#A8A298] truncate">
                                {movie.director}
                              </p>
                            ) : null}
                          </button>

                          {detail.isOwner ? (
                            <div className="mt-auto flex items-center justify-between gap-1 border-t border-[rgba(242,237,228,0.1)] pt-2">
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  disabled={mutating || index === 0}
                                  onClick={() => void handleMoveMovie(index, -1)}
                                  className="rounded-[2px] border border-[#2E2E34] px-2 py-1 text-[10px] uppercase tracking-[0.12em] text-[#A8A298] hover:text-[#F2EDE4] disabled:opacity-35 cursor-pointer"
                                >
                                  Subir
                                </button>
                                <button
                                  type="button"
                                  disabled={mutating || index === detail.movies.length - 1}
                                  onClick={() => void handleMoveMovie(index, 1)}
                                  className="rounded-[2px] border border-[#2E2E34] px-2 py-1 text-[10px] uppercase tracking-[0.12em] text-[#A8A298] hover:text-[#F2EDE4] disabled:opacity-35 cursor-pointer"
                                >
                                  Descer
                                </button>
                              </div>
                              <button
                                type="button"
                                disabled={mutating}
                                onClick={() => void handleRemoveMovie(movie.id)}
                                className="rounded-[2px] border border-[#2E2E34] px-2 py-1 text-[10px] uppercase tracking-[0.12em] text-[#A8A298] hover:border-[#7E2A38] hover:text-[#F2EDE4] cursor-pointer"
                              >
                                Remover
                              </button>
                            </div>
                          ) : null}
                        </article>
                      ))}
                    </div>
                  )}
                </>
              ) : null}
            </main>

            <aside aria-label="Índice de listas" className="lg:order-first space-y-6">
              {ownedLists.length > 0 ? (
                <div className="space-y-2">
                  <p className="text-[11px] uppercase tracking-[0.18em] text-[#A8A298] pb-2 border-b border-[#2E2E34]">
                    Minhas listas
                  </p>
                  <ul className="space-y-1.5">
                    {ownedLists.map((list) => {
                      const active = list.id === selectedListId;
                      return (
                        <li key={list.id}>
                          <button
                            type="button"
                            onClick={() => {
                              setLoadingDetail(true);
                              setSelectedListId(list.id);
                            }}
                            className={`w-full text-left rounded-[2px] border px-3.5 py-2.5 transition-colors cursor-pointer ${
                              active
                                ? 'border-[#7E2A38] bg-[#1E1E21] text-[#F2EDE4]'
                                : 'border-transparent text-[#A8A298] hover:border-[#2E2E34] hover:text-[#F2EDE4]'
                            }`}
                          >
                            <span className="block font-serif text-lg leading-snug">
                              {list.title}
                            </span>
                            <span className="block text-[11px] uppercase tracking-[0.14em] text-[#A8A298]">
                              {list.movieCount} {list.movieCount === 1 ? 'filme' : 'filmes'}
                              {list.isShared ? ' · Compartilhada' : ''}
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ) : null}

              {sharedLists.length > 0 ? (
                <div className="space-y-2">
                  <p className="text-[11px] uppercase tracking-[0.18em] text-[#A8A298] pb-2 border-b border-[#2E2E34]">
                    Compartilhadas na cinemateca
                  </p>
                  <ul className="space-y-1.5">
                    {sharedLists.map((list) => {
                      const active = list.id === selectedListId;
                      return (
                        <li key={list.id}>
                          <button
                            type="button"
                            onClick={() => {
                              setLoadingDetail(true);
                              setSelectedListId(list.id);
                            }}
                            className={`w-full text-left rounded-[2px] border px-3.5 py-2.5 transition-colors cursor-pointer ${
                              active
                                ? 'border-[#7E2A38] bg-[#1E1E21] text-[#F2EDE4]'
                                : 'border-transparent text-[#A8A298] hover:border-[#2E2E34] hover:text-[#F2EDE4]'
                            }`}
                          >
                            <span className="block font-serif text-lg leading-snug">
                              {list.title}
                            </span>
                            <span className="block text-[11px] uppercase tracking-[0.14em] text-[#A8A298]">
                              {list.ownerName} · {list.movieCount}{' '}
                              {list.movieCount === 1 ? 'filme' : 'filmes'}
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ) : null}
            </aside>
          </div>
        )}
      </div>

      {modalMode !== 'closed' ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="list-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#141416]/90 p-4 overflow-y-auto"
        >
          <div className="my-auto w-full max-w-lg border border-[#2E2E34] bg-[#1E1E21] p-6 rounded-[2px] space-y-5">
            <div className="flex items-start justify-between gap-4 border-b border-[#2E2E34] pb-3.5">
              <h2
                id="list-modal-title"
                className="font-serif text-2xl font-medium text-[#F2EDE4]"
              >
                {modalMode === 'edit' ? 'Editar lista' : 'Nova lista'}
              </h2>
              <button
                type="button"
                onClick={() => setModalMode('closed')}
                disabled={mutating}
                className="rounded-[2px] border border-[#2E2E34] bg-[#141416] px-2.5 py-1 text-[11px] uppercase tracking-[0.14em] text-[#A8A298] hover:text-[#F2EDE4] cursor-pointer"
              >
                Fechar
              </button>
            </div>

            <form onSubmit={handleSaveList} className="space-y-4">
              {formError ? (
                <p
                  role="alert"
                  className="border-l-2 border-[#7E2A38] bg-[#252529] px-3 py-2 text-xs text-[#F2EDE4]"
                >
                  {formError}
                </p>
              ) : null}

              <div>
                <label
                  htmlFor="list-title-input"
                  className="block text-[11px] uppercase tracking-[0.14em] text-[#A8A298] mb-1.5"
                >
                  Título da lista
                </label>
                <input
                  id="list-title-input"
                  type="text"
                  value={formTitle}
                  onChange={(e) => setFormTitle(e.target.value)}
                  disabled={mutating}
                  placeholder="Ex.: Ciclo Novo Extremismo"
                  className="w-full rounded-[2px] border border-[#2E2E34] bg-[#141416] px-3 py-2 text-sm text-[#F2EDE4] focus:border-[#7E2A38] focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="list-description-input"
                  className="block text-[11px] uppercase tracking-[0.14em] text-[#A8A298] mb-1.5"
                >
                  Descrição editorial (opcional)
                </label>
                <textarea
                  id="list-description-input"
                  rows={3}
                  value={formDescription}
                  onChange={(e) => setFormDescription(e.target.value)}
                  disabled={mutating}
                  className="w-full rounded-[2px] border border-[#2E2E34] bg-[#141416] px-3 py-2 text-sm text-[#F2EDE4] focus:border-[#7E2A38] focus:outline-none"
                />
              </div>

              <label className="flex items-center gap-2.5 text-sm text-[#F2EDE4] cursor-pointer">
                <input
                  type="checkbox"
                  checked={formShared}
                  onChange={(e) => setFormShared(e.target.checked)}
                  disabled={mutating}
                  className="h-4 w-4 accent-[#7E2A38]"
                />
                <span>Compartilhar com outros perfis (somente leitura)</span>
              </label>

              <div className="flex justify-end gap-2.5 border-t border-[#2E2E34] pt-4">
                <button
                  type="button"
                  onClick={() => setModalMode('closed')}
                  disabled={mutating}
                  className="rounded-[2px] border border-[#2E2E34] bg-[#141416] px-4 py-2 text-xs uppercase tracking-[0.14em] text-[#A8A298] hover:text-[#F2EDE4] cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={mutating}
                  className="rounded-[2px] border border-[#7E2A38] bg-[#7E2A38] px-4 py-2 text-xs font-medium uppercase tracking-[0.14em] text-[#F2EDE4] hover:bg-[#943444] disabled:opacity-50 cursor-pointer"
                >
                  {mutating ? 'Salvando...' : modalMode === 'edit' ? 'Salvar' : 'Criar lista'}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {selectedMovie ? (
        <MovieDetailDrawer
          movie={selectedMovie}
          existingTags={[]}
          onClose={() => setSelectedMovie(null)}
          onUpdated={(updated) => {
            setSelectedMovie(updated);
            setReloadTick((t) => t + 1);
          }}
          onDeleted={() => {
            setSelectedMovie(null);
            setReloadTick((t) => t + 1);
          }}
          onUnauthorized={handleUnauthorized}
        />
      ) : null}
    </div>
  );
}
