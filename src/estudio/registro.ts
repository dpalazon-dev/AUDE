import type { Estudio } from './estudio.ts';

/** Donde se publica la instancia viva de Estudio. Va en `globalThis` porque la ruta `/api/estudio`, el host de plugins y
 * el adaptador se compilan por separado y cada uno trae su copia de este módulo. */
const CLAVE = '__estudio';
type Global = typeof globalThis & { [CLAVE]?: Estudio };

export function publicarEstudio(estudio: Estudio): void { (globalThis as Global)[CLAVE] = estudio; }

/** Retira la instancia, si sigue siendo esa. */
export function retirarEstudio(estudio: Estudio): void {
  const global = globalThis as Global;
  if (global[CLAVE] === estudio) delete global[CLAVE];
}

export function estudioActivo(): Estudio | null { return (globalThis as Global)[CLAVE] ?? null; }
