import { NextResponse, type NextRequest } from 'next/server';
import { requireApiSession } from '@/lib/auth';
import { drawMovie, isValidationError } from '@/lib/movies';
import { tryResolveActiveProfile } from '@/lib/profiles';

export async function GET(request: NextRequest): Promise<NextResponse> {
  const auth = await requireApiSession();
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  try {
    const activeProfile = await tryResolveActiveProfile();
    const tag = request.nextUrl.searchParams.get('tag');
    const excludeId = request.nextUrl.searchParams.get('excludeId');
    const result = await drawMovie({ tag, excludeId, profileId: activeProfile?.id });
    return NextResponse.json(result, { status: 200 });
  } catch (error) {
    if (isValidationError(error) && error instanceof Error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    return NextResponse.json(
      { error: 'Não foi possível sortear um filme no momento.' },
      { status: 500 },
    );
  }
}
