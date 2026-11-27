import { NextResponse, type NextRequest } from 'next/server';
import { requireApiSession } from '@/lib/auth';
import { createCurator, isValidationError, listCurators } from '@/lib/curators';

export async function GET(): Promise<NextResponse> {
  const auth = await requireApiSession();
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  try {
    const curators = await listCurators();
    return NextResponse.json({ curators }, { status: 200 });
  } catch {
    return NextResponse.json(
      { error: 'Não foi possível carregar os curadores.' },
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

  try {
    const curator = await createCurator(body);
    return NextResponse.json({ curator }, { status: 201 });
  } catch (error) {
    if (isValidationError(error) && error instanceof Error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    return NextResponse.json(
      { error: 'Não foi possível criar o curador.' },
      { status: 500 },
    );
  }
}
