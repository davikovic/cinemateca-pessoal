'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { CuratorDTO, DossierDTO, DossierItemDTO } from '@/lib/types';
import { EditorialNav } from '@/components/EditorialNav';
import { CuratorEditorModal } from '@/components/curadoria/CuratorEditorModal';
import { DossierView } from '@/components/curadoria/DossierView';

const OBSCURITY_LABELS: Record<CuratorDTO['obscurityLevel'], string> = {
  balanced: 'Equilibrado',
  cult: 'Cult',
  underground: 'Subterrâneo',
};

export function CuradoriaApp() {
  const router = useRouter();

  const [curators, setCurators] = useState<CuratorDTO[]>([]);
  const [selectedCuratorId, setSelectedCuratorId] = useState<string | null>(null);
  const [dossiersByCurator, setDossiersByCurator] = useState<Record<string, DossierDTO[]>>({});
  const [activeDossierIdByCurator, setActiveDossierIdByCurator] = useState<Record<string, string>>(
    {},
  );

  const [loadingCurators, setLoadingCurators] = useState(true);
  const [loadingDossiers, setLoadingDossiers] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [moodNote, setMoodNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busyItemIds, setBusyItemIds] = useState<Record<string, 'add' | 'dismiss' | undefined>>(
    {},
  );

  const [editorMode, setEditorMode] = useState<'closed' | 'create' | 'edit'>('closed');
  const [loggingOut, setLoggingOut] = useState(false);

  const handleUnauthorized = useCallback(() => {
    router.replace('/pin');
  }, [router]);

  useEffect(() => {
    let active = true;

    async function run() {
      try {
        const response = await fetch('/api/curators');
        if (!active) return;
        if (response.status === 401) {
          handleUnauthorized();
          return;
        }
        const data = (await response.json().catch(() => null)) as {
          curators?: CuratorDTO[];
          error?: string;
        } | null;

        if (!active) return;
        if (!response.ok || !data?.curators) {
          setError(data?.error || 'Não foi possível carregar os curadores.');
          return;
        }

        setCurators(data.curators);
        const firstId = data.curators[0]?.id ?? null;
        setSelectedCuratorId((prev) => prev ?? firstId);
      } catch {
        if (active) {
          setError('Erro de conexão ao carregar curadores.');
        }
      } finally {
        if (active) {
          setLoadingCurators(false);
        }
      }
    }

    void run();
    return () => {
      active = false;
    };
  }, [handleUnauthorized]);

  useEffect(() => {
    if (!selectedCuratorId) return;
    if (dossiersByCurator[selectedCuratorId]) return;

    let active = true;
    const targetId = selectedCuratorId;

    async function run() {
      try {
        const response = await fetch(`/api/dossiers?curatorId=${encodeURIComponent(targetId)}`);
        if (!active) return;
        if (response.status === 401) {
          handleUnauthorized();
          return;
        }
        const data = (await response.json().catch(() => null)) as {
          dossiers?: DossierDTO[];
          error?: string;
        } | null;

        if (!active) return;
        if (!response.ok || !data?.dossiers) {
          setError(data?.error || 'Não foi possível carregar os dossiês deste curador.');
          return;
        }

        const list = data.dossiers;
        setDossiersByCurator((prev) => ({ ...prev, [targetId]: list }));
        if (list.length > 0) {
          setActiveDossierIdByCurator((prev) => ({
            ...prev,
            [targetId]: prev[targetId] ?? list[0]!.id,
          }));
        }
      } catch {
        if (active) {
          setError('Erro de conexão ao carregar dossiês.');
        }
      } finally {
        if (active) {
          setLoadingDossiers(false);
        }
      }
    }

    void run();
    return () => {
      active = false;
    };
  }, [dossiersByCurator, handleUnauthorized, selectedCuratorId]);

  const selectedCurator = curators.find((c) => c.id === selectedCuratorId) ?? null;
  const curatorDossiers = selectedCurator ? dossiersByCurator[selectedCurator.id] ?? [] : [];
  const activeDossierId = selectedCurator
    ? activeDossierIdByCurator[selectedCurator.id] ?? curatorDossiers[0]?.id
    : undefined;
  const activeDossier =
    curatorDossiers.find((d) => d.id === activeDossierId) ?? curatorDossiers[0] ?? null;

  function handleSelectCurator(curatorId: string) {
    setSelectedCuratorId(curatorId);
    setError(null);
    if (!dossiersByCurator[curatorId]) {
      setLoadingDossiers(true);
    }
  }

  async function handleGenerateDossier(parentDossierId: string | null = null) {
    if (!selectedCurator) return;

    setGenerating(true);
    setError(null);

    try {
      const trimmedMood = moodNote.trim();
      const response = await fetch('/api/dossiers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          curatorId: selectedCurator.id,
          moodNote: trimmedMood.length > 0 ? trimmedMood : null,
          parentDossierId,
        }),
      });

      if (response.status === 401) {
        handleUnauthorized();
        return;
      }

      const data = (await response.json().catch(() => null)) as {
        dossier?: DossierDTO;
        error?: string;
      } | null;

      if (!response.ok || !data?.dossier) {
        setError(data?.error || 'Não foi possível gerar o dossiê.');
        return;
      }

      const created = data.dossier;
      setDossiersByCurator((prev) => ({
        ...prev,
        [selectedCurator.id]: [created, ...(prev[selectedCurator.id] ?? [])],
      }));
      setActiveDossierIdByCurator((prev) => ({
        ...prev,
        [selectedCurator.id]: created.id,
      }));
    } catch {
      setError('Erro de conexão ao gerar dossiê.');
    } finally {
      setGenerating(false);
    }
  }

  function updateItemInState(curatorId: string, updatedItem: DossierItemDTO) {
    setDossiersByCurator((prev) => {
      const list = prev[curatorId] ?? [];
      return {
        ...prev,
        [curatorId]: list.map((dossier) =>
          dossier.id === updatedItem.dossierId
            ? {
                ...dossier,
                items: dossier.items.map((item) =>
                  item.id === updatedItem.id ? updatedItem : item,
                ),
              }
            : dossier,
        ),
      };
    });
  }

  async function handleAddItem(itemId: string) {
    if (!selectedCurator) return;
    setBusyItemIds((prev) => ({ ...prev, [itemId]: 'add' }));
    setError(null);
    try {
      const response = await fetch(`/api/dossiers/items/${itemId}/add`, {
        method: 'POST',
      });
      if (response.status === 401) {
        handleUnauthorized();
        return;
      }
      const data = (await response.json().catch(() => null)) as {
        item?: DossierItemDTO;
        error?: string;
      } | null;
      if (!response.ok || !data?.item) {
        setError(data?.error || 'Não foi possível adicionar o filme ao acervo.');
        return;
      }
      updateItemInState(selectedCurator.id, data.item);
    } catch {
      setError('Erro de conexão ao adicionar filme.');
    } finally {
      setBusyItemIds((prev) => ({ ...prev, [itemId]: undefined }));
    }
  }

  async function handleDismissItem(itemId: string) {
    if (!selectedCurator) return;
    setBusyItemIds((prev) => ({ ...prev, [itemId]: 'dismiss' }));
    setError(null);
    try {
      const response = await fetch(`/api/dossiers/items/${itemId}/dismiss`, {
        method: 'POST',
      });
      if (response.status === 401) {
        handleUnauthorized();
        return;
      }
      const data = (await response.json().catch(() => null)) as {
        item?: DossierItemDTO;
        error?: string;
      } | null;
      if (!response.ok || !data?.item) {
        setError(data?.error || 'Não foi possível dispensar o filme.');
        return;
      }
      updateItemInState(selectedCurator.id, data.item);
    } catch {
      setError('Erro de conexão ao dispensar filme.');
    } finally {
      setBusyItemIds((prev) => ({ ...prev, [itemId]: undefined }));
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

  return (
    <div className="min-h-screen bg-[#141416] text-[#F2EDE4]">
      <div className="mx-auto max-w-7xl px-6 md:px-12 py-8 md:py-14">
        <header className="border-b border-[#2E2E34] pb-8">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
            <div className="min-w-0">
              <EditorialNav
                active="curadoria"
                onProfileChanged={() => {
                  setDossiersByCurator({});
                  setActiveDossierIdByCurator({});
                  setLoadingDossiers(true);
                }}
              />
              <p className="text-[11px] uppercase tracking-[0.22em] text-[#A8A298]">
                Caderno de programação
              </p>
              <h1 className="mt-2 font-serif text-4xl sm:text-5xl font-medium tracking-tight text-[#F2EDE4]">
                Curadoria Especializada
              </h1>
              <p className="mt-2.5 text-sm text-[#A8A298]">
                Dossiês autorais calibrados pelo seu acervo e verificados no TMDB.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => setEditorMode('create')}
                className="rounded-[2px] border border-[#7E2A38] bg-[#7E2A38] px-4 py-2.5 text-xs font-medium uppercase tracking-[0.15em] text-[#F2EDE4] hover:border-[#943444] hover:bg-[#943444] transition-colors cursor-pointer"
              >
                Novo curador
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

        {loadingCurators ? (
          <p className="py-16 text-sm text-[#A8A298]">Carregando curadores...</p>
        ) : (
          <div className="mt-10 grid grid-cols-1 lg:grid-cols-[270px_1fr] gap-10">
            <main className="min-w-0 space-y-8 flex flex-col">
              {selectedCurator ? (
                <>
                  <section className="border-b border-[#2E2E34] pb-6 space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                      <div className="min-w-0 space-y-2">
                        <div className="flex flex-wrap items-center gap-2 text-[11px] uppercase tracking-[0.16em] text-[#A8A298]">
                          <span>{OBSCURITY_LABELS[selectedCurator.obscurityLevel]}</span>
                          {selectedCurator.affinityTags.map((tag) => (
                            <span
                              key={tag}
                              className="rounded-[2px] border border-[#2E2E34] bg-[#1E1E21] px-2 py-0.5 text-[#F2EDE4]"
                            >
                              {tag}
                            </span>
                          ))}
                        </div>

                        <h2 className="font-serif text-3xl sm:text-4xl font-medium text-[#F2EDE4] break-words">
                          {selectedCurator.name}
                        </h2>
                        <p className="text-sm text-[#A8A298] break-words">
                          {selectedCurator.subtitle}
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() => setEditorMode('edit')}
                        className="shrink-0 self-start rounded-[2px] border border-[#2E2E34] bg-[#1E1E21] px-3.5 py-2 text-xs uppercase tracking-[0.15em] text-[#F2EDE4] hover:border-[#A8A298] transition-colors cursor-pointer"
                      >
                        Editar curador
                      </button>
                    </div>

                    <p className="text-sm leading-relaxed text-[#F2EDE4]/90 break-words">
                      {selectedCurator.manifesto}
                    </p>

                    {selectedCurator.referenceWorks ? (
                      <p className="text-xs text-[#A8A298] break-words">
                        <span className="uppercase tracking-[0.14em] text-[#F2EDE4]/80">
                          Faróis:{' '}
                        </span>
                        {selectedCurator.referenceWorks}
                      </p>
                    ) : null}
                  </section>

                  <section
                    aria-label="Gerar novo dossiê"
                    className="border border-[#2E2E34] bg-[#1E1E21] p-5 rounded-[2px] space-y-4"
                  >
                    <div>
                      <label
                        htmlFor="curator-mood-note"
                        className="block text-[11px] uppercase tracking-[0.16em] text-[#A8A298] mb-2"
                      >
                        Nota de humor ou pedido (opcional)
                      </label>
                      <textarea
                        id="curator-mood-note"
                        rows={2}
                        value={moodNote}
                        onChange={(event) => setMoodNote(event.target.value)}
                        disabled={generating}
                        placeholder="Opcional: ex. algo noturno, hipnótico e sem diálogos excessivos"
                        className="w-full rounded-[2px] border border-[#2E2E34] bg-[#141416] px-3.5 py-2.5 text-sm text-[#F2EDE4] placeholder:text-[#A8A298]/60 focus:border-[#7E2A38] focus:outline-none"
                      />
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <button
                        type="button"
                        disabled={generating}
                        onClick={() => void handleGenerateDossier(null)}
                        className="rounded-[2px] border border-[#7E2A38] bg-[#7E2A38] px-5 py-2.5 text-xs font-medium uppercase tracking-[0.16em] text-[#F2EDE4] hover:border-[#943444] hover:bg-[#943444] transition-colors disabled:opacity-50 cursor-pointer"
                      >
                        {generating ? 'Consultando acervo e TMDB...' : 'Gerar dossiê'}
                      </button>

                      {curatorDossiers.length > 1 ? (
                        <div className="flex items-center gap-2.5">
                          <label
                            htmlFor="dossier-history-select"
                            className="text-[11px] uppercase tracking-[0.14em] text-[#A8A298]"
                          >
                            Edições
                          </label>
                          <select
                            id="dossier-history-select"
                            value={activeDossier?.id ?? ''}
                            onChange={(event) =>
                              setActiveDossierIdByCurator((prev) => ({
                                ...prev,
                                [selectedCurator.id]: event.target.value,
                              }))
                            }
                            className="rounded-[2px] border border-[#2E2E34] bg-[#141416] px-3 py-2 text-xs text-[#F2EDE4] focus:border-[#7E2A38] focus:outline-none max-w-[260px]"
                          >
                            {curatorDossiers.map((dossier, idx) => (
                              <option key={dossier.id} value={dossier.id}>
                                {dossier.moodNote
                                  ? dossier.moodNote
                                  : `Edição #${curatorDossiers.length - idx}`}
                              </option>
                            ))}
                          </select>
                        </div>
                      ) : null}
                    </div>
                  </section>

                  {error ? (
                    <div
                      role="alert"
                      className="rounded-[2px] border border-[#7E2A38] bg-[#252529] px-4 py-3 text-sm text-[#F2EDE4]"
                    >
                      {error}
                    </div>
                  ) : null}

                  {loadingDossiers ? (
                    <p className="py-8 text-sm text-[#A8A298]">Carregando histórico...</p>
                  ) : activeDossier ? (
                    <DossierView
                      dossier={activeDossier}
                      busyItemIds={busyItemIds}
                      generating={generating}
                      onAddItem={(itemId) => void handleAddItem(itemId)}
                      onDismissItem={(itemId) => void handleDismissItem(itemId)}
                      onRequestAdjustment={() => void handleGenerateDossier(activeDossier.id)}
                    />
                  ) : (
                    <div className="border border-[#2E2E34] bg-[#1E1E21]/50 px-6 py-12 text-center rounded-[2px]">
                      <p className="font-serif text-2xl text-[#F2EDE4]">
                        Nenhum dossiê gerado para este curador ainda
                      </p>
                      <p className="mt-2 text-sm text-[#A8A298]">
                        Gere um dossiê acima para receber 4 indicações verificadas no TMDB.
                      </p>
                    </div>
                  )}
                </>
              ) : null}

              <div className="lg:hidden order-first">
                <label
                  htmlFor="mobile-curator-select"
                  className="block text-[11px] uppercase tracking-[0.16em] text-[#A8A298] mb-2"
                >
                  Curador ativo
                </label>
                <select
                  id="mobile-curator-select"
                  value={selectedCuratorId ?? ''}
                  onChange={(event) => handleSelectCurator(event.target.value)}
                  className="w-full rounded-[2px] border border-[#2E2E34] bg-[#1E1E21] px-3 py-2.5 text-sm text-[#F2EDE4] focus:border-[#7E2A38] focus:outline-none"
                >
                  {curators.map((curator) => (
                    <option key={curator.id} value={curator.id}>
                      {curator.name}
                    </option>
                  ))}
                </select>
              </div>
            </main>

            <aside aria-label="Índice de curadores" className="hidden lg:block lg:order-first space-y-4">
              <div className="space-y-2">
                <p className="text-[11px] uppercase tracking-[0.18em] text-[#A8A298] pb-2 border-b border-[#2E2E34]">
                  Curadores
                </p>
                <ul className="space-y-1.5">
                  {curators.map((curator) => {
                    const active = curator.id === selectedCuratorId;
                    return (
                      <li key={curator.id}>
                        <button
                          type="button"
                          onClick={() => handleSelectCurator(curator.id)}
                          className={`w-full text-left rounded-[2px] border px-3.5 py-3 transition-colors cursor-pointer ${
                            active
                              ? 'border-[#7E2A38] bg-[#1E1E21] text-[#F2EDE4]'
                              : 'border-transparent bg-transparent text-[#A8A298] hover:border-[#2E2E34] hover:bg-[#1E1E21]/60 hover:text-[#F2EDE4]'
                          }`}
                        >
                          <span className="block font-serif text-lg font-medium leading-snug">
                            {curator.name}
                          </span>
                          <span className="mt-0.5 block text-[11px] uppercase tracking-[0.14em] text-[#A8A298]">
                            {OBSCURITY_LABELS[curator.obscurityLevel]}
                            {curator.isPreset ? ' · Padrão' : ' · Autoral'}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            </aside>
          </div>
        )}
      </div>

      {editorMode !== 'closed' ? (
        <CuratorEditorModal
          curator={editorMode === 'edit' ? selectedCurator : null}
          onClose={() => setEditorMode('closed')}
          onSaved={(saved) => {
            setCurators((prev) => {
              const exists = prev.some((c) => c.id === saved.id);
              return exists ? prev.map((c) => (c.id === saved.id ? saved : c)) : [...prev, saved];
            });
            setSelectedCuratorId(saved.id);
            setEditorMode('closed');
          }}
          onDuplicated={(copy) => {
            setCurators((prev) => [...prev, copy]);
            setSelectedCuratorId(copy.id);
            setEditorMode('closed');
          }}
          onDeleted={(deletedId) => {
            setCurators((prev) => {
              const next = prev.filter((c) => c.id !== deletedId);
              if (selectedCuratorId === deletedId) {
                setSelectedCuratorId(next[0]?.id ?? null);
              }
              return next;
            });
            setEditorMode('closed');
          }}
          onUnauthorized={handleUnauthorized}
        />
      ) : null}
    </div>
  );
}
