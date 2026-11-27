'use client';

import { useState } from 'react';

interface PosterArtworkProps {
  title: string;
  director?: string | null;
  releaseYear?: number | null;
  posterUrl: string | null;
  priority?: boolean;
  className?: string;
}

export function PosterArtwork({
  title,
  director,
  releaseYear,
  posterUrl,
  priority = false,
  className = '',
}: PosterArtworkProps) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const showImage = Boolean(posterUrl) && failedUrl !== posterUrl;

  return (
    <div
      className={`relative aspect-[2/3] w-full overflow-hidden rounded-[2px] border border-[#2E2E34] bg-[#1E1E21] ${className}`}
    >
      {showImage ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={posterUrl!}
          alt={`Pôster de ${title}`}
          loading={priority ? 'eager' : 'lazy'}
          decoding="async"
          onError={() => setFailedUrl(posterUrl)}
          className="block h-full w-full object-cover"
        />
      ) : (
        <div className="flex h-full w-full flex-col justify-between p-3.5 sm:p-4">
          <div className="flex h-full w-full flex-col justify-between border border-[rgba(242,237,228,0.12)] p-3.5 sm:p-4">
            <div className="flex items-center justify-between gap-2 text-[10px] uppercase tracking-[0.18em] text-[#A8A298]">
              <span>Acervo</span>
              {releaseYear ? <span>{releaseYear}</span> : null}
            </div>

            <div className="my-auto py-3">
              <p className="font-serif text-lg sm:text-xl font-medium leading-tight text-[#F2EDE4] break-words line-clamp-4">
                {title}
              </p>
            </div>

            <div className="border-t border-[rgba(242,237,228,0.12)] pt-2">
              <p className="text-[11px] leading-snug text-[#A8A298] truncate">
                {director || 'Direção não informada'}
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
