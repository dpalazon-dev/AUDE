import { fields, id, instant } from '../study/schema.ts';
import type { StudyDocument } from '../documents/types.ts';
import { DOCUMENT_PREFIX } from '../practice/prompts.ts';
import { StudyError, type StudyPlan, type StudyUnit } from '../study/types.ts';
import type { NodoGrafo } from './modelo.ts';

/** Dónde nació un registro de conocimiento: la conversación, el cuaderno, el documento o la unidad desde los que quien estudia
 * (o el tutor) lo capturó. Se escribe una vez al crear el borrador y no cambia; los registros anteriores no lo tienen y
 * solo cuentan con la inferencia por cita. No es un campo KBOL: vive en el almacén de Estudio. */
export interface ContextoNacimiento { chatId?: string; cuadernoId?: string; documentoId?: string; unidadId?: string }
/** `id` es el id del registro KBOL al que se refiere. */
export interface Nacimiento { id: string; revision: number; creadoEn: string; contexto: ContextoNacimiento }

const CLAVES_CONTEXTO = ['chatId', 'cuadernoId', 'documentoId', 'unidadId'] as const;

/** Estricto: una clave desconocida falla con INVALID_INPUT. Un contexto sin ninguna clave es como no tener contexto. */
export function parseContexto(value: unknown, path = 'contexto'): ContextoNacimiento {
  const r = fields(value, CLAVES_CONTEXTO, path);
  const contexto: ContextoNacimiento = {};
  for (const clave of CLAVES_CONTEXTO) if (r[clave] !== undefined) contexto[clave] = id(r[clave], `${path}.${clave}`);
  return contexto;
}

export function parseNacimiento(value: unknown): Nacimiento {
  const r = fields(value, ['id', 'revision', 'creadoEn', 'contexto'], 'nacimiento');
  if (!Number.isSafeInteger(r.revision) || (r.revision as number) < 1) throw new StudyError('INVALID_INPUT', 'nacimiento.revision must be a positive integer');
  return { id: id(r.id, 'nacimiento.id'), revision: r.revision as number, creadoEn: instant(r.creadoEn, 'nacimiento.creadoEn'), contexto: parseContexto(r.contexto, 'nacimiento.contexto') };
}

/** Separa el campo opcional `contexto` de la entrada de una operación, que el servicio de KB no admite entre sus campos. */
export function separarContexto(input: unknown): { entrada: unknown; contexto: ContextoNacimiento | undefined } {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return { entrada: input, contexto: undefined };
  const { contexto, ...entrada } = input as Record<string, unknown>;
  return { entrada, contexto: contexto === undefined ? undefined : parseContexto(contexto) };
}

export interface DatosUnidades {
  /** Las fuentes `original` de la base: el hash que casa con el del documento incorporado. */
  fuentes: readonly { id: string; sha256: string }[];
  unidades: readonly StudyUnit[];
  documentos: readonly StudyDocument[];
}

/** Unidades que usan como fuente un documento cuya fuente original KBOL está entre las citas. Un documento no guarda el
 * id de su fuente KBOL: se casan por el hash del original. El índice se construye una vez y sirve a toda la base. */
export type PorCita = (citas: readonly string[]) => string[];

export function resolutorPorCita({ fuentes, unidades, documentos }: DatosUnidades): PorCita {
  const hashDeFuente = new Map(fuentes.map(f => [f.id, f.sha256]));
  const documentosDeHash = new Map<string, string[]>();
  for (const d of documentos) {
    if (!d.original) continue;
    documentosDeHash.set(d.original.sha256, [...(documentosDeHash.get(d.original.sha256) ?? []), d.id]);
  }
  const unidadesDeDocumento = new Map<string, string[]>();
  for (const u of unidades) {
    for (const s of u.sources) {
      if (!s.path.startsWith(DOCUMENT_PREFIX)) continue;
      const doc = s.path.slice(DOCUMENT_PREFIX.length);
      unidadesDeDocumento.set(doc, [...(unidadesDeDocumento.get(doc) ?? []), u.id]);
    }
  }
  return citas => {
    const encontradas = new Set<string>();
    for (const cita of citas) {
      const hash = hashDeFuente.get(cita);
      if (hash === undefined) continue;
      for (const doc of documentosDeHash.get(hash) ?? []) for (const u of unidadesDeDocumento.get(doc) ?? []) encontradas.add(u);
    }
    return [...encontradas];
  };
}

const ordenadas = (ids: Iterable<string>): string[] => [...new Set(ids)].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

/** La unidad de nacimiento más las unidades cuyas fuentes son documentos de los que el registro cita, sin duplicados y ordenadas. */
export function unidadesRelacionadas(recordId: string, deps: ({ porCita: PorCita } | DatosUnidades) & { nacimiento: Nacimiento | null; citas: readonly string[] }): string[] {
  const nacida = deps.nacimiento?.id === recordId ? deps.nacimiento.contexto.unidadId : undefined;
  return ordenadas([...(nacida ? [nacida] : []), ...('porCita' in deps ? deps.porCita : resolutorPorCita(deps))(deps.citas)]);
}

/** Planes que tienen la unidad como tema. */
export function planesDeUnidad(unidadId: string, planes: readonly StudyPlan[]): string[] {
  return ordenadas(planes.filter(p => p.elementos.some(e => e.unitId === unidadId)).map(p => p.id));
}

/** Por debajo de este número de nodos visibles no se descarta ninguna clave por frecuente. */
const NODOS_MINIMOS_PARA_FILTRAR = 20;

/**
 * Las claves de contexto de cada nodo, para la señal de afinidad de `agruparAreas`. Solo emite `unidad:<id>` (la de
 * nacimiento y las inferidas por cita) y `cuaderno:<id>`. Regla 1: nunca `plan:<id>`, porque un plan puede abarcar
 * miles de registros: una clave así es cuadrática en coste y funde el nivel 0 en una sola área; el filtro por plan usa
 * `planesDeUnidad`. Regla 2: se omite toda clave presente en más de la mitad de los nodos visibles (con al menos
 * `NODOS_MINIMOS_PARA_FILTRAR`), porque no discrimina. Solo cuentan los nacimientos de nodos que están en la base: los
 * de un borrador descartado nunca llegan.
 */
export function contextosParaAreas(nodos: readonly NodoGrafo[], datos: DatosUnidades & { nacimientos: ReadonlyMap<string, Nacimiento>; porCita?: PorCita }): Map<string, string[]> {
  const porCita = datos.porCita ?? resolutorPorCita(datos);
  const claves = new Map<string, string[]>();
  const frecuencia = new Map<string, number>();
  for (const nodo of nodos) {
    const nacimiento = datos.nacimientos.get(nodo.id);
    const unidad = nacimiento?.contexto.unidadId;
    const propias = new Set([
      ...(unidad ? [`unidad:${unidad}`] : []),
      ...porCita(nodo.citas).map(u => `unidad:${u}`),
      ...(nacimiento?.contexto.cuadernoId ? [`cuaderno:${nacimiento.contexto.cuadernoId}`] : []),
    ]);
    if (propias.size === 0) continue;
    claves.set(nodo.id, [...propias].sort());
    for (const c of propias) frecuencia.set(c, (frecuencia.get(c) ?? 0) + 1);
  }
  if (nodos.length >= NODOS_MINIMOS_PARA_FILTRAR) {
    for (const [nodoId, lista] of [...claves]) {
      const utiles = lista.filter(c => frecuencia.get(c)! * 2 <= nodos.length);
      if (utiles.length === 0) claves.delete(nodoId); else claves.set(nodoId, utiles);
    }
  }
  return claves;
}
