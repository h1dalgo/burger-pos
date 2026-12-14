/**
 * Tasa oficial del dólar del BCV. Se lee de la página del BCV (el recuadro
 * "USD" con su "Fecha Valor"); si el BCV no responde, de DolarApi, que
 * republica la misma tasa oficial.
 *
 * El BCV publica en la tarde la tasa del siguiente día hábil: esa tasa se
 * guarda aparte (rateNext) y entra en vigor cuando llega su Fecha Valor.
 */
import { prisma } from '@/lib/prisma';
import { audit } from '@/lib/audit';
import { getSettings } from '@/lib/business';

export interface OfficialRate {
  rate: number;
  /** Fecha Valor en formato AAAA-MM-DD */
  valueDate: string;
  source: 'BCV' | 'DolarApi';
}

const UA = 'Mozilla/5.0 (compatible; BurgerPOS/1.0; +tasa-del-dia)';

/** "939,55810000" → 939.5581 */
const parseVe = (s: string) => Number(s.trim().replace(/\./g, '').replace(',', '.'));
const sane = (n: number) => Number.isFinite(n) && n > 0 && n < 1_000_000;

async function fromBcv(): Promise<OfficialRate> {
  const res = await fetch('https://www.bcv.org.ve/', { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(20000), cache: 'no-store' });
  if (!res.ok) throw new Error(`BCV ${res.status}`);
  const html = await res.text();
  const block = html.slice(html.indexOf('id="dolar"'));
  const m = /<strong[^>]*>\s*([\d.,]+)\s*<\/strong>/.exec(block.slice(0, 2000));
  const d = /property="dc:date"[^>]*content="(\d{4}-\d{2}-\d{2})/.exec(html);
  if (!m || !d) throw new Error('BCV: no se encontró la tasa en la página');
  const rate = parseVe(m[1]);
  if (!sane(rate)) throw new Error(`BCV: tasa inválida ${m[1]}`);
  return { rate, valueDate: d[1], source: 'BCV' };
}

async function fromDolarApi(): Promise<OfficialRate> {
  const res = await fetch('https://ve.dolarapi.com/v1/dolares/oficial', { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(15000), cache: 'no-store' });
  if (!res.ok) throw new Error(`DolarApi ${res.status}`);
  const j = (await res.json()) as { promedio?: number; fechaActualizacion?: string };
  const rate = Number(j.promedio);
  if (!sane(rate)) throw new Error('DolarApi: tasa inválida');
  return { rate, valueDate: String(j.fechaActualizacion ?? '').slice(0, 10) || todayIn('America/Caracas'), source: 'DolarApi' };
}

export async function fetchOfficialRate(): Promise<OfficialRate> {
  try {
    return await fromBcv();
  } catch (e) {
    console.warn('[tasa] BCV no respondió, uso DolarApi:', (e as Error).message);
    return fromDolarApi();
  }
}

/** AAAA-MM-DD de hoy en la zona horaria del negocio. */
export function todayIn(timezone: string) {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: timezone }).format(new Date());
  } catch {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Caracas' }).format(new Date());
  }
}

const fmt = (n: number) => `Bs ${n.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 4 })}`;

export interface SyncResult {
  ok: boolean;
  changed: boolean;
  rate?: number;
  source?: string;
  /** Tasa ya publicada para un día que aún no llega */
  next?: { rate: number; date: string } | null;
  error?: string;
}

let running: Promise<SyncResult> | null = null;

/** Trae la tasa oficial y la aplica si toca. Con la tasa manual (rateAuto = false) no hace nada. */
export function syncOfficialRate(): Promise<SyncResult> {
  // una sola a la vez (el reloj del servidor y el botón del admin pueden coincidir)
  running ??= doSync().finally(() => {
    running = null;
  });
  return running;
}

async function doSync(): Promise<SyncResult> {
  const s = await getSettings();
  if (!s.rateAuto) return { ok: true, changed: false };
  const today = todayIn(s.timezone);
  const current = Number(s.exchangeRate);

  // tasa que el BCV publicó antes y cuyo día ya llegó
  let apply: { rate: number; source: string } | null = null;
  if (s.rateNext && s.rateNextDate && s.rateNextDate <= today) apply = { rate: Number(s.rateNext), source: 'BCV' };
  let next: { rate: number; date: string } | null = s.rateNext && s.rateNextDate && s.rateNextDate > today ? { rate: Number(s.rateNext), date: s.rateNextDate } : null;

  let error: string | undefined;
  try {
    const off = await fetchOfficialRate();
    if (off.valueDate <= today || current <= 0) {
      // vigente hoy (o no hay ninguna tasa todavía: mejor esta que ninguna)
      apply = { rate: off.rate, source: off.source };
      if (off.valueDate <= today) next = null;
    } else {
      next = { rate: off.rate, date: off.valueDate };
      // la tasa vigente aún no viene del BCV (era manual): se busca la oficial de hoy
      if (!apply && s.rateSource !== 'BCV' && s.rateSource !== 'DolarApi') {
        const todayRate = await fromDolarApi().catch(() => null);
        if (todayRate && todayRate.valueDate <= today) apply = { rate: todayRate.rate, source: 'DolarApi' };
      }
    }
  } catch (e) {
    error = (e as Error).message;
    console.error('[tasa] no se pudo leer la tasa oficial:', error);
  }

  const changed = !!apply && Math.abs(apply.rate - current) >= 0.00005;
  const data: Record<string, unknown> = {
    rateNext: next ? next.rate : null,
    rateNextDate: next ? next.date : null,
  };
  if (apply) {
    data.rateSource = apply.source;
    if (changed) {
      data.exchangeRate = apply.rate;
      data.rateUpdatedAt = new Date();
    }
  }
  await prisma.businessSettings.update({ where: { id: s.id }, data });
  if (changed && apply) {
    await audit(apply.source, 'TASA_CAMBIADA', `${fmt(current)} → ${fmt(apply.rate)} (automática)`);
    // los teléfonos con el menú abierto toman la tasa nueva al instante
    global.io?.emit('settings:updated');
  }
  return { ok: !error || !!apply, changed, rate: apply?.rate ?? current, source: apply?.source ?? s.rateSource ?? undefined, next, error };
}
