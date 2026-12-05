import * as fs from 'node:fs';
import * as path from 'node:path';

/** El instalador lleva uv y git, y la app descarga y prepara su propio KBOL (electron/kbol-gestionado.cjs):
 * nadie los instala a mano. Aun así, KBOL puede no estar listo (sin conexión la primera vez, o preparándose)
 * y quien fija otras rutas puede equivocarse. Solo la base de conocimiento y la lectura de PDF los necesitan:
 * aquí se comprueba antes de lanzar nada, con un mensaje que dice qué pasa y qué hacer. */
export const GUIA_KBOL = 'La app descarga y prepara KBOL sola al abrirse con conexión a internet. Si has fijado "kbol" o "uv" en rutas.json (o ESTUDIO_KBOL_DIR y ESTUDIO_UV), comprueba que apunten a un KBOL 0.13 o posterior y a un uv que existan.';

/** Último recurso cuando nada fija KBOL (el servidor sin la carcasa: `npm run dev` directo, scripts): una copia en la carpeta personal (`~/KBOL`). */
export const KBOL_ULTIMO_RECURSO = (home: string) => path.join(/*turbopackIgnore: true*/ home, 'KBOL');

/** Lo que la carcasa escribe en `estado.json` junto a su copia gestionada de KBOL. */
interface EstadoKbolGestionado { estado?: string; fase?: string; mensaje?: string }

function leerEstado(archivo: string | undefined): EstadoKbolGestionado | null {
  if (!archivo) return null;
  try { return JSON.parse(fs.readFileSync(archivo, 'utf8')) as EstadoKbolGestionado; } catch { return null; }
}

export interface RequisitosKbol { kbolDir: string; uv: string; /** `estado.json` de la copia gestionada, si KBOL lo gestiona la app. */ kbolEstado?: string }

/** Por qué la copia gestionada de KBOL todavía no sirve, o null si lo está (o si no la gestiona la app). */
export function kbolNoListo(archivoEstado: string | undefined): string | null {
  const e = leerEstado(archivoEstado);
  if (!e || e.estado === 'listo') return null;
  if (e.estado === 'preparando') return `La app está preparando KBOL (${e.fase ?? 'descarga'}); espera un momento y vuelve a intentarlo`;
  if (e.estado === 'error') return `La app no pudo preparar KBOL (${e.mensaje ?? 'error desconocido'}); comprueba tu conexión: lo reintentará al abrirse de nuevo`;
  return null;
}

export function comprobarKbol(uso: string, config: RequisitosKbol, carpeta = '.', existe = fs.existsSync): void {
  const noListo = kbolNoListo(config.kbolEstado);
  if (noListo) throw new Error(`${uso} necesita KBOL. ${noListo}.`);
  const faltan: string[] = [];
  if (!existe(/*turbopackIgnore: true*/ path.join(/*turbopackIgnore: true*/ config.kbolDir, carpeta))) faltan.push(`KBOL en ${path.join(/*turbopackIgnore: true*/ config.kbolDir, carpeta)}`);
  // uv y git se lanzan SIEMPRE por ruta absoluta (H10): un nombre sin ruta se buscaría primero en la carpeta del usuario donde corre el hijo.
  if (!path.isAbsolute(config.uv)) faltan.push(`uv (${SIN_UV})`);
  else if (!existe(config.uv)) faltan.push(`uv en ${config.uv}`);
  if (faltan.length > 0) throw new Error(`${uso} necesita KBOL y uv. Falta ${faltan.join(' y ')}. ${GUIA_KBOL}`);
}

const SIN_UV = 'no está en el PATH ni lo fija rutas.json';
const SIN_GIT = 'No encuentro git. El instalador de Aude lleva uno; si ejecutas la versión de desarrollo, instala Git for Windows.';

/** Traduce el ENOENT de un `uv` sin ruta (no está en el PATH) a la misma guía. */
export function errorDeUv(uv: string, error: NodeJS.ErrnoException): string | null {
  return error.code === 'ENOENT' && !path.isAbsolute(uv) ? `No encuentro uv en el PATH. ${GUIA_KBOL}` : null;
}

/** `git` por ruta absoluta, o un error claro: un nombre sin ruta no se lanza nunca (H10). */
export function gitAbsoluto(git: string): string {
  if (path.isAbsolute(git)) return git;
  throw new Error(SIN_GIT);
}

/** Lo mismo para `git`: el instalador lleva uno, así que solo falta en el desarrollo sin git instalado. */
export function errorDeGit(git: string, error: NodeJS.ErrnoException): string | null {
  return error.code === 'ENOENT' && !path.isAbsolute(git) ? SIN_GIT : null;
}
