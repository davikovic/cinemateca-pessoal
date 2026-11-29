import { NextResponse, type NextRequest } from 'next/server';
import { requireApiSession } from '@/lib/auth';
import { ForbiddenListError, reorderMovieList } from '@/lib/lists';
import { isValidationError, NotFoundError } from '@/lib/movies';
import { resolveActiveProfile } from '@/lib/profiles';

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function PATCH(
  request: NextRequest,
  context: RouteContext,
): Promise<NextResponse> {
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

  const movieIds =
    typeof body === 'object' && body !== null && 'movieIds' in body
      ? (body as { movieIds: unknown }).movieIds
      : null;

  try {
    const { id } = await context.params;
    const activeProfile = await resolveActiveProfile();
    const list = await reorderMovieList(id, activeProfile.id, movieIds);
    return NextResponse.json({ list }, { status: 200 });
  } catch (error) {
    if (error instanceof ForbiddenListError) {
      return NextResponse.json({ error: error.message }, { status: 403 });
    }
    if (error instanceof NotFoundError) {
      return NextResponse.json({ error: error.message }, { status: 404 });
    }
    if (isValidationError(error) && error instanceof Error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    return NextResponse.json(
      { error: 'Não foi possível reordenar a lista.' },
      { status: 500 },
    );
  }
}
