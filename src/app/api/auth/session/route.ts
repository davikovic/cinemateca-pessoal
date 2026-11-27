import { NextResponse } from 'next/server';
import { requireSession } from '@/lib/auth';

export async function GET(): Promise<NextResponse> {
  const session = await requireSession();
  return NextResponse.json({ authenticated: Boolean(session) }, { status: 200 });
}
