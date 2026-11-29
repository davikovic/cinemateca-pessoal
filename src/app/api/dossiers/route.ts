import { NextResponse, type NextRequest } from 'next/server';
import { AiCuratorError } from '@/lib/ai-curator';
import { checkAiRateLimit } from '@/lib/ai-rate-limit';
import { requireApiSession } from '@/lib/auth';
import { isValidationError, NotFoundError } from '@/lib/curators';
import { generateAndSaveDossier, listDossiersByCurator } from '@/lib/dossiers';
import { tryResolveActiveProfile } from '@/lib/profiles';

export async function GET(request: NextRequest): Promise<NextResponse> {
  const auth = await requireApiSession();
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  const curatorId = request.nextUrl.searchParams.get('curatorId')?.trim() ?? '';
  if (!curatorId) {
    return NextResponse.json({ error: 'curatorId é obrigatório.' }, { status: 400 });
  }

  try {
    const activeProfile = await tryResolveActiveProfile();
    const dossiers = await listDossiersByCurator(curatorId, 10, activeProfile?.id);
    return NextResponse.json({ dossiers }, { status: 200 });
  } catch (error) {
    if (error instanceof NotFoundError) {
      return NextResponse.json({ error: error.message }, { status: 404 });
    }
    if (isValidationError(error) && error instanceof Error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    return NextResponse.json(
      { error: 'Não foi possível carregar os dossiês.' },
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

  const rate = checkAiRateLimit('ai:dossier', 10, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: 'Muitas requisições em sequência. Aguarde alguns instantes.' },
      { status: 429 },
    );
  }

  const payload = body as Record<string, unknown>;

  try {
    const activeProfile = await tryResolveActiveProfile();
    const dossier = await generateAndSaveDossier({
      curatorId: payload.curatorId,
      moodNote: payload.moodNote,
      parentDossierId: payload.parentDossierId,
      profileId: activeProfile?.id,
    });
    return NextResponse.json({ dossier }, { status: 201 });
  } catch (error) {
    if (error instanceof NotFoundError) {
      return NextResponse.json({ error: error.message }, { status: 404 });
    }
    if (isValidationError(error) && error instanceof Error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    if (error instanceof AiCuratorError) {
      return NextResponse.json({ error: error.message }, { status: 502 });
    }
    return NextResponse.json(
      { error: 'Serviço de curadoria indisponível no momento.' },
      { status: 502 },
    );
  }
}
