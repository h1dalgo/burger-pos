import { NextRequest, NextResponse } from 'next/server';
import { syncOfficialRate } from '@/lib/bcv';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Lo llama solo server.js (cada 30 min) con una clave que genera al arrancar:
 * desde fuera no sirve.
 */
export async function POST(request: NextRequest) {
  const token = global.internalToken;
  if (!token || request.headers.get('x-internal-token') !== token) return NextResponse.json({ error: 'No' }, { status: 404 });
  const r = await syncOfficialRate().catch((e: Error) => ({ ok: false, changed: false, error: e.message }));
  return NextResponse.json(r);
}
