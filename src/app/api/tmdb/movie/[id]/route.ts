import { NextResponse, type NextRequest } from 'next/server';
import { requireApiSession } from '@/lib/auth';
import { getTmdbMovieDetails, TmdbNotFoundError, TmdbUpstreamError } from '@/lib/tmdb';

const MAX_PG_INT = 2_147_483_647;

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  const auth = await requireApiSession();
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  const { id } = await context.params;
  if (!/^\d+$/.test(id)) {
    return NextResponse.json({ error: 'tmdbId inválido.' }, { status: 400 });
  }

  const tmdbId = Number(id);
  if (!Number.isInteger(tmdbId) || tmdbId <= 0 || tmdbId > MAX_PG_INT) {
    return NextResponse.json({ error: 'tmdbId inválido.' }, { status: 400 });
  }

  try {
    const movie = await getTmdbMovieDetails(tmdbId);
    return NextResponse.json({ movie }, { status: 200 });
  } catch (error) {
    if (error instanceof TmdbNotFoundError) {
      return NextResponse.json({ error: error.message }, { status: 404 });
    }
    if (error instanceof TmdbUpstreamError) {
      return NextResponse.json({ error: error.message }, { status: 502 });
    }
    return NextResponse.json(
      { error: 'Não foi possível consultar o TMDB no momento.' },
      { status: 502 },
    );
  }
}
