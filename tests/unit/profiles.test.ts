import { randomUUID } from 'node:crypto';
import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
  profiles: [] as Array<{
    id: string;
    name: string;
    slug: string;
    monogram: string;
    is_default: boolean;
    created_at: string;
    updated_at: string;
  }>,
  activeCookieId: null as string | null,
}));

vi.mock('server-only', () => ({}));

vi.mock('next/headers', () => ({
  cookies: vi.fn(async () => ({
    get: (name: string) =>
      name === 'cinemateca_profile' && state.activeCookieId
        ? { value: state.activeCookieId }
        : undefined,
  })),
}));

vi.mock('@/lib/auth', () => ({
  requireApiSession: vi.fn(async () => ({ errorResponse: null })),
}));

vi.mock('@/lib/db', () => ({
  getSql: () => ({
    query: vi.fn(async (sqlText: string, params: unknown[] = []) => {
      const sql = sqlText.replace(/\s+/g, ' ').trim();

      if (sql.startsWith('SELECT * FROM profiles ORDER BY')) {
        return [...state.profiles];
      }

      if (sql.startsWith('SELECT * FROM profiles WHERE id = $1')) {
        const id = params[0] as string;
        return state.profiles.filter((p) => p.id === id);
      }

      if (sql.startsWith('SELECT slug FROM profiles WHERE slug')) {
        return state.profiles.map((p) => ({ slug: p.slug }));
      }

      if (sql.startsWith('INSERT INTO profiles (name, slug, monogram, is_default)')) {
        const now = new Date().toISOString();
        const row = {
          id: randomUUID(),
          name: params[0] as string,
          slug: params[1] as string,
          monogram: params[2] as string,
          is_default: false,
          created_at: now,
          updated_at: now,
        };
        state.profiles.push(row);
        return [row];
      }

      if (sql.startsWith('UPDATE profiles SET name = $1')) {
        const id = params[2] as string;
        const found = state.profiles.find((p) => p.id === id);
        if (!found) return [];
        found.name = params[0] as string;
        found.monogram = params[1] as string;
        found.updated_at = new Date().toISOString();
        return [found];
      }

      if (sql.startsWith('SELECT id, is_default FROM profiles WHERE id = $1')) {
        const id = params[0] as string;
        return state.profiles
          .filter((p) => p.id === id)
          .map((p) => ({ id: p.id, is_default: p.is_default }));
      }

      if (sql.startsWith('DELETE FROM profiles WHERE id = $1')) {
        const id = params[0] as string;
        state.profiles = state.profiles.filter((p) => p.id !== id);
        return [];
      }

      return [];
    }),
  }),
}));

import { DELETE as deleteProfileRoute } from '@/app/api/profiles/[id]/route';
import {
  computeMonogram,
  createProfile,
  resolveActiveProfile,
  updateProfile,
} from '@/lib/profiles';

describe('profiles domain and API protection', () => {
  const defaultId = '10000000-0000-4000-8000-000000000001';

  beforeEach(() => {
    const now = '2026-11-28T00:00:00.000Z';
    state.profiles = [
      {
        id: defaultId,
        name: 'Principal',
        slug: 'principal',
        monogram: 'PR',
        is_default: true,
        created_at: now,
        updated_at: now,
      },
    ];
    state.activeCookieId = null;
  });

  it('computes clean 1-2 character monograms', () => {
    expect(computeMonogram('Principal')).toBe('PR');
    expect(computeMonogram('Davi Kovic')).toBe('DK');
    expect(computeMonogram('Ágatha')).toBe('AG');
    expect(computeMonogram('A')).toBe('A');
  });

  it('creates, renames, and resolves active profile with default fallback', async () => {
    const fallback = await resolveActiveProfile();
    expect(fallback.id).toBe(defaultId);

    const ana = await createProfile({ name: 'Ana Beatriz' });
    expect(ana.monogram).toBe('AB');
    expect(ana.isDefault).toBe(false);

    state.activeCookieId = ana.id;
    const active = await resolveActiveProfile();
    expect(active.id).toBe(ana.id);

    const renamed = await updateProfile(ana.id, { name: 'Ana Clara' });
    expect(renamed.name).toBe('Ana Clara');
    expect(renamed.monogram).toBe('AC');
  });

  it('forbids deleting the default profile with 403', async () => {
    const req = new NextRequest(`http://localhost:3000/api/profiles/${defaultId}`, {
      method: 'DELETE',
    });
    const res = await deleteProfileRoute(req, { params: Promise.resolve({ id: defaultId }) });
    expect(res.status).toBe(403);
  });
});
