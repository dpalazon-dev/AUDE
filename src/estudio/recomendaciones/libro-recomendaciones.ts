import fs from 'node:fs';
import path from 'node:path';
import { diaLocal } from '../notebooks/libro-proactivo.ts';
import type { TipoRecomendacion } from './registro.ts';

/* El libro de gasto de las Propuestas del tutor (spec «Motor y coste»): lo único que Estudio guarda de las llamadas al modelo
 * económico que generan el cambio de plan de una recomendación. Mismo formato que el libro del modo proactivo
 * (`libro-proactivo.ts`): `propuestas-del-tutor.jsonl`, una línea por llamada terminada, y `propuestas-del-tutor-fallos.json`,
 * los fallos seguidos del día, para que la cuenta de tres no se reinicie con la aplicación. El recuento de hoy sale de las
 * líneas, no de un contador aparte. Es propio: unificar los libros de fondo no se decide aquí. */

/** Llamadas por día local: la última defensa. Como mucho se hace una por recomendación vigente, así que el tope diario de recomendaciones (tres) ya acota el gasto. */
export const TOPE_DE_LLAMADAS_POR_DIA = 10;
/** Tras tantos fallos seguidos en el día, ya no se llama más ese día. */
export const FALLOS_SEGUIDOS_PARA_CORTAR = 3;

/** `abortado`: la aplicación se cerró durante la llamada; no es un fallo del modelo y no cuenta para el corte. */
export type ResultadoDeLaLlamada = 'propuesta' | 'sin-propuesta' | 'fallo' | 'abortado';

export interface LineaDelLibro {
  at: string;
  /** Día local de `at`, `AAAA-MM-DD`. */
  dia: string;
  tipo: TipoRecomendacion;
  /** El objeto de la recomendación: el id de su ancla. */
  objeto: string;
  resultado: ResultadoDeLaLlamada;
  model: string;
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
  ms: number;
}

export interface LibroDeRecomendaciones {
  /** Llamadas de hoy: las terminadas y las que están en curso. */
  usadasHoy(): number;
  /** Fallos seguidos de hoy; un acierto o el cambio de día los reinician. */
  fallosSeguidos(): number;
  /** ¿Se puede llamar ahora? Ni tope alcanzado ni corte por fallos. */
  puedeLlamar(): boolean;
  /** Una llamada va a empezar; devuelve cómo cerrarla. Cuenta desde ya, para que dos a la vez no se salten el tope. */
  abrir(): { cerrar(linea: Omit<LineaDelLibro, 'dia'>): void };
  /** Todas las líneas, de la más antigua a la más reciente. */
  lineas(): LineaDelLibro[];
}

export function createLibroDeRecomendaciones(directory: string, { now, timeZone }: { now: () => string; timeZone: string }): LibroDeRecomendaciones {
  const archivo = path.join(/*turbopackIgnore: true*/ directory, 'propuestas-del-tutor.jsonl');
  const archivoFallos = path.join(/*turbopackIgnore: true*/ directory, 'propuestas-del-tutor-fallos.json');
  let enCurso = 0;

  const leerLineas = (): LineaDelLibro[] => {
    let raw: string;
    try { raw = fs.readFileSync(archivo, 'utf8'); } catch { return []; }
    return raw.split('\n').filter(Boolean).flatMap(l => { try { return [JSON.parse(l) as LineaDelLibro]; } catch { return []; } });
  };
  const leerFallos = (): { dia: string; n: number } | null => {
    try {
      const v = JSON.parse(fs.readFileSync(archivoFallos, 'utf8')) as { dia?: unknown; n?: unknown };
      return typeof v.dia === 'string' && Number.isSafeInteger(v.n) ? { dia: v.dia, n: v.n as number } : null;
    } catch { return null; }
  };
  const escribirFallos = (n: number) => {
    // Best effort: a disk error here must not turn a good call into a failure.
    try { fs.mkdirSync(directory, { recursive: true }); fs.writeFileSync(archivoFallos, `${JSON.stringify({ dia: diaLocal(now(), timeZone), n })}\n`, { mode: 0o600 }); } catch { /* sin disco: la cuenta se pierde, la llamada no */ }
  };
  const fallosDeHoy = (): number => {
    const f = leerFallos();
    return f && f.dia === diaLocal(now(), timeZone) && f.n > 0 ? f.n : 0;
  };
  const usadasHoy = () => {
    const hoy = diaLocal(now(), timeZone);
    return leerLineas().filter(l => l.dia === hoy).length + enCurso;
  };

  return {
    usadasHoy,
    fallosSeguidos: fallosDeHoy,
    puedeLlamar: () => usadasHoy() < TOPE_DE_LLAMADAS_POR_DIA && fallosDeHoy() < FALLOS_SEGUIDOS_PARA_CORTAR,
    abrir() {
      enCurso++;
      let cerrada = false;
      return {
        cerrar(linea) {
          if (cerrada) return;
          cerrada = true;
          enCurso--;
          fs.mkdirSync(directory, { recursive: true });
          fs.appendFileSync(archivo, `${JSON.stringify({ ...linea, dia: diaLocal(linea.at, timeZone) })}\n`, { mode: 0o600 });
          // Un fallo suma; un aborto no toca la cuenta; cualquier otro resultado la reinicia.
          if (linea.resultado !== 'abortado') escribirFallos(linea.resultado === 'fallo' ? fallosDeHoy() + 1 : 0);
        },
      };
    },
    lineas: leerLineas,
  };
}
