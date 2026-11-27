'use client';

import type { MovieDTO } from '@/lib/types';
import { MovieCard } from '@/components/MovieCard';

interface PosterGridProps {
  movies: MovieDTO[];
  loading: boolean;
  hasActiveFilters: boolean;
  onSelectMovie: (movie: MovieDTO) => void;
  onOpenAdd: () => void;
  onClearFilters: () => void;
}

export function PosterGrid({
  movies,
  loading,
  hasActiveFilters,
  onSelectMovie,
  onOpenAdd,
  onClearFilters,
}: PosterGridProps) {
  if (loading && movies.length === 0) {
    return (
      <div
        aria-busy="true"
        aria-label="Carregando acervo"
        className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-x-4 gap-y-8 md:gap-x-8 md:gap-y-12"
      >
        {Array.from({ length: 8 }).map((_, index) => (
          <div key={index} className="min-w-0">
            <div className="aspect-[2/3] w-full rounded-[2px] border border-[#2E2E34] bg-[#1E1E21]" />
            <div className="mt-3 h-5 w-3/4 rounded-[2px] bg-[#1E1E21]" />
            <div className="mt-1.5 h-3.5 w-1/2 rounded-[2px] bg-[#1E1E21]" />
          </div>
        ))}
      </div>
    );
  }

  if (movies.length === 0) {
    if (hasActiveFilters) {
      return (
        <section className="border border-[#2E2E34] bg-[#1E1E21] px-6 py-14 text-center rounded-[2px]">
          <p className="text-[11px] uppercase tracking-[0.18em] text-[#A8A298]">
            Sem correspondências
          </p>
          <h2 className="mt-2 font-serif text-2xl font-medium text-[#F2EDE4]">
            Nenhum filme encontrado com os filtros atuais
          </h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-[#A8A298]">
            Ajuste o status, a tag de clima ou a busca para visualizar outros títulos do seu acervo.
          </p>
          <button
            type="button"
            onClick={onClearFilters}
            className="mt-6 rounded-[2px] border border-[#2E2E34] bg-[#252529] px-5 py-2.5 text-xs uppercase tracking-[0.14em] text-[#F2EDE4] hover:border-[#A8A298] transition-colors cursor-pointer"
          >
            Limpar filtros
          </button>
        </section>
      );
    }

    return (
      <section className="border border-[#2E2E34] bg-[#1E1E21] px-6 py-16 text-center rounded-[2px]">
        <p className="text-[11px] uppercase tracking-[0.18em] text-[#A8A298]">
          Arquivo vazio
        </p>
        <h2 className="mt-2 font-serif text-3xl font-medium text-[#F2EDE4]">
          Sua cinemateca ainda não possui filmes
        </h2>
        <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-[#A8A298]">
          Busque títulos no catálogo do TMDB ou registre manualmente obras que deseja ver ou já assistiu.
        </p>
        <button
          type="button"
          onClick={onOpenAdd}
          className="mt-7 rounded-[2px] border border-[#7E2A38] bg-[#7E2A38] px-6 py-3 text-xs font-medium uppercase tracking-[0.16em] text-[#F2EDE4] hover:border-[#943444] hover:bg-[#943444] transition-colors cursor-pointer"
        >
          Adicionar primeiro filme
        </button>
      </section>
    );
  }

  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-x-4 gap-y-8 md:gap-x-8 md:gap-y-12">
      {movies.map((movie, index) => (
        <MovieCard
          key={movie.id}
          movie={movie}
          onSelect={onSelectMovie}
          priority={index < 4}
        />
      ))}
    </div>
  );
}
