import { NextResponse, type NextRequest } from 'next/server';
import { requireApiSession } from '@/lib/auth';
import { isValidationError } from '@/lib/movies';
import { createProfile, listProfiles, resolveActiveProfile } from '@/lib/profiles';

export async function GET(): Promise<NextResponse> {
  const auth = await requireApiSession();
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  try {
    const [profiles, activeProfile] = await Promise.all([
      listProfiles(),
      resolveActiveProfile(),
    ]);
    return NextResponse.json(
      { profiles, activeProfileId: activeProfile.id },
      { status: 200 },
    );
  } catch {
    return NextResponse.json(
      { error: 'Não foi possível carregar os perfis.' },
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
    const profile = await createProfile({
      name: (body as { name?: unknown }).name,
    });
    return NextResponse.json({ profile }, { status: 201 });
  } catch (error) {
    if (isValidationError(error) && error instanceof Error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    return NextResponse.json(
      { error: 'Não foi possível criar o perfil.' },
      { status: 500 },
    );
  }
}
