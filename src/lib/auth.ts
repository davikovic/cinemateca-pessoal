import 'server-only';
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { SESSION_COOKIE_NAME, SESSION_MAX_AGE_SECONDS } from './constants';
import { getAppPin, getSessionSecret } from './env';

export interface SessionPayload {
  v: 1;
  iat: number;
  exp: number;
  nonce: string;
}

const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
const RATE_LIMIT_MAX_FAILURES = 10;
const failedAttemptsByIp = new Map<string, number[]>();

function sha256Buffer(value: string): Buffer {
  return createHash('sha256').update(value, 'utf8').digest();
}

export function verifyPin(candidatePin: string): boolean {
  if (typeof candidatePin !== 'string' || candidatePin.length === 0) {
    return false;
  }

  const expectedPin = getAppPin();
  const candidateDigest = sha256Buffer(candidatePin);
  const expectedDigest = sha256Buffer(expectedPin);

  return timingSafeEqual(candidateDigest, expectedDigest);
}

export function createSessionToken(nowMs = Date.now()): string {
  const payload: SessionPayload = {
    v: 1,
    iat: nowMs,
    exp: nowMs + SESSION_MAX_AGE_SECONDS * 1000,
    nonce: randomBytes(16).toString('base64url'),
  };

  const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signature = createHmac('sha256', getSessionSecret())
    .update(encodedPayload)
    .digest('base64url');

  return `${encodedPayload}.${signature}`;
}

export function verifySessionToken(
  token: string | undefined | null,
  nowMs = Date.now(),
): SessionPayload | null {
  if (!token || typeof token !== 'string') {
    return null;
  }

  const parts = token.split('.');
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    return null;
  }

  const [encodedPayload, providedSignature] = parts;

  try {
    const expectedSignature = createHmac('sha256', getSessionSecret())
      .update(encodedPayload)
      .digest('base64url');

    const providedBuffer = Buffer.from(providedSignature, 'utf8');
    const expectedBuffer = Buffer.from(expectedSignature, 'utf8');

    if (
      providedBuffer.length !== expectedBuffer.length ||
      !timingSafeEqual(providedBuffer, expectedBuffer)
    ) {
      return null;
    }

    const parsed = JSON.parse(
      Buffer.from(encodedPayload, 'base64url').toString('utf8'),
    ) as Partial<SessionPayload>;

    if (
      parsed.v !== 1 ||
      typeof parsed.iat !== 'number' ||
      typeof parsed.exp !== 'number' ||
      typeof parsed.nonce !== 'string' ||
      !Number.isFinite(parsed.exp) ||
      parsed.exp <= nowMs
    ) {
      return null;
    }

    return {
      v: 1,
      iat: parsed.iat,
      exp: parsed.exp,
      nonce: parsed.nonce,
    };
  } catch {
    return null;
  }
}

export function getSessionCookieOptions(maxAge = SESSION_MAX_AGE_SECONDS) {
  return {
    name: SESSION_COOKIE_NAME,
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge,
  };
}

export async function requireSession(): Promise<SessionPayload | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  return verifySessionToken(token);
}

export async function requireApiSession(): Promise<
  { session: SessionPayload; errorResponse?: never } | { session?: never; errorResponse: NextResponse }
> {
  const session = await requireSession();
  if (!session) {
    return {
      errorResponse: NextResponse.json({ error: 'Não autenticado.' }, { status: 401 }),
    };
  }
  return { session };
}

export function extractClientIp(request: Request): string {
  const forwardedFor = request.headers.get('x-forwarded-for');
  if (forwardedFor) {
    const firstIp = forwardedFor.split(',')[0]?.trim();
    if (firstIp) {
      return firstIp;
    }
  }

  const realIp = request.headers.get('x-real-ip')?.trim();
  if (realIp) {
    return realIp;
  }

  return 'unknown';
}

function pruneAttempts(ip: string, nowMs: number): number[] {
  const cutoff = nowMs - RATE_LIMIT_WINDOW_MS;
  const recent = (failedAttemptsByIp.get(ip) ?? []).filter((ts) => ts > cutoff);
  if (recent.length > 0) {
    failedAttemptsByIp.set(ip, recent);
  } else {
    failedAttemptsByIp.delete(ip);
  }
  return recent;
}

export function isRateLimited(
  ip: string,
  nowMs = Date.now(),
): { limited: boolean; retryAfterSeconds?: number } {
  const recent = pruneAttempts(ip, nowMs);
  if (recent.length < RATE_LIMIT_MAX_FAILURES) {
    return { limited: false };
  }

  const oldestTimestamp = recent[0] ?? nowMs;
  const retryAfterMs = Math.max(1000, oldestTimestamp + RATE_LIMIT_WINDOW_MS - nowMs);
  return {
    limited: true,
    retryAfterSeconds: Math.ceil(retryAfterMs / 1000),
  };
}

export function recordFailedAttempt(ip: string, nowMs = Date.now()): void {
  const recent = pruneAttempts(ip, nowMs);
  recent.push(nowMs);
  failedAttemptsByIp.set(ip, recent);
}

export function clearFailedAttempts(ip: string): void {
  failedAttemptsByIp.delete(ip);
}

export function resetRateLimiter(): void {
  failedAttemptsByIp.clear();
}
