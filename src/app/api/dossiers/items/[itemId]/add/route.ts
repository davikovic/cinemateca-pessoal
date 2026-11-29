import { NextResponse, type NextRequest } from 'next/server';
import { requireApiSession } from '@/lib/auth';
import { isValidationError, NotFoundError } from '@/lib/curators';
import { addDossierItemToCatalog } from '@/lib/dossiers';
import { tryResolveActiveProfile } from '@/lib/profiles';
import { TmdbNotFoundError, TmdbUpstreamError } from '@/lib/tmdb';

interface RouteContext {
  params: Promise<{ itemId: string }>;
}

export async function POST(
  _request: NextRequest,
  context: RouteContext,
): Promise<NextResponse> {
  const auth = await requireApiSession();
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  try {
    const { itemId } = await context.params;
    const activeProfile = await tryResolveActiveProfile();
    const result = await addDossierItemToCatalog(itemId, activeProfile?.id);
    return NextResponse.json(result, { status: 200 });
  } catch (error) {
    if (error instanceof NotFoundError || error instanceof TmdbNotFoundError) {
      return NextResponse.json({ error: error.message }, { status: 404 });
    }
    if (error instanceof TmdbUpstreamError) {
      return NextResponse.json({ error: error.message }, { status: 502 });
    }
    if (isValidationError(error) && error instanceof Error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    return NextResponse.json(
      { error: 'Não foi possível adicionar o filme ao acervo.' },
      { status: 500 },
    );
  }
}
