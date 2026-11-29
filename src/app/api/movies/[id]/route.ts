import { NextResponse, type NextRequest } from 'next/server';
import { requireApiSession } from '@/lib/auth';
import {
  deleteMovie,
  isValidationError,
  NotFoundError,
  updateMovie,
} from '@/lib/movies';
import { tryResolveActiveProfile } from '@/lib/profiles';

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  const auth = await requireApiSession();
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  const { id } = await context.params;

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
    const movie = await updateMovie(id, {
      status: payload.status,
      rating: payload.rating,
      tags: payload.tags,
      title: payload.title,
      director: payload.director,
      releaseYear: payload.releaseYear,
      overview: payload.overview,
      posterUrl: payload.posterUrl,
      profileId: activeProfile?.id,
    });
    return NextResponse.json({ movie }, { status: 200 });
  } catch (error) {
    if (error instanceof NotFoundError) {
      return NextResponse.json({ error: error.message }, { status: 404 });
    }
    if (isValidationError(error) && error instanceof Error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    return NextResponse.json(
      { error: 'Não foi possível atualizar o filme.' },
      { status: 500 },
    );
  }
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  const auth = await requireApiSession();
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  const { id } = await context.params;

  try {
    await deleteMovie(id);
    return NextResponse.json({ ok: true }, { status: 200 });
  } catch (error) {
    if (error instanceof NotFoundError) {
      return NextResponse.json({ error: error.message }, { status: 404 });
    }
    if (isValidationError(error) && error instanceof Error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    return NextResponse.json(
      { error: 'Não foi possível remover o filme.' },
      { status: 500 },
    );
  }
}
