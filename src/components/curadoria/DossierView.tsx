'use client';

import type { DossierDTO } from '@/lib/types';
import { PosterArtwork } from '@/components/PosterArtwork';

interface DossierViewProps {
  dossier: DossierDTO;
  busyItemIds: Record<string, 'add' | 'dismiss' | undefined>;
  generating: boolean;
  onAddItem: (itemId: string) => void;
  onDismissItem: (itemId: string) => void;
  onRequestAdjustment: () => void;
}

export function DossierView({
  dossier,
  busyItemIds,
  generating,
  onAddItem,
  onDismissItem,
  onRequestAdjustment,
}: DossierViewProps) {
  return (
    <section aria-label="Dossiê curatorial" className="space-y-8">
      <div className="border-l-2 border-[#7E2A38] pl-5 py-1 space-y-2">
        {dossier.moodNote ? (
          <p className="text-[11px] uppercase tracking-[0.16em] text-[#A8A298] break-words">
            Pedido: <span className="text-[#F2EDE4]">{dossier.moodNote}</span>
          </p>
        ) : null}
        <p className="font-serif text-xl sm:text-2xl italic leading-relaxed text-[#F2EDE4] break-words">
          {dossier.editorialIntro}
        </p>
        <p className="text-[11px] uppercase tracking-[0.16em] text-[#A8A298]">
          Edição verificada · {dossier.items.length}{' '}
          {dossier.items.length === 1 ? 'indicação' : 'indicações'}
        </p>
      </div>

      <div className="grid grid-cols-1 gap-6">
        {dossier.items.map((item) => {
          const busyAction = busyItemIds[item.id];
          const isBusy = Boolean(busyAction);
          const isAdded = item.actionStatus === 'added';
          const isDismissed = item.actionStatus === 'dismissed';

          return (
            <article
              key={item.id}
              className="grid grid-cols-1 sm:grid-cols-[150px_1fr] gap-5 border border-[#2E2E34] bg-[#1E1E21] p-5 rounded-[2px]"
            >
              <div className="w-36 sm:w-full mx-auto sm:mx-0 shrink-0">
                <PosterArtwork
                  title={item.title}
                  director={item.director}
                  releaseYear={item.releaseYear}
                  posterUrl={item.posterUrl}
                  priority
                />
              </div>

              <div className="min-w-0 flex flex-col justify-between gap-4">
                <div className="space-y-3 min-w-0">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <h3 className="font-serif text-2xl font-medium leading-tight text-[#F2EDE4] break-words">
                        {item.title}
                      </h3>
                      {item.releaseYear ? (
                        <span className="text-xs tracking-[0.14em] text-[#A8A298] shrink-0">
                          {item.releaseYear}
                        </span>
                      ) : null}
                    </div>
                    {item.director ? (
                      <p className="mt-1 text-xs uppercase tracking-[0.14em] text-[#A8A298] break-words">
                        {item.director}
                      </p>
                    ) : null}
                  </div>

                  <div className="space-y-2.5 border-t border-[rgba(242,237,228,0.1)] pt-3 text-sm leading-relaxed">
                    <p className="text-[#F2EDE4] break-words">{item.rationale}</p>
                    <p className="text-xs text-[#A8A298] break-words">
                      <span className="uppercase tracking-[0.12em] text-[#F2EDE4]/80">
                        Afinidade:{' '}
                      </span>
                      {item.affinityNote}
                    </p>
                    <p className="text-xs text-[#A8A298] break-words">
                      <span className="uppercase tracking-[0.12em] text-[#7E2A38]">
                        Intensidade:{' '}
                      </span>
                      {item.intensityWarning}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2.5 border-t border-[rgba(242,237,228,0.1)] pt-3">
                  {isAdded ? (
                    <button
                      type="button"
                      disabled
                      className="rounded-[2px] border border-[#2E2E34] bg-[#252529] px-3.5 py-2 text-[11px] uppercase tracking-[0.15em] text-[#A8A298] opacity-80 cursor-default"
                    >
                      No acervo
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={isBusy || isDismissed}
                      onClick={() => onAddItem(item.id)}
                      className="rounded-[2px] border border-[#7E2A38] bg-[#7E2A38] px-3.5 py-2 text-[11px] font-medium uppercase tracking-[0.15em] text-[#F2EDE4] hover:border-[#943444] hover:bg-[#943444] transition-colors disabled:opacity-45 cursor-pointer"
                    >
                      {busyAction === 'add' ? 'Adicionando...' : '+ Quero ver'}
                    </button>
                  )}

                  {isDismissed ? (
                    <button
                      type="button"
                      disabled
                      className="rounded-[2px] border border-[#2E2E34] bg-[#141416] px-3.5 py-2 text-[11px] uppercase tracking-[0.15em] text-[#A8A298] opacity-70 cursor-default"
                    >
                      Dispensado
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={isBusy || isAdded}
                      onClick={() => onDismissItem(item.id)}
                      className="rounded-[2px] border border-[#2E2E34] bg-[#141416] px-3.5 py-2 text-[11px] uppercase tracking-[0.15em] text-[#A8A298] hover:border-[#A8A298] hover:text-[#F2EDE4] transition-colors disabled:opacity-45 cursor-pointer"
                    >
                      {busyAction === 'dismiss' ? 'Dispensando...' : 'Dispensar'}
                    </button>
                  )}
                </div>
              </div>
            </article>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[#2E2E34] pt-6">
        <p className="text-xs text-[#A8A298]">
          Quer refinar esta sessão? Ajuste a nota acima e peça uma nova seleção sem repetições.
        </p>
        <button
          type="button"
          disabled={generating}
          onClick={onRequestAdjustment}
          className="rounded-[2px] border border-[#2E2E34] bg-[#1E1E21] px-4 py-2.5 text-xs uppercase tracking-[0.15em] text-[#F2EDE4] hover:border-[#A8A298] transition-colors disabled:opacity-50 cursor-pointer"
        >
          {generating ? 'Gerando nova leva...' : 'Pedir outra leva com ajuste'}
        </button>
      </div>
    </section>
  );
}
