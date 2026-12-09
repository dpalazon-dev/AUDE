import childProcess from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { killTree } from './arbol-de-procesos.ts';
import { entornoDeHijo } from '../core/entorno-hijo.ts';
import { DOCLING_TEMA, FALTA_DOCLING, type DoclingEstado } from '../core/docling-estado.ts';
import { GUIA_KBOL, comprobarKbol, errorDeUv, type RequisitosKbol } from './kbol-requisitos.ts';

/** Docling (la lectura de PDF) es lo pesado de KBOL: unos 370 MB de descarga y 1,3 GB instalado. No viene con la app ni se
 * instala solo: lo prepara una acción explícita, `uv sync` en `<kbol>/tools/di`. Los modelos de Docling se descargan además
 * la primera vez que se convierte un PDF (Hugging Face). Sin Docling la app funciona; solo incorporar un PDF lo necesita. */
const DI = ['tools', 'di'];
/** Existe mientras una preparación no ha terminado, también si el proceso murió a medias. */
const INCOMPLETO = '.aude-preparando';
/** La marca de antes del cambio de nombre: si quedó una a medias, el entorno sigue contando como incompleto. Solo se lee. */
const INCOMPLETO_ANTERIOR = '.harnessacademico-preparando';
const marcasIncompleto = (di: string): string[] => [INCOMPLETO, INCOMPLETO_ANTERIOR].map(m => path.join(/*turbopackIgnore: true*/ di, m));

/** ¿Está preparada la lectura de PDF? El entorno de `tools/di` existe y ninguna preparación quedó a medias.
 * Un entorno que alguien sincronizó a mano también cuenta. */
export function doclingPreparado(kbolDir: string): boolean {
  const di = path.join(/*turbopackIgnore: true*/ kbolDir, ...DI);
  return fs.existsSync(path.join(/*turbopackIgnore: true*/ di, '.venv', 'pyvenv.cfg')) && !marcasIncompleto(di).some(m => fs.existsSync(m));
}

/** Lo que `incorporar` comprueba antes de lanzar Document Intelligence: el error empieza por `FALTA_DOCLING`. */
export function comprobarDocling(config: RequisitosKbol): void {
  comprobarKbol('Incorporar un PDF', config, path.join(/*turbopackIgnore: true*/ ...DI));
  if (!doclingPreparado(config.kbolDir)) {
    throw new Error(`${FALTA_DOCLING} Se prepara una sola vez, con el botón «Preparar la lectura de PDF» (Ajustes → General): descarga unos 370 MB y ocupa ≈1,3 GB. Después, vuelve a incorporar el documento.`);
  }
}

/** Qué hace uv según lo último que escribió, en palabras de quien no sabe qué es uv. */
export function faseDeUv(linea: string): string | null {
  if (/cpython-\d|^Installed Python/i.test(linea)) return 'Descargando Python';
  if (/^(Resolved|Using CPython|Creating virtual|Audited)/i.test(linea)) return 'Preparando el entorno';
  if (/^(Downloading|Building|Built|Fetching)\b/i.test(linea)) return 'Descargando paquetes';
  if (/^(Prepared|Installed|\s*\+ )/i.test(linea)) return 'Instalando paquetes';
  return null;
}

export interface DoclingService {
  estado(): DoclingEstado;
  /** Empieza a prepararla y devuelve el estado. Idempotente: si ya está lista o ya se está preparando, no hace nada. Lanza si KBOL no está listo. */
  preparar(): DoclingEstado;
  /** Detiene la preparación; Docling queda sin preparar y se puede reanudar. */
  cancelar(): DoclingEstado;
}

export function createDoclingService(config: RequisitosKbol, deps: { avisar(tema: string): void; signal: AbortSignal }): DoclingService {
  let child: childProcess.ChildProcess | null = null;
  let cancelando = false;
  let fase: string | null = null;
  let linea: string | null = null;
  let fallo: string | null = null;
  let pendiente: NodeJS.Timeout | null = null;

  const diDir = () => path.join(/*turbopackIgnore: true*/ config.kbolDir, ...DI);
  const avisar = () => { if (!deps.signal.aborted) deps.avisar(DOCLING_TEMA); };
  /** Las líneas de uv llegan a ráfagas: como mucho un aviso cada 300 ms. */
  const avisarPronto = () => {
    if (pendiente) return;
    pendiente = setTimeout(() => { pendiente = null; avisar(); }, 300);
    pendiente.unref?.();
  };

  function motivoDeNoPoder(): string | null {
    try { comprobarKbol('Preparar la lectura de PDF', config, path.join(/*turbopackIgnore: true*/ ...DI)); return null; }
    catch (error) { return (error as Error).message; }
  }

  function estado(): DoclingEstado {
    if (child) return { estado: 'preparando', fase: cancelando ? 'Cancelando…' : fase ?? 'Empezando', linea, mensaje: null, puede: false };
    if (fallo) return { estado: 'error', fase: null, linea: null, mensaje: fallo, puede: motivoDeNoPoder() === null };
    if (doclingPreparado(config.kbolDir)) return { estado: 'listo', fase: null, linea: null, mensaje: null, puede: false };
    const motivo = motivoDeNoPoder();
    return { estado: 'falta', fase: null, linea: null, mensaje: motivo, puede: motivo === null };
  }

  function alTerminar(codigo: number | null, salida: string): void {
    child = null;
    if (pendiente) { clearTimeout(pendiente); pendiente = null; }
    if (cancelando) { cancelando = false; fallo = null; }
    else if (codigo === 0) { fallo = null; for (const m of marcasIncompleto(diDir())) fs.rmSync(m, { force: true }); }
    else fallo = `uv terminó con código ${codigo}${salida ? `:\n${salida}` : ''}`;
    fase = null; linea = null;
    avisar();
  }

  deps.signal.addEventListener('abort', () => { if (child) killTree(child); }, { once: true });

  return {
    estado,

    preparar() {
      if (child || doclingPreparado(config.kbolDir)) return estado();
      comprobarKbol('Preparar la lectura de PDF', config, path.join(/*turbopackIgnore: true*/ ...DI));
      fallo = null; fase = 'Empezando'; linea = null; cancelando = false;
      fs.writeFileSync(path.join(/*turbopackIgnore: true*/ diDir(), INCOMPLETO), `${new Date().toISOString()}
`);
      const proceso = childProcess.spawn(config.uv, ['sync', '--locked', '--no-dev'], {
        cwd: diDir(), env: entornoDeHijo('uv-sync', { UV_NO_PROGRESS: '1', PYTHONIOENCODING: 'utf-8' }), windowsHide: true,
      });
      child = proceso;
      let ultimas = '';
      const alLeer = (trozo: string) => {
        for (const cruda of trozo.split(/\r?\n|\r/)) {
          const texto = cruda.trim();
          if (!texto) continue;
          linea = texto.slice(0, 200);
          fase = faseDeUv(texto) ?? fase;
          ultimas = `${ultimas}\n${texto}`.split('\n').slice(-6).join('\n').trim();
        }
        avisarPronto();
      };
      proceso.stdout?.setEncoding('utf8').on('data', alLeer);
      proceso.stderr?.setEncoding('utf8').on('data', alLeer);
      proceso.on('error', error => {
        if (child !== proceso) return;
        alTerminar(-1, '');
        fallo = errorDeUv(config.uv, error) ?? `No se pudo lanzar uv (${config.uv}): ${error.message}. ${GUIA_KBOL}`;
        avisar();
      });
      proceso.on('close', codigo => { if (child === proceso) alTerminar(codigo, ultimas); });
      avisar();
      return estado();
    },

    cancelar() {
      if (child && !cancelando) {
        cancelando = true;
        killTree(child);
        avisar();
      }
      return estado();
    },
  };
}
