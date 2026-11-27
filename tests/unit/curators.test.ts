import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CURATOR_PRESETS, getCuratorPresetByKey } from '@/lib/curators-presets';
import { getAiCuratorFallbackModel, getAiCuratorModel } from '@/lib/env';
import { normalizeTagList } from '@/lib/tags';
import type { ObscurityLevel } from '@/lib/types';

const ROOT_DIR = path.resolve(__dirname, '../..');

interface StoredCurator {
  id: string;
  slug: string;
  name: string;
  subtitle: string;
  manifesto: string;
  reference_works: string;
  avoid_notes: string;
  obscurity_level: ObscurityLevel;
  affinity_tags: string[];
  is_preset: boolean;
  preset_key: string | null;
  created_at: string;
  updated_at: string;
}

const store = {
  curators: [] as StoredCurator[],
  simulateSlugRaceOnce: false,
};

function seedCuratorsStore() {
  const baseTime = Date.parse('2026-01-01T00:00:00.000Z');
  store.curators = CURATOR_PRESETS.map((preset, index) => {
    const timestamp = new Date(baseTime + index * 1000).toISOString();
    return {
      id: randomUUID(),
      slug: preset.slug,
      name: preset.name,
      subtitle: preset.subtitle,
      manifesto: preset.manifesto,
      reference_works: preset.referenceWorks,
      avoid_notes: preset.avoidNotes,
      obscurity_level: preset.obscurityLevel,
      affinity_tags: [...preset.affinityTags],
      is_preset: true,
      preset_key: preset.presetKey,
      created_at: timestamp,
      updated_at: timestamp,
    };
  });
  store.simulateSlugRaceOnce = false;
}

function sqlLikeMatches(value: string, pattern: string): boolean {
  let regexPattern = '^';
  for (const char of pattern) {
    if (char === '%') {
      regexPattern += '.*';
    } else if (char === '_') {
      regexPattern += '.';
    } else {
      regexPattern += char.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    }
  }
  regexPattern += '$';
  return new RegExp(regexPattern, 's').test(value);
}

function hasLoneSurrogate(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = value.charCodeAt(i + 1);
      if (!(next >= 0xdc00 && next <= 0xdfff)) {
        return true;
      }
      i += 1;
    } else if (code >= 0xdc00 && code <= 0xdfff) {
      return true;
    }
  }
  return false;
}

function assertValidUtf8Strings(values: unknown[]): void {
  for (const item of values) {
    if (typeof item === 'string' && hasLoneSurrogate(item)) {
      const err = new Error('invalid byte sequence for encoding "UTF8": lone surrogate') as Error & {
        code: string;
      };
      err.code = '22021';
      throw err;
    }
    if (Array.isArray(item)) {
      assertValidUtf8Strings(item);
    }
  }
}

function createInMemoryCuratorsSql() {
  const query = async (sqlText: string, params: unknown[] = []): Promise<unknown[]> => {
    const normalized = sqlText.replace(/\s+/g, ' ').trim();

    if (normalized.startsWith('SELECT * FROM curators ORDER BY is_preset DESC')) {
      return [...store.curators]
        .sort((a, b) => {
          if (a.is_preset !== b.is_preset) return a.is_preset ? -1 : 1;
          const timeDiff = Date.parse(a.created_at) - Date.parse(b.created_at);
          if (timeDiff !== 0) return timeDiff;
          return a.name.localeCompare(b.name);
        })
        .map((row) => ({ ...row, affinity_tags: [...row.affinity_tags] }));
    }

    if (normalized === 'SELECT * FROM curators WHERE id = $1 LIMIT 1') {
      const id = params[0] as string;
      const found = store.curators.find((c) => c.id === id);
      return found ? [{ ...found, affinity_tags: [...found.affinity_tags] }] : [];
    }

    if (normalized === 'SELECT id, is_preset FROM curators WHERE id = $1 LIMIT 1') {
      const id = params[0] as string;
      const found = store.curators.find((c) => c.id === id);
      return found ? [{ id: found.id, is_preset: found.is_preset }] : [];
    }

    if (normalized === 'SELECT slug FROM curators WHERE slug = $1 OR slug LIKE $2') {
      const baseSlug = params[0] as string;
      const likePattern = params[1] as string;
      return store.curators
        .filter((c) => c.slug === baseSlug || sqlLikeMatches(c.slug, likePattern))
        .map((c) => ({ slug: c.slug }));
    }

    if (normalized.startsWith('INSERT INTO curators (')) {
      assertValidUtf8Strings(params);
      const slug = params[0] as string;
      if (store.simulateSlugRaceOnce) {
        store.simulateSlugRaceOnce = false;
        const err = new Error('duplicate key value violates unique constraint "curators_slug_key"') as Error & {
          code: string;
        };
        err.code = '23505';
        throw err;
      }

      if (store.curators.some((c) => c.slug === slug)) {
        const err = new Error('duplicate key value violates unique constraint "curators_slug_key"') as Error & {
          code: string;
        };
        err.code = '23505';
        throw err;
      }

      const now = new Date(Date.now() + store.curators.length * 1000).toISOString();
      const row: StoredCurator = {
        id: randomUUID(),
        slug,
        name: params[1] as string,
        subtitle: params[2] as string,
        manifesto: params[3] as string,
        reference_works: params[4] as string,
        avoid_notes: params[5] as string,
        obscurity_level: params[6] as ObscurityLevel,
        affinity_tags: [...(params[7] as string[])],
        is_preset: false,
        preset_key: null,
        created_at: now,
        updated_at: now,
      };
      store.curators.push(row);
      return [{ ...row, affinity_tags: [...row.affinity_tags] }];
    }

    if (normalized.startsWith('UPDATE curators SET name = $1')) {
      assertValidUtf8Strings(params);
      const id = params[7] as string;
      const target = store.curators.find((c) => c.id === id);
      if (!target) return [];

      target.name = params[0] as string;
      target.subtitle = params[1] as string;
      target.manifesto = params[2] as string;
      target.reference_works = params[3] as string;
      target.avoid_notes = params[4] as string;
      target.obscurity_level = params[5] as ObscurityLevel;
      target.affinity_tags = [...(params[6] as string[])];
      target.updated_at = new Date().toISOString();

      return [{ ...target, affinity_tags: [...target.affinity_tags] }];
    }

    if (normalized === 'DELETE FROM curators WHERE id = $1 RETURNING id') {
      const id = params[0] as string;
      const idx = store.curators.findIndex((c) => c.id === id);
      if (idx === -1) return [];
      store.curators.splice(idx, 1);
      return [{ id }];
    }

    throw new Error(`Unhandled SQL query in curators test mock: ${normalized}`);
  };

  return { query };
}

const mockSqlInstance = createInMemoryCuratorsSql();

vi.mock('@/lib/db', () => ({
  getSql: vi.fn(() => mockSqlInstance),
}));

import {
  createCurator,
  deleteCurator,
  duplicateCurator,
  getCuratorById,
  isValidationError,
  listCurators,
  NotFoundError,
  resetPresetCurator,
  slugifyCuratorName,
  updateCurator,
  ValidationError,
} from '@/lib/curators';

function splitSqlStatementsLikeMigrate(sqlContent: string): string[] {
  const withoutLineComments = sqlContent
    .split(/\r?\n/)
    .map((line) => (line.trimStart().startsWith('--') ? '' : line))
    .join('\n');

  return withoutLineComments
    .split(';')
    .map((statement) => statement.trim())
    .filter((statement) => statement.length > 0);
}

interface ParsedSqlPresetSeed {
  slug: string;
  name: string;
  subtitle: string;
  manifesto: string;
  referenceWorks: string;
  avoidNotes: string;
  obscurityLevel: string;
  affinityTags: string[];
  isPreset: boolean;
  presetKey: string;
}

function parseSqlPresetSeeds(insertStatement: string): ParsedSqlPresetSeed[] {
  const valuesSplit = insertStatement.split(/\bVALUES\b/i);
  if (valuesSplit.length < 2) {
    throw new Error('Could not find VALUES in preset INSERT statement');
  }
  const body = valuesSplit[1]!.replace(/\bON\s+CONFLICT\s*\(\s*preset_key\s*\)\s*DO\s+NOTHING\s*$/i, '').trim();

  const tupleMatches = Array.from(
    body.matchAll(
      /\(\s*'([^']*)'\s*,\s*'([^']*)'\s*,\s*'([^']*)'\s*,\s*'([^']*)'\s*,\s*'([^']*)'\s*,\s*'([^']*)'\s*,\s*'([^']*)'\s*,\s*ARRAY\[([^\]]*)\]\s*,\s*(TRUE|FALSE)\s*,\s*'([^']*)'\s*\)/g,
    ),
  );

  return tupleMatches.map((match) => {
    const rawArray = match[8]!;
    const affinityTags = Array.from(rawArray.matchAll(/'([^']*)'/g)).map((m) => m[1]!);
    return {
      slug: match[1]!,
      name: match[2]!,
      subtitle: match[3]!,
      manifesto: match[4]!,
      referenceWorks: match[5]!,
      avoidNotes: match[6]!,
      obscurityLevel: match[7]!,
      affinityTags,
      isPreset: match[9] === 'TRUE',
      presetKey: match[10]!,
    };
  });
}

describe('Phase 2 Migration, Presets, Env Helpers & Curators Domain', () => {
  const ORIGINAL_MODEL = process.env.AI_CURATOR_MODEL;
  const ORIGINAL_FALLBACK = process.env.AI_CURATOR_FALLBACK_MODEL;

  beforeEach(() => {
    seedCuratorsStore();
  });

  afterEach(() => {
    if (ORIGINAL_MODEL === undefined) delete process.env.AI_CURATOR_MODEL;
    else process.env.AI_CURATOR_MODEL = ORIGINAL_MODEL;

    if (ORIGINAL_FALLBACK === undefined) delete process.env.AI_CURATOR_FALLBACK_MODEL;
    else process.env.AI_CURATOR_FALLBACK_MODEL = ORIGINAL_FALLBACK;

    vi.restoreAllMocks();
  });

  it('keeps db/migrations/002_curators.sql safe for scripts/migrate.ts naive semicolon splitting and idempotency', () => {
    const migrationPath = path.join(ROOT_DIR, 'db/migrations/002_curators.sql');
    const sqlContent = fs.readFileSync(migrationPath, 'utf8');

    expect(sqlContent).not.toContain('/*');
    expect(sqlContent).not.toContain('*/');
    expect(sqlContent).not.toMatch(/\bBEGIN\b/i);
    expect(sqlContent).not.toMatch(/\bCOMMIT\b/i);

    for (const line of sqlContent.split(/\r?\n/)) {
      const trimmed = line.trimStart();
      if (!trimmed.startsWith('--')) {
        expect(line).not.toContain('--');
      }
    }

    const statements = splitSqlStatementsLikeMigrate(sqlContent);
    expect(statements.length).toBeGreaterThanOrEqual(13);

    for (const statement of statements) {
      const singleQuoteCount = (statement.match(/'/g) ?? []).length;
      expect(singleQuoteCount % 2).toBe(0);
    }

    expect(sqlContent).toContain('CREATE TABLE IF NOT EXISTS curators');
    expect(sqlContent).toContain('CREATE TABLE IF NOT EXISTS curator_dossiers');
    expect(sqlContent).toContain('CREATE TABLE IF NOT EXISTS curator_dossier_items');
    expect(sqlContent).toContain('CREATE TABLE IF NOT EXISTS curator_dismissals');
    expect(sqlContent).toContain('CREATE INDEX IF NOT EXISTS idx_curators_is_preset_created_at');
    expect(sqlContent).toContain('CREATE INDEX IF NOT EXISTS idx_curator_dossiers_curator_created_at');
    expect(sqlContent).toContain('CREATE INDEX IF NOT EXISTS idx_curator_dossier_items_dossier_position');
    expect(sqlContent).toContain('CREATE INDEX IF NOT EXISTS idx_curator_dismissals_normalized_title');
    expect(sqlContent).toContain('ON CONFLICT (preset_key) DO NOTHING');
  });

  it('matches CURATOR_PRESETS character-for-character with db/migrations/002_curators.sql and has valid tags', () => {
    const migrationPath = path.join(ROOT_DIR, 'db/migrations/002_curators.sql');
    const sqlContent = fs.readFileSync(migrationPath, 'utf8');
    const statements = splitSqlStatementsLikeMigrate(sqlContent);
    const insertStatement = statements.find((s) => s.startsWith('INSERT INTO curators'));
    expect(insertStatement).toBeDefined();

    const parsedSeeds = parseSqlPresetSeeds(insertStatement!);
    expect(parsedSeeds).toHaveLength(4);
    expect(CURATOR_PRESETS).toHaveLength(4);

    expect(CURATOR_PRESETS.map((p) => p.presetKey)).toEqual([
      'new-european-extremism',
      'sensory-hypnotic',
      'nihilist-post-horror',
      'catalog-dialogue',
    ]);

    for (let i = 0; i < CURATOR_PRESETS.length; i += 1) {
      const preset = CURATOR_PRESETS[i]!;
      const sqlSeed = parsedSeeds[i]!;

      expect(sqlSeed.isPreset).toBe(true);
      expect(sqlSeed.presetKey).toBe(preset.presetKey);
      expect(sqlSeed.slug).toBe(preset.slug);
      expect(sqlSeed.name).toBe(preset.name);
      expect(sqlSeed.subtitle).toBe(preset.subtitle);
      expect(sqlSeed.manifesto).toBe(preset.manifesto);
      expect(sqlSeed.referenceWorks).toBe(preset.referenceWorks);
      expect(sqlSeed.avoidNotes).toBe(preset.avoidNotes);
      expect(sqlSeed.obscurityLevel).toBe(preset.obscurityLevel);
      expect(sqlSeed.affinityTags).toEqual(preset.affinityTags);

      expect(preset.name).not.toContain(';');
      expect(preset.subtitle).not.toContain(';');
      expect(preset.manifesto).not.toContain(';');
      expect(preset.referenceWorks).not.toContain(';');
      expect(preset.avoidNotes).not.toContain(';');

      const normalizedTags = normalizeTagList(preset.affinityTags).map((t) => t.name);
      expect(normalizedTags).toEqual(preset.affinityTags);
      expect(getCuratorPresetByKey(preset.presetKey)).toEqual(preset);
    }

    expect(getCuratorPresetByKey('non-existent')).toBeUndefined();
  });

  it('resolves AI curator model env getters with defaults, whitespace fallback, and overrides', () => {
    delete process.env.AI_CURATOR_MODEL;
    delete process.env.AI_CURATOR_FALLBACK_MODEL;

    expect(getAiCuratorModel()).toBe('google/gemini-2.5-flash');
    expect(getAiCuratorFallbackModel()).toBe('openai/gpt-5.4-mini');

    process.env.AI_CURATOR_MODEL = '   ';
    process.env.AI_CURATOR_FALLBACK_MODEL = '';
    expect(getAiCuratorModel()).toBe('google/gemini-2.5-flash');
    expect(getAiCuratorFallbackModel()).toBe('openai/gpt-5.4-mini');

    process.env.AI_CURATOR_MODEL = '  anthropic/claude-sonnet-4.5  ';
    process.env.AI_CURATOR_FALLBACK_MODEL = '  openai/gpt-5-mini ';
    expect(getAiCuratorModel()).toBe('anthropic/claude-sonnet-4.5');
    expect(getAiCuratorFallbackModel()).toBe('openai/gpt-5-mini');
  });

  it('lists presets first and fetches individual curators with UUID/missing guards', async () => {
    const custom = await createCurator({
      name: '  Cinema Marginal Brasileiro  ',
      subtitle: 'Boca do Lixo e invenção radical',
      manifesto: 'Filmes de baixo orçamento e alta voltagem estética.',
      obscurityLevel: 'underground',
      affinityTags: ['Brasil', 'Marginal'],
    });

    const list = await listCurators();
    expect(list).toHaveLength(5);
    expect(list.slice(0, 4).every((c) => c.isPreset)).toBe(true);
    expect(list[4]!.id).toBe(custom.id);
    expect(list[4]!.isPreset).toBe(false);

    const fetched = await getCuratorById(custom.id);
    expect(fetched.name).toBe('Cinema Marginal Brasileiro');

    await expect(getCuratorById('not-a-uuid')).rejects.toThrow(ValidationError);
    await expect(getCuratorById(randomUUID())).rejects.toThrow(NotFoundError);
  });

  it('creates curators with tag normalization, validation checks, and slug collision suffixes', async () => {
    expect(slugifyCuratorName('  Épico & Póético!!!  ')).toBe('epico-poetico');
    expect(slugifyCuratorName('---')).toBe('curador');

    const c1 = await createCurator({
      name: 'Meu Curador',
      subtitle: 'Subtítulo inicial',
      manifesto: 'Manifesto inicial',
      obscurityLevel: 'cult',
      affinityTags: ['  Pós-Terror  ', 'pos-terror', 'Cult'],
    });
    expect(c1.slug).toBe('meu-curador');
    expect(c1.affinityTags).toEqual(['Pós-Terror', 'Cult']);
    expect(c1.referenceWorks).toBe('');
    expect(c1.avoidNotes).toBe('');

    const c2 = await createCurator({
      name: 'Meu Curador',
      subtitle: 'Segunda variação',
      manifesto: 'Manifesto 2',
      obscurityLevel: 'balanced',
    });
    expect(c2.slug).toBe('meu-curador-2');

    const c3 = await createCurator({
      name: 'Meu Curador',
      subtitle: 'Terceira variação',
      manifesto: 'Manifesto 3',
      obscurityLevel: 'underground',
    });
    expect(c3.slug).toBe('meu-curador-3');

    store.simulateSlugRaceOnce = true;
    const c4 = await createCurator({
      name: 'Meu Curador',
      subtitle: 'Quarta variação',
      manifesto: 'Manifesto 4',
      obscurityLevel: 'cult',
    });
    expect(c4.slug).toBe('meu-curador-5');

    await expect(
      createCurator({
        name: '   ',
        subtitle: 'Sub',
        manifesto: 'Man',
        obscurityLevel: 'cult',
      }),
    ).rejects.toThrow(ValidationError);

    await expect(
      createCurator({
        name: 'Nome válido',
        subtitle: 'Sub',
        manifesto: 'Man',
        obscurityLevel: 'mainstream',
      }),
    ).rejects.toThrow(ValidationError);

    try {
      await createCurator({
        name: 'Nome válido',
        subtitle: 'Sub',
        manifesto: 'Man',
        obscurityLevel: 'cult',
        affinityTags: ['a'.repeat(33)],
      });
      expect.unreachable('Expected TagValidationError');
    } catch (error) {
      expect(isValidationError(error)).toBe(true);
    }
  });

  it('partially updates curators while preserving slug, isPreset, and presetKey on presets', async () => {
    const [preset] = await listCurators();
    expect(preset?.isPreset).toBe(true);

    const updated = await updateCurator(preset!.id, {
      name: 'Novo Extremismo Editado',
      affinityTags: ['  Radical ', 'radical', 'Europeu'],
    });

    expect(updated.id).toBe(preset!.id);
    expect(updated.slug).toBe(preset!.slug);
    expect(updated.isPreset).toBe(true);
    expect(updated.presetKey).toBe(preset!.presetKey);
    expect(updated.name).toBe('Novo Extremismo Editado');
    expect(updated.subtitle).toBe(preset!.subtitle);
    expect(updated.manifesto).toBe(preset!.manifesto);
    expect(updated.affinityTags).toEqual(['Radical', 'Europeu']);

    await expect(updateCurator(randomUUID(), { name: 'Teste' })).rejects.toThrow(NotFoundError);
    await expect(updateCurator(preset!.id, { manifesto: '' })).rejects.toThrow(ValidationError);
  });

  it('deletes custom curators and blocks deleting preset curators', async () => {
    const [preset] = await listCurators();

    await expect(deleteCurator(preset!.id)).rejects.toThrow(ValidationError);
    expect(await getCuratorById(preset!.id)).toMatchObject({ id: preset!.id, isPreset: true });

    const custom = await createCurator({
      name: 'Temporário',
      subtitle: 'Curador descartável',
      manifesto: 'Para testar exclusão.',
      obscurityLevel: 'balanced',
    });

    const result = await deleteCurator(custom.id);
    expect(result).toEqual({ deletedId: custom.id });

    await expect(getCuratorById(custom.id)).rejects.toThrow(NotFoundError);
    await expect(deleteCurator(custom.id)).rejects.toThrow(NotFoundError);
  });

  it('duplicates preset and custom curators as non-preset copies with unique slugs', async () => {
    const [preset] = await listCurators();

    const copy1 = await duplicateCurator(preset!.id);
    expect(copy1.isPreset).toBe(false);
    expect(copy1.presetKey).toBeNull();
    expect(copy1.name).toBe(`${preset!.name} (Cópia)`);
    expect(copy1.slug).toBe('novo-extremismo-europeu-copia');
    expect(copy1.manifesto).toBe(preset!.manifesto);
    expect(copy1.affinityTags).toEqual(preset!.affinityTags);

    const copy2 = await duplicateCurator(preset!.id);
    expect(copy2.slug).toBe('novo-extremismo-europeu-copia-2');

    const longNameCustom = await createCurator({
      name: 'A'.repeat(120),
      subtitle: 'Subtítulo longo',
      manifesto: 'Manifesto longo',
      obscurityLevel: 'cult',
    });
    const longCopy = await duplicateCurator(longNameCustom.id);
    expect(longCopy.name.length).toBeLessThanOrEqual(120);
    expect(longCopy.name.endsWith(' (Cópia)')).toBe(true);
  });

  it('resets edited preset curators back to canonical values and rejects non-presets', async () => {
    const [preset] = await listCurators();
    const canonical = getCuratorPresetByKey(preset!.presetKey!);
    expect(canonical).toBeDefined();

    await updateCurator(preset!.id, {
      name: 'Nome Alterado',
      subtitle: 'Subtítulo Alterado',
      manifesto: 'Manifesto Alterado',
      referenceWorks: 'Outro',
      avoidNotes: 'Nenhum',
      obscurityLevel: 'underground',
      affinityTags: ['Alterado'],
    });

    const restored = await resetPresetCurator(preset!.id);
    expect(restored.id).toBe(preset!.id);
    expect(restored.slug).toBe(canonical!.slug);
    expect(restored.isPreset).toBe(true);
    expect(restored.presetKey).toBe(canonical!.presetKey);
    expect(restored.name).toBe(canonical!.name);
    expect(restored.subtitle).toBe(canonical!.subtitle);
    expect(restored.manifesto).toBe(canonical!.manifesto);
    expect(restored.referenceWorks).toBe(canonical!.referenceWorks);
    expect(restored.avoidNotes).toBe(canonical!.avoidNotes);
    expect(restored.obscurityLevel).toBe(canonical!.obscurityLevel);
    expect(restored.affinityTags).toEqual(canonical!.affinityTags);

    const custom = await createCurator({
      name: 'Customizado',
      subtitle: 'Sem preset',
      manifesto: 'Não pode restaurar.',
      obscurityLevel: 'balanced',
    });

    await expect(resetPresetCurator(custom.id)).rejects.toThrow(ValidationError);
    await expect(resetPresetCurator(randomUUID())).rejects.toThrow(NotFoundError);
  });

  it('creates 10+ curators with identical 90-char names (80-char baseSlug) without 23505 collisions', async () => {
    const longName =
      'Curadoria dedicada ao cinema experimental latino-americano dos anos sessenta e setenta XXI';
    expect(longName.length).toBeGreaterThanOrEqual(90);

    const expectedBaseSlug = slugifyCuratorName(longName);
    expect(expectedBaseSlug.length).toBe(80);

    const created = [];
    for (let i = 0; i < 12; i += 1) {
      const curator = await createCurator({
        name: longName,
        subtitle: `Subtítulo ${i + 1}`,
        manifesto: `Manifesto ${i + 1}`,
        obscurityLevel: 'cult',
      });
      created.push(curator);
    }

    const slugs = created.map((c) => c.slug);
    expect(new Set(slugs).size).toBe(12);
    expect(slugs[0]).toBe(expectedBaseSlug);
    expect(slugs.every((slug) => slug.length <= 80)).toBe(true);
    for (let i = 2; i <= 12; i += 1) {
      expect(slugs[i - 1]!.endsWith(`-${i}`)).toBe(true);
    }
  });

  it('chains duplicateCurator 20+ times from a preset without 23505 errors', async () => {
    const [preset] = await listCurators();
    expect(preset?.slug).toBe('new-european-extremism');
    expect(preset?.name).toBe('Novo Extremismo Europeu');

    let current = preset!;
    const duplicates = [];
    for (let i = 0; i < 22; i += 1) {
      current = await duplicateCurator(current.id);
      duplicates.push(current);
    }

    expect(duplicates).toHaveLength(22);
    expect(new Set(duplicates.map((c) => c.id)).size).toBe(22);
    expect(new Set(duplicates.map((c) => c.slug)).size).toBe(22);
    expect(duplicates.every((c) => !c.isPreset && c.presetKey === null)).toBe(true);
    expect(duplicates.every((c) => c.slug.length <= 80)).toBe(true);
    expect(duplicates.every((c) => c.name.length <= 120)).toBe(true);
  });

  it('truncates long names with non-BMP emoji in duplicateCurator without leaving lone UTF-16 surrogates', async () => {
    const boundaryName = `${'a'.repeat(111)}🎬${'b'.repeat(7)}`;
    expect(boundaryName.length).toBe(120);

    const boundaryCurator = await createCurator({
      name: boundaryName,
      subtitle: 'Subtítulo com emoji na fronteira',
      manifesto: 'Manifesto para testar par substituto UTF-16.',
      obscurityLevel: 'balanced',
    });

    const dup = await duplicateCurator(boundaryCurator.id);
    expect(dup.name.length).toBeLessThanOrEqual(120);
    expect(dup.name).toBe(`${'a'.repeat(111)} (Cópia)`);
    expect(Buffer.from(dup.name, 'utf8').toString('utf8')).toBe(dup.name);
    expect(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/.test(dup.name)).toBe(false);
    expect(hasLoneSurrogate(dup.name)).toBe(false);

    const fittingName = `${'a'.repeat(110)}🎬${'b'.repeat(8)}`;
    expect(fittingName.length).toBe(120);
    const fittingCurator = await createCurator({
      name: fittingName,
      subtitle: 'Subtítulo com emoji inteiro',
      manifesto: 'Emoji completo cabe antes do limite de 112 unidades.',
      obscurityLevel: 'cult',
    });
    const fittingDup = await duplicateCurator(fittingCurator.id);
    expect(fittingDup.name).toBe(`${'a'.repeat(110)}🎬 (Cópia)`);
    expect(fittingDup.name.length).toBe(120);
    expect(hasLoneSurrogate(fittingDup.name)).toBe(false);
  });

  it('rejects non-plain objects such as Date, RegExp, Map, and Set while accepting Object.create(null)', async () => {
    const [preset] = await listCurators();

    for (const invalid of [new Date(), /curador/, new Map(), new Set(), ['array'], null]) {
      await expect(createCurator(invalid)).rejects.toThrow(ValidationError);
      await expect(updateCurator(preset!.id, invalid)).rejects.toThrow(ValidationError);
    }

    const nullProtoInput = Object.assign(Object.create(null), {
      name: 'Curador Null Proto',
      subtitle: 'Subtítulo válido',
      manifesto: 'Manifesto válido',
      obscurityLevel: 'balanced',
    });
    const created = await createCurator(nullProtoInput);
    expect(created.name).toBe('Curador Null Proto');

    const nullProtoPatch = Object.assign(Object.create(null), {
      subtitle: 'Subtítulo atualizado',
    });
    const updated = await updateCurator(created.id, nullProtoPatch);
    expect(updated.subtitle).toBe('Subtítulo atualizado');
  });
});
