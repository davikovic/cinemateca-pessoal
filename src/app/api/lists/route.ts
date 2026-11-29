import { NextResponse, type NextRequest } from 'next/server';
import { requireApiSession } from '@/lib/auth';
import { createMovieList, listMovieLists } from '@/lib/lists';
import { isValidationError } from '@/lib/movies';
import { resolveActiveProfile } from '@/lib/profiles';

export async function GET(request: NextRequest): Promise<NextResponse> {
  const auth = await requireApiSession();
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  try {
    const activeProfile = await resolveActiveProfile();
    const movieId = request.nextUrl.searchParams.get('movieId');
    const onlyOwned = request.nextUrl.searchParams.get('onlyOwned') === 'true' || Boolean(movieId);

    const lists = await listMovieLists(activeProfile.id, {
      movieId,
      onlyOwned,
    });
    return NextResponse.json({ lists }, { status: 200 });
  } catch (error) {
    if (isValidationError(error) && error instanceof Error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    return NextResponse.json(
      { error: 'Não foi possível carregar as listas.' },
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

  try {
    const activeProfile = await resolveActiveProfile();
    const payload = body as Record<string, unknown>;
    const list = await createMovieList(activeProfile.id, {
      title: payload.title,
      description: payload.description,
      isShared: payload.isShared,
    });
    return NextResponse.json({ list }, { status: 201 });
  } catch (error) {
    if (isValidationError(error) && error instanceof Error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    return NextResponse.json(
      { error: 'Não foi possível criar a lista.' },
      { status: 500 },
    );
  }
}
