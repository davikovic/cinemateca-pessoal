export const MAX_TAG_LENGTH = 32;
export const MAX_TAG_SLUG_LENGTH = 48;
export const MAX_TAGS_PER_MOVIE = 12;

export class TagValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'TagValidationError';
  }
}

export interface NormalizedTag {
  name: string;
  slug: string;
}

export function normalizeTagName(raw: string): string {
  if (typeof raw !== 'string') {
    throw new TagValidationError('Nome da tag inválido.');
  }

  const collapsed = raw.trim().replace(/\s+/g, ' ');
  if (collapsed.length === 0) {
    throw new TagValidationError('A tag não pode ser vazia.');
  }
  if (collapsed.length > MAX_TAG_LENGTH) {
    throw new TagValidationError(`A tag deve ter no máximo ${MAX_TAG_LENGTH} caracteres.`);
  }

  return collapsed;
}

export function slugifyTag(name: string): string {
  if (typeof name !== 'string') {
    throw new TagValidationError('Tag inválida.');
  }

  const slug = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, MAX_TAG_SLUG_LENGTH)
    .replace(/-+$/g, '');

  if (slug.length === 0) {
    throw new TagValidationError('A tag deve conter ao menos uma letra ou número.');
  }

  return slug;
}

export function normalizeTagList(rawTags: unknown): NormalizedTag[] {
  if (rawTags === undefined || rawTags === null) {
    return [];
  }

  if (!Array.isArray(rawTags)) {
    throw new TagValidationError('Lista de tags inválida.');
  }

  const bySlug = new Map<string, NormalizedTag>();

  for (const item of rawTags) {
    if (typeof item !== 'string') {
      throw new TagValidationError('Cada tag deve ser um texto válido.');
    }

    const name = normalizeTagName(item);
    const slug = slugifyTag(name);

    if (!bySlug.has(slug)) {
      bySlug.set(slug, { name, slug });
    }
  }

  if (bySlug.size > MAX_TAGS_PER_MOVIE) {
    throw new TagValidationError(`Máximo de ${MAX_TAGS_PER_MOVIE} tags por filme.`);
  }

  return Array.from(bySlug.values());
}
