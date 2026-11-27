import 'server-only';
import { getSql } from './db';
import { getCuratorPresetByKey } from './curators-presets';
import {
  isValidationError,
  NotFoundError,
  validateUuid,
  ValidationError,
} from './movies';
import { normalizeTagList } from './tags';
import type { CuratorDTO, ObscurityLevel } from './types';

export { isValidationError, NotFoundError, ValidationError };

const MAX_CURATOR_NAME_LENGTH = 120;
const MAX_CURATOR_SUBTITLE_LENGTH = 200;
const MAX_CURATOR_MANIFESTO_LENGTH = 4000;
const MAX_CURATOR_REFERENCE_WORKS_LENGTH = 2000;
const MAX_CURATOR_AVOID_NOTES_LENGTH = 2000;
const MAX_CURATOR_SLUG_LENGTH = 80;
const MAX_SLUG_INSERT_RETRIES = 5;
const SLUG_SEARCH_PREFIX_LENGTH = MAX_CURATOR_SLUG_LENGTH - 12;

interface CuratorRow {
  id: string;
  slug: string;
  name: string;
  subtitle: string;
  manifesto: string;
  reference_works: string;
  avoid_notes: string;
  obscurity_level: ObscurityLevel;
  affinity_tags: string[] | null;
  is_preset: boolean;
  preset_key: string | null;
  created_at: string | Date;
  updated_at: string | Date;
}

function toIsoString(value: string | Date): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function mapCuratorRow(row: CuratorRow): CuratorDTO {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    subtitle: row.subtitle,
    manifesto: row.manifesto,
    referenceWorks: row.reference_works,
    avoidNotes: row.avoid_notes,
    obscurityLevel: row.obscurity_level,
    affinityTags: Array.isArray(row.affinity_tags) ? [...row.affinity_tags] : [],
    isPreset: Boolean(row.is_preset),
    presetKey: row.preset_key ?? null,
    createdAt: toIsoString(row.created_at),
    updatedAt: toIsoString(row.updated_at),
  };
}

function assertPlainObject(value: unknown): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new ValidationError('Dados do curador inválidos.');
  }
  const proto = Object.getPrototypeOf(value);
  if (proto !== null && proto !== Object.prototype) {
    throw new ValidationError('Dados do curador inválidos.');
  }
  return value as Record<string, unknown>;
}

function validateRequiredText(value: unknown, maxLength: number, label: string): string {
  if (typeof value !== 'string') {
    throw new ValidationError(`${label} é obrigatório.`);
  }
  const trimmed = value.trim();
  if (trimmed.length === 0) {
    throw new ValidationError(`${label} é obrigatório.`);
  }
  if (trimmed.length > maxLength) {
    throw new ValidationError(`${label} deve ter no máximo ${maxLength} caracteres.`);
  }
  return trimmed;
}

function validateDefaultEmptyText(value: unknown, maxLength: number, label: string): string {
  if (value === undefined || value === null) {
    return '';
  }
  if (typeof value !== 'string') {
    throw new ValidationError(`${label} inválido.`);
  }
  const trimmed = value.trim();
  if (trimmed.length > maxLength) {
    throw new ValidationError(`${label} deve ter no máximo ${maxLength} caracteres.`);
  }
  return trimmed;
}

function validateObscurityLevel(value: unknown): ObscurityLevel {
  if (value !== 'balanced' && value !== 'cult' && value !== 'underground') {
    throw new ValidationError('Nível de obscuridade inválido.');
  }
  return value;
}

function normalizeAffinityTags(rawTags: unknown): string[] {
  return normalizeTagList(rawTags).map((tag) => tag.name);
}

export function slugifyCuratorName(name: string): string {
  const slug = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, MAX_CURATOR_SLUG_LENGTH)
    .replace(/-+$/g, '');

  return slug || 'curador';
}

function buildSuffixedSlug(baseSlug: string, counter: number): string {
  const suffix = `-${counter}`;
  const maxBaseLength = MAX_CURATOR_SLUG_LENGTH - suffix.length;
  const trimmedBase = baseSlug.slice(0, maxBaseLength).replace(/-+$/g, '') || 'curador';
  return `${trimmedBase}${suffix}`;
}

async function generateUniqueSlug(baseSlug: string): Promise<{ slug: string; nextCounter: number }> {
  const sql = getSql();
  const likePattern =
    baseSlug.length <= SLUG_SEARCH_PREFIX_LENGTH
      ? `${baseSlug}-%`
      : `${baseSlug.slice(0, SLUG_SEARCH_PREFIX_LENGTH)}%`;
  const rows = (await sql.query(
    'SELECT slug FROM curators WHERE slug = $1 OR slug LIKE $2',
    [baseSlug, likePattern],
  )) as { slug: string }[];

  const taken = new Set(rows.map((row) => row.slug));
  if (!taken.has(baseSlug)) {
    return { slug: baseSlug, nextCounter: 2 };
  }

  let counter = 2;
  while (taken.has(buildSuffixedSlug(baseSlug, counter))) {
    counter += 1;
  }

  return {
    slug: buildSuffixedSlug(baseSlug, counter),
    nextCounter: counter + 1,
  };
}

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    String((error as { code: unknown }).code) === '23505'
  );
}

async function insertCustomCuratorWithSlugRetry(fields: {
  baseSlug: string;
  name: string;
  subtitle: string;
  manifesto: string;
  referenceWorks: string;
  avoidNotes: string;
  obscurityLevel: ObscurityLevel;
  affinityTags: string[];
}): Promise<CuratorDTO> {
  const sql = getSql();
  let { slug, nextCounter } = await generateUniqueSlug(fields.baseSlug);

  for (let attempt = 0; attempt <= MAX_SLUG_INSERT_RETRIES; attempt += 1) {
    try {
      const insertedRows = (await sql.query(
        `INSERT INTO curators (
           slug, name, subtitle, manifesto, reference_works, avoid_notes,
           obscurity_level, affinity_tags, is_preset, preset_key
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8::text[], FALSE, NULL)
         RETURNING *`,
        [
          slug,
          fields.name,
          fields.subtitle,
          fields.manifesto,
          fields.referenceWorks,
          fields.avoidNotes,
          fields.obscurityLevel,
          fields.affinityTags,
        ],
      )) as CuratorRow[];

      return mapCuratorRow(insertedRows[0]!);
    } catch (error) {
      if (isUniqueViolation(error) && attempt < MAX_SLUG_INSERT_RETRIES) {
        slug = buildSuffixedSlug(fields.baseSlug, nextCounter);
        nextCounter += 1;
        continue;
      }
      throw error;
    }
  }

  throw new Error('Falha ao gerar identificador único para o curador.');
}

export async function listCurators(): Promise<CuratorDTO[]> {
  const sql = getSql();
  const rows = (await sql.query(
    `SELECT *
     FROM curators
     ORDER BY is_preset DESC, created_at ASC, name ASC`,
  )) as CuratorRow[];

  return rows.map(mapCuratorRow);
}

export async function getCuratorById(id: string): Promise<CuratorDTO> {
  const curatorId = validateUuid(id, 'ID do curador');
  const sql = getSql();
  const rows = (await sql.query(
    'SELECT * FROM curators WHERE id = $1 LIMIT 1',
    [curatorId],
  )) as CuratorRow[];

  const row = rows[0];
  if (!row) {
    throw new NotFoundError('Curador não encontrado.');
  }

  return mapCuratorRow(row);
}

export async function createCurator(input: unknown): Promise<CuratorDTO> {
  const payload = assertPlainObject(input);

  const name = validateRequiredText(payload.name, MAX_CURATOR_NAME_LENGTH, 'Nome do curador');
  const subtitle = validateRequiredText(payload.subtitle, MAX_CURATOR_SUBTITLE_LENGTH, 'Subtítulo');
  const manifesto = validateRequiredText(payload.manifesto, MAX_CURATOR_MANIFESTO_LENGTH, 'Manifesto');
  const referenceWorks = validateDefaultEmptyText(
    payload.referenceWorks,
    MAX_CURATOR_REFERENCE_WORKS_LENGTH,
    'Diretores e filmes-farol',
  );
  const avoidNotes = validateDefaultEmptyText(
    payload.avoidNotes,
    MAX_CURATOR_AVOID_NOTES_LENGTH,
    'O que evitar',
  );
  const obscurityLevel = validateObscurityLevel(payload.obscurityLevel);
  const affinityTags = normalizeAffinityTags(payload.affinityTags);
  const baseSlug = slugifyCuratorName(name);

  return insertCustomCuratorWithSlugRetry({
    baseSlug,
    name,
    subtitle,
    manifesto,
    referenceWorks,
    avoidNotes,
    obscurityLevel,
    affinityTags,
  });
}

export async function updateCurator(id: string, patch: unknown): Promise<CuratorDTO> {
  const curatorId = validateUuid(id, 'ID do curador');
  const payload = assertPlainObject(patch);
  const sql = getSql();

  const existingRows = (await sql.query(
    'SELECT * FROM curators WHERE id = $1 LIMIT 1',
    [curatorId],
  )) as CuratorRow[];
  const existing = existingRows[0];

  if (!existing) {
    throw new NotFoundError('Curador não encontrado.');
  }

  const nextName =
    payload.name !== undefined
      ? validateRequiredText(payload.name, MAX_CURATOR_NAME_LENGTH, 'Nome do curador')
      : existing.name;
  const nextSubtitle =
    payload.subtitle !== undefined
      ? validateRequiredText(payload.subtitle, MAX_CURATOR_SUBTITLE_LENGTH, 'Subtítulo')
      : existing.subtitle;
  const nextManifesto =
    payload.manifesto !== undefined
      ? validateRequiredText(payload.manifesto, MAX_CURATOR_MANIFESTO_LENGTH, 'Manifesto')
      : existing.manifesto;
  const nextReferenceWorks =
    payload.referenceWorks !== undefined
      ? validateDefaultEmptyText(
          payload.referenceWorks,
          MAX_CURATOR_REFERENCE_WORKS_LENGTH,
          'Diretores e filmes-farol',
        )
      : existing.reference_works;
  const nextAvoidNotes =
    payload.avoidNotes !== undefined
      ? validateDefaultEmptyText(
          payload.avoidNotes,
          MAX_CURATOR_AVOID_NOTES_LENGTH,
          'O que evitar',
        )
      : existing.avoid_notes;
  const nextObscurityLevel =
    payload.obscurityLevel !== undefined
      ? validateObscurityLevel(payload.obscurityLevel)
      : existing.obscurity_level;
  const nextAffinityTags =
    payload.affinityTags !== undefined
      ? normalizeAffinityTags(payload.affinityTags)
      : Array.isArray(existing.affinity_tags)
        ? existing.affinity_tags
        : [];

  const updatedRows = (await sql.query(
    `UPDATE curators
     SET name = $1,
         subtitle = $2,
         manifesto = $3,
         reference_works = $4,
         avoid_notes = $5,
         obscurity_level = $6,
         affinity_tags = $7::text[],
         updated_at = NOW()
     WHERE id = $8
     RETURNING *`,
    [
      nextName,
      nextSubtitle,
      nextManifesto,
      nextReferenceWorks,
      nextAvoidNotes,
      nextObscurityLevel,
      nextAffinityTags,
      curatorId,
    ],
  )) as CuratorRow[];

  const updated = updatedRows[0];
  if (!updated) {
    throw new NotFoundError('Curador não encontrado.');
  }

  return mapCuratorRow(updated);
}

export async function deleteCurator(id: string): Promise<{ deletedId: string }> {
  const curatorId = validateUuid(id, 'ID do curador');
  const sql = getSql();

  const existingRows = (await sql.query(
    'SELECT id, is_preset FROM curators WHERE id = $1 LIMIT 1',
    [curatorId],
  )) as { id: string; is_preset: boolean }[];

  const existing = existingRows[0];
  if (!existing) {
    throw new NotFoundError('Curador não encontrado.');
  }

  if (existing.is_preset) {
    throw new ValidationError(
      'Curadores padrão não podem ser excluídos. Você pode editá-los, duplicá-los ou restaurar o padrão.',
    );
  }

  const deletedRows = (await sql.query(
    'DELETE FROM curators WHERE id = $1 RETURNING id',
    [curatorId],
  )) as { id: string }[];

  if (deletedRows.length === 0) {
    throw new NotFoundError('Curador não encontrado.');
  }

  return { deletedId: deletedRows[0]!.id };
}

function truncateUtf16Safely(text: string, maxCodeUnits: number): string {
  if (text.length <= maxCodeUnits) {
    return text;
  }

  let result = '';
  for (const char of text) {
    if (result.length + char.length > maxCodeUnits) {
      break;
    }
    result += char;
  }
  return result;
}

export async function duplicateCurator(id: string): Promise<CuratorDTO> {
  const existing = await getCuratorById(id);
  const copySuffix = ' (Cópia)';
  const maxPrefixLength = MAX_CURATOR_NAME_LENGTH - copySuffix.length;
  const copyName =
    existing.name.length <= maxPrefixLength
      ? `${existing.name}${copySuffix}`
      : `${truncateUtf16Safely(existing.name, maxPrefixLength).trimEnd()}${copySuffix}`;

  const baseSlug = slugifyCuratorName(copyName);

  return insertCustomCuratorWithSlugRetry({
    baseSlug,
    name: copyName,
    subtitle: existing.subtitle,
    manifesto: existing.manifesto,
    referenceWorks: existing.referenceWorks,
    avoidNotes: existing.avoidNotes,
    obscurityLevel: existing.obscurityLevel,
    affinityTags: existing.affinityTags,
  });
}

export async function resetPresetCurator(id: string): Promise<CuratorDTO> {
  const curatorId = validateUuid(id, 'ID do curador');
  const sql = getSql();

  const existingRows = (await sql.query(
    'SELECT * FROM curators WHERE id = $1 LIMIT 1',
    [curatorId],
  )) as CuratorRow[];
  const existing = existingRows[0];

  if (!existing) {
    throw new NotFoundError('Curador não encontrado.');
  }

  if (!existing.is_preset || !existing.preset_key) {
    throw new ValidationError('Apenas curadores padrão podem ser restaurados.');
  }

  const preset = getCuratorPresetByKey(existing.preset_key);
  if (!preset) {
    throw new NotFoundError('Definição padrão do curador não encontrada.');
  }

  const updatedRows = (await sql.query(
    `UPDATE curators
     SET name = $1,
         subtitle = $2,
         manifesto = $3,
         reference_works = $4,
         avoid_notes = $5,
         obscurity_level = $6,
         affinity_tags = $7::text[],
         updated_at = NOW()
     WHERE id = $8
     RETURNING *`,
    [
      preset.name,
      preset.subtitle,
      preset.manifesto,
      preset.referenceWorks,
      preset.avoidNotes,
      preset.obscurityLevel,
      preset.affinityTags,
      curatorId,
    ],
  )) as CuratorRow[];

  const updated = updatedRows[0];
  if (!updated) {
    throw new NotFoundError('Curador não encontrado.');
  }

  return mapCuratorRow(updated);
}
