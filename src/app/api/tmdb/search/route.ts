import { NextResponse, type NextRequest } from 'next/server';
import { requireApiSession } from '@/lib/auth';
import { searchTmdbMovies, TmdbUpstreamError } from '@/lib/tmdb';

export async function GET(request: NextRequest): Promise<NextResponse> {
  const auth = await requireApiSession();
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  const query = request.nextUrl.searchParams.get('q')?.trim() ?? '';
  if (!query) {
    return NextResponse.json({ error: 'Informe um termo de busca.' }, { status: 400 });
  }

  try {
    const results = await searchTmdbMovies(query);
    return NextResponse.json({ results }, { status: 200 });
  } catch (error) {
    if (error instanceof TmdbUpstreamError) {
      return NextResponse.json({ error: error.message }, { status: 502 });
    }
    return NextResponse.json(
      { error: 'Não foi possível consultar o TMDB no momento.' },
      { status: 502 },
    );
  }
}
