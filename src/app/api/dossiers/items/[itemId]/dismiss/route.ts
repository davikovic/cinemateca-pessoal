import { NextResponse, type NextRequest } from 'next/server';
import { requireApiSession } from '@/lib/auth';
import { isValidationError, NotFoundError } from '@/lib/curators';
import { dismissDossierItem } from '@/lib/dossiers';
import { tryResolveActiveProfile } from '@/lib/profiles';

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
    const item = await dismissDossierItem(itemId, activeProfile?.id);
    return NextResponse.json({ item }, { status: 200 });
  } catch (error) {
    if (error instanceof NotFoundError) {
      return NextResponse.json({ error: error.message }, { status: 404 });
    }
    if (isValidationError(error) && error instanceof Error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    return NextResponse.json(
      { error: 'Não foi possível dispensar o filme.' },
      { status: 500 },
    );
  }
}
