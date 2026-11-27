'use client';

import { memo } from 'react';
import { RATING_LABELS, STATUS_LABELS } from '@/lib/constants';
import type { MovieDTO } from '@/lib/types';
import { PosterArtwork } from '@/components/PosterArtwork';

interface MovieCardProps {
  movie: MovieDTO;
  onSelect: (movie: MovieDTO) => void;
  priority?: boolean;
}

export const MovieCard = memo(function MovieCard({
  movie,
  onSelect,
  priority = false,
}: MovieCardProps) {
  const metaParts: string[] = [];
  if (movie.director) metaParts.push(movie.director);
  if (movie.releaseYear) metaParts.push(String(movie.releaseYear));
  const subtitle = metaParts.join(' · ') || 'Sem ficha técnica';

  const statusText = STATUS_LABELS[movie.status];
  const ratingText = movie.rating ? RATING_LABELS[movie.rating] : null;
  const visibleTags = movie.tags.slice(0, 3);
  const extraTagCount = movie.tags.length - visibleTags.length;

  return (
    <article className="min-w-0">
      <button
        type="button"
        onClick={() => onSelect(movie)}
        className="group block w-full text-left focus:outline-none focus-visible:ring-1 focus-visible:ring-[#7E2A38] cursor-pointer"
      >
        <PosterArtwork
          title={movie.title}
          director={movie.director}
          releaseYear={movie.releaseYear}
          posterUrl={movie.posterUrl}
          priority={priority}
          className="transition-colors duration-150 group-hover:border-[#A8A298]"
        />

        <div className="mt-3 min-w-0">
          <h2 className="font-serif text-lg sm:text-xl font-medium leading-snug text-[#F2EDE4] break-words line-clamp-2 group-hover:underline group-hover:decoration-[#7E2A38] group-hover:underline-offset-4">
            {movie.title}
          </h2>

          <p className="mt-1 text-xs text-[#A8A298] truncate">{subtitle}</p>

          <p className="mt-2 text-[11px] uppercase tracking-[0.12em] text-[#A8A298]">
            <span>{statusText}</span>
            {ratingText ? (
              <>
                <span className="mx-1.5 text-[#2E2E34]">·</span>
                <span className="text-[#F2EDE4]">{ratingText}</span>
              </>
            ) : null}
          </p>

          {visibleTags.length > 0 ? (
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {visibleTags.map((tag) => (
                <span
                  key={tag.id}
                  className="rounded-[2px] border border-[#2E2E34] bg-[#1E1E21] px-2 py-0.5 text-[11px] text-[#A8A298]"
                >
                  {tag.name}
                </span>
              ))}
              {extraTagCount > 0 ? (
                <span className="rounded-[2px] border border-[#2E2E34] bg-[#1E1E21] px-2 py-0.5 text-[11px] text-[#A8A298]">
                  +{extraTagCount}
                </span>
              ) : null}
            </div>
          ) : null}
        </div>
      </button>
    </article>
  );
});
