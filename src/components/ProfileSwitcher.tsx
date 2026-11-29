'use client';

import { useEffect, useState, type FormEvent } from 'react';
import type { ProfileDTO } from '@/lib/types';

interface ProfileSwitcherProps {
  onProfileChanged?: () => void;
}

export function ProfileSwitcher({ onProfileChanged }: ProfileSwitcherProps) {
  const [profiles, setProfiles] = useState<ProfileDTO[]>([]);
  const [activeProfileId, setActiveProfileId] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);

  const [open, setOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    async function loadProfiles() {
      try {
        const res = await fetch('/api/profiles');
        if (!active || !res.ok) {
          return;
        }
        const data = (await res.json().catch(() => null)) as {
          profiles?: ProfileDTO[];
          activeProfileId?: string;
        } | null;
        if (!active || !data?.profiles || data.profiles.length === 0) {
          return;
        }
        setProfiles(data.profiles);
        setActiveProfileId(data.activeProfileId ?? data.profiles[0]!.id);
        setLoaded(true);
      } catch {
        // Silent fallback if profiles endpoint is unavailable
      }
    }

    void loadProfiles();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape' && !busy) {
        setOpen(false);
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [busy, open]);

  if (!loaded || profiles.length === 0) {
    return null;
  }

  const activeProfile =
    profiles.find((p) => p.id === activeProfileId) ?? profiles[0]!;

  async function handleSelectProfile(profileId: string) {
    if (profileId === activeProfile.id) {
      setOpen(false);
      return;
    }

    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/profiles/active', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ profileId }),
      });
      const data = (await res.json().catch(() => null)) as {
        activeProfile?: ProfileDTO;
        error?: string;
      } | null;

      if (!res.ok || !data?.activeProfile) {
        setError(data?.error || 'Não foi possível trocar de perfil.');
        return;
      }

      setActiveProfileId(data.activeProfile.id);
      setOpen(false);
      onProfileChanged?.();
    } catch {
      setError('Erro de conexão ao trocar de perfil.');
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const clean = newName.trim();
    if (!clean) {
      setError('Informe o nome do perfil.');
      return;
    }

    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/profiles', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: clean }),
      });
      const data = (await res.json().catch(() => null)) as {
        profile?: ProfileDTO;
        error?: string;
      } | null;

      if (!res.ok || !data?.profile) {
        setError(data?.error || 'Não foi possível criar o perfil.');
        return;
      }

      setProfiles((prev) => [...prev, data.profile!]);
      setNewName('');
    } catch {
      setError('Erro de conexão ao criar perfil.');
    } finally {
      setBusy(false);
    }
  }

  async function handleRenameProfile(id: string) {
    const clean = editingName.trim();
    if (!clean) {
      setError('O nome não pode ficar vazio.');
      return;
    }

    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/profiles/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: clean }),
      });
      const data = (await res.json().catch(() => null)) as {
        profile?: ProfileDTO;
        error?: string;
      } | null;

      if (!res.ok || !data?.profile) {
        setError(data?.error || 'Não foi possível renomear o perfil.');
        return;
      }

      setProfiles((prev) => prev.map((p) => (p.id === id ? data.profile! : p)));
      setEditingId(null);
      setEditingName('');
    } catch {
      setError('Erro de conexão ao renomear perfil.');
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteProfile(id: string) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/profiles/${id}`, { method: 'DELETE' });
      const data = (await res.json().catch(() => null)) as {
        deletedId?: string;
        error?: string;
      } | null;

      if (!res.ok) {
        setError(data?.error || 'Não foi possível excluir o perfil.');
        return;
      }

      const remaining = profiles.filter((p) => p.id !== id);
      setProfiles(remaining);
      if (activeProfileId === id && remaining[0]) {
        await handleSelectProfile(remaining[0].id);
      }
    } catch {
      setError('Erro de conexão ao excluir perfil.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setError(null);
          setOpen(true);
        }}
        aria-label={`Perfil ativo: ${activeProfile.name}`}
        className="inline-flex items-center gap-2 rounded-[2px] border border-[#2E2E34] bg-[#1E1E21] px-2.5 py-1 text-[11px] uppercase tracking-[0.14em] text-[#F2EDE4] hover:border-[#A8A298] transition-colors cursor-pointer"
      >
        <span className="inline-flex h-5 w-5 items-center justify-center border border-[#7E2A38] bg-[#141416] text-[10px] font-medium tracking-[0.08em] text-[#F2EDE4]">
          {activeProfile.monogram}
        </span>
        <span>{activeProfile.name}</span>
      </button>

      {open ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="profile-switcher-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#141416]/90 p-4 overflow-y-auto"
        >
          <div className="my-auto w-full max-w-md border border-[#2E2E34] bg-[#1E1E21] p-6 rounded-[2px] space-y-5">
            <div className="flex items-start justify-between gap-4 border-b border-[#2E2E34] pb-3.5">
              <div>
                <p className="text-[11px] uppercase tracking-[0.18em] text-[#A8A298]">
                  Perfis da Cinemateca
                </p>
                <h2
                  id="profile-switcher-title"
                  className="mt-1 font-serif text-2xl font-medium text-[#F2EDE4]"
                >
                  Alternar ou gerenciar perfis
                </h2>
              </div>

              <button
                type="button"
                onClick={() => setOpen(false)}
                disabled={busy}
                className="rounded-[2px] border border-[#2E2E34] bg-[#141416] px-2.5 py-1 text-[11px] uppercase tracking-[0.14em] text-[#A8A298] hover:text-[#F2EDE4] cursor-pointer"
              >
                Fechar
              </button>
            </div>

            {error ? (
              <p
                role="alert"
                className="border-l-2 border-[#7E2A38] bg-[#252529] px-3 py-2 text-xs text-[#F2EDE4]"
              >
                {error}
              </p>
            ) : null}

            <ul className="space-y-2">
              {profiles.map((profile) => {
                const isActive = profile.id === activeProfile.id;
                const isEditing = editingId === profile.id;

                return (
                  <li
                    key={profile.id}
                    className={`border rounded-[2px] p-3 ${
                      isActive
                        ? 'border-[#7E2A38] bg-[#141416]'
                        : 'border-[#2E2E34] bg-[#141416]/60'
                    }`}
                  >
                    {isEditing ? (
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={editingName}
                          onChange={(e) => setEditingName(e.target.value)}
                          disabled={busy}
                          aria-label="Novo nome do perfil"
                          className="w-full rounded-[2px] border border-[#2E2E34] bg-[#1E1E21] px-2.5 py-1.5 text-sm text-[#F2EDE4] focus:border-[#7E2A38] focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => void handleRenameProfile(profile.id)}
                          disabled={busy}
                          className="rounded-[2px] border border-[#7E2A38] bg-[#7E2A38] px-3 py-1.5 text-[11px] uppercase tracking-[0.12em] text-[#F2EDE4] cursor-pointer"
                        >
                          Salvar
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          disabled={busy}
                          className="rounded-[2px] border border-[#2E2E34] px-2.5 py-1.5 text-[11px] uppercase tracking-[0.12em] text-[#A8A298] cursor-pointer"
                        >
                          Cancelar
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => void handleSelectProfile(profile.id)}
                          disabled={busy}
                          className="flex items-center gap-2.5 text-left min-w-0 flex-1 cursor-pointer"
                        >
                          <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center border border-[#2E2E34] bg-[#1E1E21] text-xs font-medium text-[#F2EDE4]">
                            {profile.monogram}
                          </span>
                          <span className="min-w-0">
                            <span className="block text-sm font-medium text-[#F2EDE4] truncate">
                              {profile.name}
                            </span>
                            <span className="block text-[10px] uppercase tracking-[0.14em] text-[#A8A298]">
                              {isActive ? 'Ativo' : 'Selecionar'}
                            </span>
                          </span>
                        </button>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingId(profile.id);
                              setEditingName(profile.name);
                            }}
                            disabled={busy}
                            className="rounded-[2px] border border-[#2E2E34] px-2 py-1 text-[10px] uppercase tracking-[0.12em] text-[#A8A298] hover:text-[#F2EDE4] cursor-pointer"
                          >
                            Renomear
                          </button>
                          {!profile.isDefault ? (
                            <button
                              type="button"
                              onClick={() => void handleDeleteProfile(profile.id)}
                              disabled={busy}
                              className="rounded-[2px] border border-[#2E2E34] px-2 py-1 text-[10px] uppercase tracking-[0.12em] text-[#A8A298] hover:border-[#7E2A38] hover:text-[#F2EDE4] cursor-pointer"
                            >
                              Excluir
                            </button>
                          ) : null}
                        </div>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>

            <form onSubmit={handleCreateProfile} className="border-t border-[#2E2E34] pt-4 space-y-2.5">
              <label
                htmlFor="new-profile-name"
                className="block text-[11px] uppercase tracking-[0.14em] text-[#A8A298]"
              >
                Criar novo perfil
              </label>
              <div className="flex gap-2">
                <input
                  id="new-profile-name"
                  type="text"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  disabled={busy}
                  placeholder="Ex.: Ana"
                  className="w-full rounded-[2px] border border-[#2E2E34] bg-[#141416] px-3 py-2 text-sm text-[#F2EDE4] placeholder:text-[#A8A298]/60 focus:border-[#7E2A38] focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="shrink-0 rounded-[2px] border border-[#7E2A38] bg-[#7E2A38] px-4 py-2 text-xs font-medium uppercase tracking-[0.14em] text-[#F2EDE4] hover:bg-[#943444] disabled:opacity-50 cursor-pointer"
                >
                  Criar perfil
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </>
  );
}
