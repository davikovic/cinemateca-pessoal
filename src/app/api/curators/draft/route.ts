import { NextResponse, type NextRequest } from 'next/server';
import { AiCuratorError, draftCuratorProfileFromPrompt } from '@/lib/ai-curator';
import { checkAiRateLimit } from '@/lib/ai-rate-limit';
import { requireApiSession } from '@/lib/auth';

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

  const prompt =
    typeof body === 'object' &&
    body !== null &&
    'prompt' in body &&
    typeof (body as { prompt: unknown }).prompt === 'string'
      ? (body as { prompt: string }).prompt.trim()
      : '';

  if (!prompt) {
    return NextResponse.json(
      { error: 'Informe uma frase descrevendo o perfil desejado.' },
      { status: 400 },
    );
  }

  if (prompt.length > 500) {
    return NextResponse.json(
      { error: 'A descrição inicial deve ter no máximo 500 caracteres.' },
      { status: 400 },
    );
  }

  const rate = checkAiRateLimit('ai:draft', 10, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: 'Limite de rascunhos atingido. Aguarde alguns instantes.' },
      { status: 429 },
    );
  }

  try {
    const draft = await draftCuratorProfileFromPrompt(prompt);
    return NextResponse.json({ draft }, { status: 200 });
  } catch (error) {
    if (error instanceof AiCuratorError) {
      return NextResponse.json({ error: error.message }, { status: 502 });
    }
    return NextResponse.json(
      { error: 'Serviço de rascunho indisponível no momento.' },
      { status: 502 },
    );
  }
}
