import { NextResponse } from 'next/server';
import {
  clearFailedAttempts,
  createSessionToken,
  extractClientIp,
  getSessionCookieOptions,
  isRateLimited,
  recordFailedAttempt,
  verifyPin,
} from '@/lib/auth';

const INVALID_PIN_DELAY_MS = 300;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function POST(request: Request): Promise<NextResponse> {
  const clientIp = extractClientIp(request);

  const rateLimit = isRateLimited(clientIp);
  if (rateLimit.limited) {
    return NextResponse.json(
      { error: 'Muitas tentativas inválidas. Aguarde alguns minutos.' },
      {
        status: 429,
        headers: {
          'Retry-After': String(rateLimit.retryAfterSeconds ?? 900),
        },
      },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Corpo da requisição inválido.' }, { status: 400 });
  }

  const pin =
    typeof body === 'object' && body !== null && 'pin' in body && typeof body.pin === 'string'
      ? body.pin
      : '';

  if (!pin.trim()) {
    return NextResponse.json({ error: 'Informe o PIN.' }, { status: 400 });
  }

  try {
    const valid = verifyPin(pin);
    if (!valid) {
      recordFailedAttempt(clientIp);
      await sleep(INVALID_PIN_DELAY_MS);
      return NextResponse.json({ error: 'PIN inválido.' }, { status: 401 });
    }

    clearFailedAttempts(clientIp);
    const token = createSessionToken();
    const response = NextResponse.json({ ok: true }, { status: 200 });
    response.cookies.set({
      ...getSessionCookieOptions(),
      value: token,
    });
    return response;
  } catch {
    return NextResponse.json(
      { error: 'Não foi possível validar o PIN no momento.' },
      { status: 500 },
    );
  }
}
