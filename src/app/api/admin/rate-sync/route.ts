import { NextResponse } from 'next/server';
import { syncOfficialRate } from '@/lib/bcv';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Botón "Actualizar ahora" del admin: trae la tasa del BCV en el momento. */
export async function POST() {
  try {
    const r = await syncOfficialRate();
    if (!r.ok) return NextResponse.json({ ...r, error: 'No pudimos leer la tasa del BCV. Intenta de nuevo en un rato.' }, { status: 502 });
    return NextResponse.json(r);
  } catch (e) {
    console.error('rate-sync error', e);
    return NextResponse.json({ ok: false, error: 'No pudimos actualizar la tasa' }, { status: 500 });
  }
}
