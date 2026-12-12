'use client';

import { motion, useReducedMotion } from 'framer-motion';

interface Props {
  /** 0–1: menú descargado, 3D listo… La barra avanza suave hacia este valor. */
  progress: number;
  /** Texto bajo la barra (lo que se está preparando). */
  label: string;
  brand?: string | null;
}

/**
 * Pantalla de carga del menú: tapa la página mientras se baja el menú y se
 * prepara el primer 3D, para que la hamburguesa aparezca ya fluida y armándose.
 * Es liviana a propósito (solo CSS, nada de 3D) para que se vea al instante.
 */
export default function MenuLoadingScreen({ progress, label, brand }: Props) {
  const reduced = useReducedMotion();
  return (
    <motion.div
      role="status"
      aria-live="polite"
      aria-label={label}
      initial={false}
      exit={reduced ? { opacity: 0 } : { opacity: 0, scale: 1.04, filter: 'blur(6px)' }}
      transition={{ duration: 0.35, ease: [0.23, 1, 0.32, 1] }}
      className="fixed inset-0 z-[100] flex flex-col items-center justify-center bg-cream px-8"
      style={{ background: 'radial-gradient(700px 420px at 50% 38%, rgb(216 173 102 / 0.12), transparent 70%), var(--color-cream)' }}
    >
      {/* hamburguesa que se arma: pan, carne, queso, pan */}
      <div className="menu-loader-stack" aria-hidden="true">
        <span className="mls-bun-top" />
        <span className="mls-cheese" />
        <span className="mls-patty" />
        <span className="mls-bun-bottom" />
      </div>

      <p className="display mt-8 text-center text-[1.7rem] leading-tight text-carbon">{brand || 'Burger POS'}</p>

      <div className="mt-6 h-[3px] w-48 overflow-hidden rounded-full bg-carbon/10">
        <div className="h-full rounded-full transition-[width] duration-500 ease-out" style={{ width: `${Math.round(Math.max(0.06, Math.min(1, progress)) * 100)}%`, background: 'var(--gold-grad)' }} />
      </div>
      <p className="mt-3 text-[12px] font-medium tracking-wide text-carbon/55">{label}</p>
    </motion.div>
  );
}
