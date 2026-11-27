import { createHmac, timingSafeEqual } from 'node:crypto';
import { NextResponse, type NextRequest } from 'next/server';
import { SESSION_COOKIE_NAME } from '@/lib/constants';

const STATIC_ALLOWLIST = new Set([
  '/manifest.webmanifest',
  '/sw.js',
  '/apple-touch-icon.png',
  '/favicon.ico',
]);

const AUTH_API_ALLOWLIST = new Set([
  '/api/auth/pin',
  '/api/auth/logout',
  '/api/auth/session',
]);

function getProxySessionSecret(): string | null {
  const explicitSecret = process.env.SESSION_SECRET?.trim();
  if (explicitSecret) {
    return explicitSecret;
  }

  const appPin = process.env.APP_PIN?.trim();
  if (!appPin) {
    return null;
  }

  return createHmac('sha256', 'cinemateca:session-key:v1')
    .update(appPin)
    .digest('hex');
}

function verifyProxySessionToken(token: string | undefined): boolean {
  if (!token) {
    return false;
  }

  const secret = getProxySessionSecret();
  if (!secret) {
    return false;
  }

  const parts = token.split('.');
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    return false;
  }

  const [encodedPayload, providedSignature] = parts;

  try {
    const expectedSignature = createHmac('sha256', secret)
      .update(encodedPayload)
      .digest('base64url');

    const providedBuffer = Buffer.from(providedSignature, 'utf8');
    const expectedBuffer = Buffer.from(expectedSignature, 'utf8');

    if (
      providedBuffer.length !== expectedBuffer.length ||
      !timingSafeEqual(providedBuffer, expectedBuffer)
    ) {
      return false;
    }

    const parsed = JSON.parse(
      Buffer.from(encodedPayload, 'base64url').toString('utf8'),
    ) as { v?: unknown; exp?: unknown };

    return (
      parsed.v === 1 &&
      typeof parsed.exp === 'number' &&
      Number.isFinite(parsed.exp) &&
      parsed.exp > Date.now()
    );
  } catch {
    return false;
  }
}

function isStaticAllowlisted(pathname: string): boolean {
  if (STATIC_ALLOWLIST.has(pathname)) {
    return true;
  }
  return (
    pathname.startsWith('/_next/') ||
    pathname === '/_next' ||
    pathname.startsWith('/icons/') ||
    pathname === '/icons'
  );
}

export function proxy(request: NextRequest): NextResponse {
  const { pathname } = request.nextUrl;

  if (isStaticAllowlisted(pathname) || AUTH_API_ALLOWLIST.has(pathname)) {
    return NextResponse.next();
  }

  const token = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  const isAuthenticated = verifyProxySessionToken(token);

  if (pathname === '/pin' || pathname.startsWith('/pin/')) {
    if (isAuthenticated) {
      return NextResponse.redirect(new URL('/', request.url));
    }
    return NextResponse.next();
  }

  if (!isAuthenticated) {
    if (pathname.startsWith('/api/')) {
      return NextResponse.json({ error: 'Não autenticado.' }, { status: 401 });
    }
    return NextResponse.redirect(new URL('/pin', request.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
};
