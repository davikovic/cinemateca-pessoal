import { NextResponse, type NextRequest } from 'next/server';
import { requireApiSession } from '@/lib/auth';
import {
  ConflictError,
  createManualMovie,
  createMovieFromTmdb,
  isValidationError,
  listMovies,
} from '@/lib/movies';
import { tryResolveActiveProfile } from '@/lib/profiles';
import { TmdbNotFoundError, TmdbUpstreamError } from '@/lib/tmdb';

export async function GET(request: NextRequest): Promise<NextResponse> {
  const auth = await requireApiSession();
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  try {
    const activeProfile = await tryResolveActiveProfile();
    const status = request.nextUrl.searchParams.get('status');
    const tag = request.nextUrl.searchParams.get('tag');
    const q = request.nextUrl.searchParams.get('q');

    const data = await listMovies({ status, tag, q, profileId: activeProfile?.id });
    return NextResponse.json(data, { status: 200 });
  } catch (error) {
    if (isValidationError(error) && error instanceof Error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    return NextResponse.json(
      { error: 'Não foi possível carregar o acervo.' },
      { status: 500 },
    );
  }
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const auth = await requireApiSession();
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Corpo da requisição inválido.' }, { status: 400 });
  }

  if (typeof body !== 'object' || body === null) {
    return NextResponse.json({ error: 'Dados inválidos.' }, { status: 400 });
  }

  const payload = body as Record<string, unknown>;

  try {
    const activeProfile = await tryResolveActiveProfile();

    if (payload.mode === 'tmdb') {
      const movie = await createMovieFromTmdb({
        tmdbId: payload.tmdbId,
        status: payload.status,
        rating: payload.rating,
        tags: payload.tags,
        profileId: activeProfile?.id,
      });
      return NextResponse.json({ movie }, { status: 201 });
    }

    if (payload.mode === 'manual') {
      const movie = await createManualMovie({
        title: payload.title,
        director: payload.director,
        releaseYear: payload.releaseYear,
        overview: payload.overview,
        posterUrl: payload.posterUrl,
        status: payload.status,
        rating: payload.rating,
        tags: payload.tags,
        profileId: activeProfile?.id,
      });
      return NextResponse.json({ movie }, { status: 201 });
    }

    return NextResponse.json({ error: 'Modo de cadastro inválido.' }, { status: 400 });
  } catch (error) {
    if (error instanceof ConflictError) {
      return NextResponse.json(
        { error: error.message, existingMovieId: error.existingMovieId },
        { status: 409 },
      );
    }
    if (error instanceof TmdbNotFoundError) {
      return NextResponse.json({ error: error.message }, { status: 404 });
    }
    if (error instanceof TmdbUpstreamError) {
      return NextResponse.json({ error: error.message }, { status: 502 });
    }
    if (isValidationError(error) && error instanceof Error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    return NextResponse.json(
      { error: 'Não foi possível salvar o filme no acervo.' },
      { status: 500 },
    );
  }
}
