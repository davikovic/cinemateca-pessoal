'use client';

import { useEffect, useState, type FormEvent } from 'react';
import type { CuratorDraftDTO, CuratorDTO, ObscurityLevel } from '@/lib/types';
import { TagInput } from '@/components/TagInput';

interface CuratorEditorModalProps {
  curator: CuratorDTO | null;
  onClose: () => void;
  onSaved: (curator: CuratorDTO) => void;
  onDuplicated: (curator: CuratorDTO) => void;
  onDeleted: (deletedId: string) => void;
  onUnauthorized: () => void;
}

export function CuratorEditorModal({
  curator,
  onClose,
  onSaved,
  onDuplicated,
  onDeleted,
  onUnauthorized,
}: CuratorEditorModalProps) {
  const isEditing = Boolean(curator);

  const [draftPrompt, setDraftPrompt] = useState('');
  const [drafting, setDrafting] = useState(false);

  const [name, setName] = useState(curator?.name ?? '');
  const [subtitle, setSubtitle] = useState(curator?.subtitle ?? '');
  const [manifesto, setManifesto] = useState(curator?.manifesto ?? '');
  const [referenceWorks, setReferenceWorks] = useState(curator?.referenceWorks ?? '');
  const [avoidNotes, setAvoidNotes] = useState(curator?.avoidNotes ?? '');
  const [obscurityLevel, setObscurityLevel] = useState<ObscurityLevel>(
    curator?.obscurityLevel ?? 'cult',
  );
  const [affinityTags, setAffinityTags] = useState<string[]>(curator?.affinityTags ?? []);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape' && !submitting && !drafting) {
        onClose();
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [drafting, onClose, submitting]);

  async function handleDraftWithAi() {
    const prompt = draftPrompt.trim();
    if (!prompt) {
      setError('Descreva em uma frase o perfil desejado para rascunhar com IA.');
      return;
    }

    setDrafting(true);
    setError(null);
    try {
      const response = await fetch('/api/curators/draft', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt }),
      });

      if (response.status === 401) {
        onUnauthorized();
        return;
      }

      const data = (await response.json().catch(() => null)) as {
        draft?: CuratorDraftDTO;
        error?: string;
      } | null;

      if (!response.ok || !data?.draft) {
        setError(data?.error || 'Não foi possível rascunhar o perfil do curador.');
        return;
      }

      setName(data.draft.name);
      setSubtitle(data.draft.subtitle);
      setManifesto(data.draft.manifesto);
      setReferenceWorks(data.draft.referenceWorks);
      setAvoidNotes(data.draft.avoidNotes);
      setObscurityLevel(data.draft.obscurityLevel);
      setAffinityTags(data.draft.affinityTags);
    } catch {
      setError('Erro de conexão ao rascunhar perfil com IA.');
    } finally {
      setDrafting(false);
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const cleanName = name.trim();
    const cleanSubtitle = subtitle.trim();
    const cleanManifesto = manifesto.trim();

    if (!cleanName || !cleanSubtitle || !cleanManifesto) {
      setError('Preencha nome, subtítulo e manifesto do curador.');
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const url = isEditing ? `/api/curators/${curator!.id}` : '/api/curators';
      const method = isEditing ? 'PATCH' : 'POST';

      const response = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: cleanName,
          subtitle: cleanSubtitle,
          manifesto: cleanManifesto,
          referenceWorks: referenceWorks.trim(),
          avoidNotes: avoidNotes.trim(),
          obscurityLevel,
          affinityTags,
        }),
      });

      if (response.status === 401) {
        onUnauthorized();
        return;
      }

      const data = (await response.json().catch(() => null)) as {
        curator?: CuratorDTO;
        error?: string;
      } | null;

      if (!response.ok || !data?.curator) {
        setError(data?.error || 'Não foi possível salvar o curador.');
        return;
      }

      onSaved(data.curator);
    } catch {
      setError('Erro de conexão ao salvar o curador.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDuplicate() {
    if (!curator) return;
    setSubmitting(true);
    setError(null);
    try {
      const response = await fetch(`/api/curators/${curator.id}/duplicate`, {
        method: 'POST',
      });
      if (response.status === 401) {
        onUnauthorized();
        return;
      }
      const data = (await response.json().catch(() => null)) as {
        curator?: CuratorDTO;
        error?: string;
      } | null;
      if (!response.ok || !data?.curator) {
        setError(data?.error || 'Não foi possível duplicar o curador.');
        return;
      }
      onDuplicated(data.curator);
    } catch {
      setError('Erro de conexão ao duplicar o curador.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleResetPreset() {
    if (!curator?.isPreset) return;
    setSubmitting(true);
    setError(null);
    try {
      const response = await fetch(`/api/curators/${curator.id}/reset`, {
        method: 'POST',
      });
      if (response.status === 401) {
        onUnauthorized();
        return;
      }
      const data = (await response.json().catch(() => null)) as {
        curator?: CuratorDTO;
        error?: string;
      } | null;
      if (!response.ok || !data?.curator) {
        setError(data?.error || 'Não foi possível restaurar o curador padrão.');
        return;
      }
      onSaved(data.curator);
    } catch {
      setError('Erro de conexão ao restaurar o curador padrão.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDelete() {
    if (!curator || curator.isPreset) return;
    setSubmitting(true);
    setError(null);
    try {
      const response = await fetch(`/api/curators/${curator.id}`, {
        method: 'DELETE',
      });
      if (response.status === 401) {
        onUnauthorized();
        return;
      }
      const data = (await response.json().catch(() => null)) as {
        deletedId?: string;
        error?: string;
      } | null;
      if (!response.ok) {
        setError(data?.error || 'Não foi possível excluir o curador.');
        return;
      }
      onDeleted(curator.id);
    } catch {
      setError('Erro de conexão ao excluir o curador.');
    } finally {
      setSubmitting(false);
    }
  }

  const disabled = submitting || drafting;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="curator-editor-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#141416]/90 p-4 sm:p-6 overflow-y-auto"
    >
      <div className="my-auto w-full max-w-2xl border border-[#2E2E34] bg-[#1E1E21] p-6 sm:p-8 rounded-[2px]">
        <div className="flex items-start justify-between gap-4 border-b border-[#2E2E34] pb-4">
          <div>
            <p className="text-[11px] uppercase tracking-[0.2em] text-[#A8A298]">
              Ficha curatorial
            </p>
            <h2
              id="curator-editor-title"
              className="mt-1 font-serif text-3xl font-medium text-[#F2EDE4]"
            >
              {isEditing ? `Editar ${curator!.name}` : 'Novo curador especializado'}
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={disabled}
            className="rounded-[2px] border border-[#2E2E34] bg-[#141416] px-3 py-1.5 text-xs uppercase tracking-[0.14em] text-[#A8A298] hover:border-[#A8A298] hover:text-[#F2EDE4] transition-colors cursor-pointer"
          >
            Fechar
          </button>
        </div>

        <div className="mt-5 border border-[#2E2E34] bg-[#141416] p-4 rounded-[2px] space-y-2.5">
          <label
            htmlFor="curator-ai-draft-input"
            className="block text-[11px] uppercase tracking-[0.14em] text-[#A8A298]"
          >
            Rascunhar perfil a partir de uma ideia
          </label>
          <div className="flex flex-col sm:flex-row gap-2.5">
            <input
              id="curator-ai-draft-input"
              type="text"
              value={draftPrompt}
              onChange={(event) => setDraftPrompt(event.target.value)}
              disabled={disabled}
              placeholder="Descreva a ideia em uma frase (ex.: cinema japonês urbano dos anos 90)"
              className="w-full rounded-[2px] border border-[#2E2E34] bg-[#1E1E21] px-3 py-2 text-sm text-[#F2EDE4] placeholder:text-[#A8A298]/60 focus:border-[#7E2A38] focus:outline-none"
            />
            <button
              type="button"
              onClick={handleDraftWithAi}
              disabled={disabled}
              className="shrink-0 rounded-[2px] border border-[#2E2E34] bg-[#252529] px-4 py-2 text-xs uppercase tracking-[0.14em] text-[#F2EDE4] hover:border-[#A8A298] transition-colors disabled:opacity-50 cursor-pointer"
            >
              {drafting ? 'Rascunhando...' : 'Rascunhar perfil com IA'}
            </button>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          {error ? (
            <div
              role="alert"
              className="rounded-[2px] border border-[#7E2A38] bg-[#252529] px-4 py-3 text-xs text-[#F2EDE4]"
            >
              {error}
            </div>
          ) : null}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="curator-name"
                className="block text-[11px] uppercase tracking-[0.14em] text-[#A8A298] mb-1.5"
              >
                Nome
              </label>
              <input
                id="curator-name"
                type="text"
                value={name}
                onChange={(event) => setName(event.target.value)}
                disabled={disabled}
                placeholder="Ex.: Gótico Slow Cinema"
                className="w-full rounded-[2px] border border-[#2E2E34] bg-[#141416] px-3 py-2 text-sm text-[#F2EDE4] focus:border-[#7E2A38] focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="curator-obscurity"
                className="block text-[11px] uppercase tracking-[0.14em] text-[#A8A298] mb-1.5"
              >
                Nível de obscuridade
              </label>
              <select
                id="curator-obscurity"
                value={obscurityLevel}
                onChange={(event) => setObscurityLevel(event.target.value as ObscurityLevel)}
                disabled={disabled}
                className="w-full rounded-[2px] border border-[#2E2E34] bg-[#141416] px-3 py-2 text-sm text-[#F2EDE4] focus:border-[#7E2A38] focus:outline-none"
              >
                <option value="balanced">Equilibrado</option>
                <option value="cult">Cult</option>
                <option value="underground">Underground / Subterrâneo</option>
              </select>
            </div>
          </div>

          <div>
            <label
              htmlFor="curator-subtitle"
              className="block text-[11px] uppercase tracking-[0.14em] text-[#A8A298] mb-1.5"
            >
              Subtítulo / Linha editorial
            </label>
            <input
              id="curator-subtitle"
              type="text"
              value={subtitle}
              onChange={(event) => setSubtitle(event.target.value)}
              disabled={disabled}
              placeholder="Uma frase que resume o recorte"
              className="w-full rounded-[2px] border border-[#2E2E34] bg-[#141416] px-3 py-2 text-sm text-[#F2EDE4] focus:border-[#7E2A38] focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="curator-manifesto"
              className="block text-[11px] uppercase tracking-[0.14em] text-[#A8A298] mb-1.5"
            >
              Manifesto (o que busca)
            </label>
            <textarea
              id="curator-manifesto"
              rows={3}
              value={manifesto}
              onChange={(event) => setManifesto(event.target.value)}
              disabled={disabled}
              className="w-full rounded-[2px] border border-[#2E2E34] bg-[#141416] px-3 py-2 text-sm text-[#F2EDE4] focus:border-[#7E2A38] focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="curator-reference-works"
                className="block text-[11px] uppercase tracking-[0.14em] text-[#A8A298] mb-1.5"
              >
                Diretores e filmes-farol
              </label>
              <textarea
                id="curator-reference-works"
                rows={2}
                value={referenceWorks}
                onChange={(event) => setReferenceWorks(event.target.value)}
                disabled={disabled}
                className="w-full rounded-[2px] border border-[#2E2E34] bg-[#141416] px-3 py-2 text-sm text-[#F2EDE4] focus:border-[#7E2A38] focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="curator-avoid-notes"
                className="block text-[11px] uppercase tracking-[0.14em] text-[#A8A298] mb-1.5"
              >
                O que evitar
              </label>
              <textarea
                id="curator-avoid-notes"
                rows={2}
                value={avoidNotes}
                onChange={(event) => setAvoidNotes(event.target.value)}
                disabled={disabled}
                className="w-full rounded-[2px] border border-[#2E2E34] bg-[#141416] px-3 py-2 text-sm text-[#F2EDE4] focus:border-[#7E2A38] focus:outline-none"
              />
            </div>
          </div>

          <TagInput
            tags={affinityTags}
            onChange={setAffinityTags}
            disabled={disabled}
            label="Tags de afinidade"
            inputId="curator-tags-input"
          />

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#2E2E34] pt-4">
            <div className="flex flex-wrap items-center gap-2">
              {isEditing ? (
                <button
                  type="button"
                  onClick={handleDuplicate}
                  disabled={disabled}
                  className="rounded-[2px] border border-[#2E2E34] bg-[#141416] px-3 py-2 text-xs uppercase tracking-[0.14em] text-[#A8A298] hover:border-[#A8A298] hover:text-[#F2EDE4] transition-colors cursor-pointer"
                >
                  Duplicar
                </button>
              ) : null}

              {isEditing && curator!.isPreset ? (
                <button
                  type="button"
                  onClick={handleResetPreset}
                  disabled={disabled}
                  className="rounded-[2px] border border-[#2E2E34] bg-[#141416] px-3 py-2 text-xs uppercase tracking-[0.14em] text-[#A8A298] hover:border-[#A8A298] hover:text-[#F2EDE4] transition-colors cursor-pointer"
                >
                  Restaurar padrão
                </button>
              ) : null}

              {isEditing && !curator!.isPreset ? (
                <button
                  type="button"
                  onClick={handleDelete}
                  disabled={disabled}
                  className="rounded-[2px] border border-[#7E2A38]/70 bg-[#141416] px-3 py-2 text-xs uppercase tracking-[0.14em] text-[#F2EDE4] hover:bg-[#7E2A38] transition-colors cursor-pointer"
                >
                  Excluir curador
                </button>
              ) : null}
            </div>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={onClose}
                disabled={disabled}
                className="rounded-[2px] border border-[#2E2E34] bg-[#141416] px-4 py-2 text-xs uppercase tracking-[0.14em] text-[#A8A298] hover:border-[#A8A298] hover:text-[#F2EDE4] transition-colors cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={disabled}
                className="rounded-[2px] border border-[#7E2A38] bg-[#7E2A38] px-4 py-2 text-xs font-medium uppercase tracking-[0.15em] text-[#F2EDE4] hover:border-[#943444] hover:bg-[#943444] transition-colors disabled:opacity-50 cursor-pointer"
              >
                {submitting ? 'Salvando...' : isEditing ? 'Salvar' : 'Criar curador'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
