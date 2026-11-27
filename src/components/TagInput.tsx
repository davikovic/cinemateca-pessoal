'use client';

import { useState, type KeyboardEvent } from 'react';
import type { TagCountDTO } from '@/lib/types';

interface TagInputProps {
  tags: string[];
  onChange: (nextTags: string[]) => void;
  suggestions?: TagCountDTO[];
  disabled?: boolean;
  label?: string;
  inputId?: string;
}

export function parseTagTokens(raw: string): string[] {
  return raw
    .split(',')
    .map((part) => part.trim().replace(/\s+/g, ' '))
    .filter(Boolean);
}

export function mergeTagNames(existing: string[], incoming: string[]): string[] {
  const seen = new Set(existing.map((tag) => tag.toLocaleLowerCase('pt-BR')));
  const next = [...existing];
  for (const item of incoming) {
    const clean = item.trim().replace(/\s+/g, ' ');
    if (!clean) continue;
    const key = clean.toLocaleLowerCase('pt-BR');
    if (seen.has(key)) continue;
    seen.add(key);
    next.push(clean);
  }
  return next;
}

export function TagInput({
  tags,
  onChange,
  suggestions = [],
  disabled = false,
  label = 'Tags de clima',
  inputId = 'movie-tags-input',
}: TagInputProps) {
  const [draft, setDraft] = useState('');

  function commitDraft() {
    const parsed = parseTagTokens(draft);
    if (parsed.length === 0) return;
    onChange(mergeTagNames(tags, parsed));
    setDraft('');
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Enter' || event.key === ',') {
      event.preventDefault();
      commitDraft();
    } else if (event.key === 'Backspace' && draft === '' && tags.length > 0) {
      onChange(tags.slice(0, -1));
    }
  }

  function removeTag(tagToRemove: string) {
    const key = tagToRemove.toLocaleLowerCase('pt-BR');
    onChange(tags.filter((tag) => tag.toLocaleLowerCase('pt-BR') !== key));
  }

  const activeSet = new Set(tags.map((tag) => tag.toLocaleLowerCase('pt-BR')));
  const availableSuggestions = suggestions
    .filter((suggestion) => !activeSet.has(suggestion.name.toLocaleLowerCase('pt-BR')))
    .slice(0, 8);

  return (
    <div className="space-y-2.5">
      <label
        htmlFor={inputId}
        className="block text-[11px] uppercase tracking-[0.14em] text-[#A8A298]"
      >
        {label}
      </label>

      <div className="flex gap-2">
        <input
          id={inputId}
          type="text"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={handleKeyDown}
          onBlur={commitDraft}
          disabled={disabled}
          placeholder="Ex: Cannes, Sensorial, Niilista"
          className="min-w-0 flex-1 rounded-[2px] border border-[#2E2E34] bg-[#141416] px-3 py-2 text-sm text-[#F2EDE4] placeholder:text-[#A8A298]/50 focus:border-[#7E2A38] focus:outline-none disabled:opacity-60"
        />
        <button
          type="button"
          onClick={commitDraft}
          disabled={disabled || !draft.trim()}
          className="rounded-[2px] border border-[#2E2E34] bg-[#252529] px-3.5 py-2 text-xs uppercase tracking-[0.12em] text-[#F2EDE4] hover:border-[#A8A298] disabled:opacity-40 cursor-pointer"
        >
          Adicionar
        </button>
      </div>

      {tags.length > 0 ? (
        <div className="flex flex-wrap gap-1.5 pt-0.5">
          {tags.map((tag) => (
            <span
              key={tag}
              className="inline-flex items-center gap-1.5 rounded-[2px] border border-[#7E2A38] bg-[#252529] px-2.5 py-1 text-xs text-[#F2EDE4]"
            >
              <span>{tag}</span>
              <button
                type="button"
                onClick={() => removeTag(tag)}
                disabled={disabled}
                aria-label={`Remover tag ${tag}`}
                className="text-[#A8A298] hover:text-[#F2EDE4] focus:outline-none cursor-pointer"
              >
                ×
              </button>
            </span>
          ))}
        </div>
      ) : null}

      {availableSuggestions.length > 0 ? (
        <div className="pt-1">
          <p className="text-[11px] text-[#A8A298]">Tags do acervo:</p>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {availableSuggestions.map((suggestion) => (
              <button
                key={suggestion.id}
                type="button"
                disabled={disabled}
                onClick={() => onChange(mergeTagNames(tags, [suggestion.name]))}
                className="rounded-[2px] border border-[#2E2E34] bg-[#141416] px-2 py-0.5 text-[11px] text-[#A8A298] hover:border-[#A8A298] hover:text-[#F2EDE4] transition-colors cursor-pointer"
              >
                + {suggestion.name}
              </button>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}
