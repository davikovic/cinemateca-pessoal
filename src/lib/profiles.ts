import 'server-only';
import { cookies } from 'next/headers';
import { PROFILE_COOKIE_MAX_AGE_SECONDS, PROFILE_COOKIE_NAME } from './constants';
import { getSql } from './db';
import { NotFoundError, validateUuid, ValidationError } from './movies';
import type { ProfileDTO } from './types';

const MAX_PROFILE_NAME_LENGTH = 40;
const MAX_PROFILE_SLUG_LENGTH = 60;
const MAX_SLUG_RETRIES = 5;

interface ProfileRow {
  id: string;
  name: string;
  slug: string;
  monogram: string;
  is_default: boolean;
  created_at: string | Date;
  updated_at: string | Date;
}

function toIsoString(value: string | Date): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function mapProfileRow(row: ProfileRow): ProfileDTO {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    monogram: row.monogram,
    isDefault: Boolean(row.is_default),
    createdAt: toIsoString(row.created_at),
    updatedAt: toIsoString(row.updated_at),
  };
}

export function computeMonogram(name: string): string {
  const clean = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .trim();

  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    const first = parts[0]![0] ?? '';
    const second = parts[1]![0] ?? '';
    return `${first}${second}`.toUpperCase() || 'PR';
  }
  if (parts.length === 1) {
    return parts[0]!.slice(0, 2).toUpperCase() || 'PR';
  }
  return 'PR';
}

export function slugifyProfileName(name: string): string {
  const slug = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, MAX_PROFILE_SLUG_LENGTH)
    .replace(/-+$/g, '');
  return slug || 'perfil';
}

function validateProfileName(raw: unknown): string {
  if (typeof raw !== 'string') {
    throw new ValidationError('Nome do perfil é obrigatório.');
  }
  const trimmed = raw.trim().replace(/\s+/g, ' ');
  if (trimmed.length === 0) {
    throw new ValidationError('Nome do perfil é obrigatório.');
  }
  if (trimmed.length > MAX_PROFILE_NAME_LENGTH) {
    throw new ValidationError(`Nome do perfil deve ter no máximo ${MAX_PROFILE_NAME_LENGTH} caracteres.`);
  }
  return trimmed;
}

export function getProfileCookieOptions(maxAge = PROFILE_COOKIE_MAX_AGE_SECONDS) {
  return {
    name: PROFILE_COOKIE_NAME,
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge,
  };
}

export async function listProfiles(): Promise<ProfileDTO[]> {
  const sql = getSql();
  const rows = (await sql.query(
    `SELECT *
     FROM profiles
     ORDER BY is_default DESC, created_at ASC, name ASC`,
  )) as ProfileRow[];
  return rows.map(mapProfileRow);
}

export async function getDefaultProfile(): Promise<ProfileDTO> {
  const sql = getSql();
  const rows = (await sql.query(
    `SELECT *
     FROM profiles
     ORDER BY is_default DESC, created_at ASC
     LIMIT 1`,
  )) as ProfileRow[];

  if (rows[0]) {
    return mapProfileRow(rows[0]);
  }

  const inserted = (await sql.query(
    `INSERT INTO profiles (name, slug, monogram, is_default)
     VALUES ('Principal', 'principal', 'PR', TRUE)
     ON CONFLICT (slug) DO UPDATE SET is_default = TRUE
     RETURNING *`,
  )) as ProfileRow[];

  return mapProfileRow(inserted[0]!);
}

export async function getProfileById(id: string): Promise<ProfileDTO> {
  const profileId = validateUuid(id, 'ID do perfil');
  const sql = getSql();
  const rows = (await sql.query(
    'SELECT * FROM profiles WHERE id = $1 LIMIT 1',
    [profileId],
  )) as ProfileRow[];

  const row = rows[0];
  if (!row) {
    throw new NotFoundError('Perfil não encontrado.');
  }
  return mapProfileRow(row);
}

export async function tryResolveActiveProfile(): Promise<ProfileDTO | null> {
  try {
    return await resolveActiveProfile();
  } catch {
    return null;
  }
}

export async function resolveActiveProfile(): Promise<ProfileDTO> {
  try {
    const cookieStore = await cookies();
    const rawId = cookieStore.get(PROFILE_COOKIE_NAME)?.value?.trim();
    if (rawId) {
      const validId = validateUuid(rawId, 'ID do perfil');
      const sql = getSql();
      const rows = (await sql.query(
        'SELECT * FROM profiles WHERE id = $1 LIMIT 1',
        [validId],
      )) as ProfileRow[];
      if (rows[0]) {
        return mapProfileRow(rows[0]);
      }
    }
  } catch {
    // Fallback to default profile
  }

  return getDefaultProfile();
}

export async function createProfile(input: { name: unknown }): Promise<ProfileDTO> {
  const name = validateProfileName(input.name);
  const monogram = computeMonogram(name);
  const baseSlug = slugifyProfileName(name);
  const sql = getSql();

  const existing = (await sql.query(
    'SELECT slug FROM profiles WHERE slug = $1 OR slug LIKE $2',
    [baseSlug, `${baseSlug}-%`],
  )) as { slug: string }[];
  const taken = new Set(existing.map((r) => r.slug));

  let slug = baseSlug;
  let counter = 2;
  while (taken.has(slug)) {
    const suffix = `-${counter}`;
    slug = `${baseSlug.slice(0, MAX_PROFILE_SLUG_LENGTH - suffix.length)}${suffix}`;
    counter += 1;
  }

  for (let attempt = 0; attempt <= MAX_SLUG_RETRIES; attempt += 1) {
    try {
      const rows = (await sql.query(
        `INSERT INTO profiles (name, slug, monogram, is_default)
         VALUES ($1, $2, $3, FALSE)
         RETURNING *`,
        [name, slug, monogram],
      )) as ProfileRow[];
      return mapProfileRow(rows[0]!);
    } catch (error) {
      const code =
        typeof error === 'object' && error !== null && 'code' in error
          ? String((error as { code: unknown }).code)
          : null;
      if (code === '23505' && attempt < MAX_SLUG_RETRIES) {
        const suffix = `-${counter}`;
        slug = `${baseSlug.slice(0, MAX_PROFILE_SLUG_LENGTH - suffix.length)}${suffix}`;
        counter += 1;
        continue;
      }
      throw error;
    }
  }

  throw new Error('Não foi possível criar o perfil.');
}

export async function updateProfile(id: string, input: { name: unknown }): Promise<ProfileDTO> {
  const profileId = validateUuid(id, 'ID do perfil');
  const name = validateProfileName(input.name);
  const monogram = computeMonogram(name);
  const sql = getSql();

  const rows = (await sql.query(
    `UPDATE profiles
     SET name = $1,
         monogram = $2,
         updated_at = NOW()
     WHERE id = $3
     RETURNING *`,
    [name, monogram, profileId],
  )) as ProfileRow[];

  if (!rows[0]) {
    throw new NotFoundError('Perfil não encontrado.');
  }
  return mapProfileRow(rows[0]);
}

export async function deleteProfile(id: string): Promise<{ deletedId: string }> {
  const profileId = validateUuid(id, 'ID do perfil');
  const sql = getSql();

  const existing = (await sql.query(
    'SELECT id, is_default FROM profiles WHERE id = $1 LIMIT 1',
    [profileId],
  )) as { id: string; is_default: boolean }[];

  if (!existing[0]) {
    throw new NotFoundError('Perfil não encontrado.');
  }

  if (existing[0].is_default) {
    throw new ValidationError('O perfil principal não pode ser excluído.');
  }

  await sql.query('DELETE FROM profiles WHERE id = $1', [profileId]);
  return { deletedId: profileId };
}
