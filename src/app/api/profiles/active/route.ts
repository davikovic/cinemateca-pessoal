import { NextResponse, type NextRequest } from 'next/server';
import { requireApiSession } from '@/lib/auth';
import { isValidationError, NotFoundError } from '@/lib/movies';
import { getProfileById, getProfileCookieOptions } from '@/lib/profiles';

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

  const profileId =
    typeof body === 'object' && body !== null && 'profileId' in body
      ? (body as { profileId: unknown }).profileId
      : null;

  if (typeof profileId !== 'string' || !profileId.trim()) {
    return NextResponse.json({ error: 'profileId é obrigatório.' }, { status: 400 });
  }

  try {
    const activeProfile = await getProfileById(profileId);
    const response = NextResponse.json({ activeProfile }, { status: 200 });
    response.cookies.set({
      ...getProfileCookieOptions(),
      value: activeProfile.id,
    });
    return response;
  } catch (error) {
    if (error instanceof NotFoundError) {
      return NextResponse.json({ error: error.message }, { status: 404 });
    }
    if (isValidationError(error) && error instanceof Error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    return NextResponse.json(
      { error: 'Não foi possível alternar o perfil.' },
      { status: 500 },
    );
  }
}
