import { NextResponse, type NextRequest } from 'next/server';
import { requireApiSession } from '@/lib/auth';
import {
  deleteMovieList,
  ForbiddenListError,
  getMovieListDetail,
  updateMovieList,
} from '@/lib/lists';
import { isValidationError, NotFoundError } from '@/lib/movies';
import { resolveActiveProfile } from '@/lib/profiles';

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function GET(
  _request: NextRequest,
  context: RouteContext,
): Promise<NextResponse> {
  const auth = await requireApiSession();
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  try {
    const { id } = await context.params;
    const activeProfile = await resolveActiveProfile();
    const list = await getMovieListDetail(id, activeProfile.id);
    return NextResponse.json({ list }, { status: 200 });
  } catch (error) {
    if (error instanceof NotFoundError) {
      return NextResponse.json({ error: error.message }, { status: 404 });
    }
    if (isValidationError(error) && error instanceof Error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    return NextResponse.json(
      { error: 'Não foi possível carregar a lista.' },
      { status: 500 },
    );
  }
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

  if (typeof body !== 'object' || body === null) {
    return NextResponse.json({ error: 'Dados inválidos.' }, { status: 400 });
  }

  try {
    const { id } = await context.params;
    const activeProfile = await resolveActiveProfile();
    const payload = body as Record<string, unknown>;
    const list = await updateMovieList(id, activeProfile.id, {
      title: payload.title,
      description: payload.description,
      isShared: payload.isShared,
    });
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
      { error: 'Não foi possível atualizar a lista.' },
      { status: 500 },
    );
  }
}

export async function DELETE(
  _request: NextRequest,
  context: RouteContext,
): Promise<NextResponse> {
  const auth = await requireApiSession();
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  try {
    const { id } = await context.params;
    const activeProfile = await resolveActiveProfile();
    const result = await deleteMovieList(id, activeProfile.id);
    return NextResponse.json(result, { status: 200 });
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
      { error: 'Não foi possível excluir a lista.' },
      { status: 500 },
    );
  }
}
