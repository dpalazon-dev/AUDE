import { areaRef, fields, id, instant, text } from '../study/schema.ts';
import { StudyError } from '../study/types.ts';

/** El registro de dominio de una Recomendación del tutor: la verdad de la que se proyecta lo que se ve. Se guarda uno
 * por recomendación, también tras cerrarse, porque el tutor recuerda qué hizo con ellas. Los demás tipos del catálogo
 * (los futuros) añaden su tipo y, si hace falta, su tipo de ancla. */
export const TIPOS_RECOMENDACION = ['planificar-tarea', 'cambiar-enfoque', 'preparar-hito', 'tema-abandonado', 'priorizar-area', 'plan-en-riesgo'] as const;
export type TipoRecomendacion = typeof TIPOS_RECOMENDACION[number];

export const ESTADOS_RECOMENDACION = ['vigente', 'aceptada', 'descartada', 'caducada'] as const;
export type EstadoRecomendacion = typeof ESTADOS_RECOMENDACION[number];

/** Por qué caducó: su disparador dejó de cumplirse, pasaron siete días sin atenderla, se cambió de espacio activo o quien estudia apagó las recomendaciones. */
export const CAUSAS_DE_CADUCIDAD = ['disparador', 'tiempo', 'espacio', 'ajuste'] as const;
export type CausaDeCaducidad = typeof CAUSAS_DE_CADUCIDAD[number];

/** El objeto al que se ancla: el plan («Planificar una tarea», «Preparar un hito», «Priorizar un área» y «Plan en riesgo») o la unidad («Cambiar de enfoque» y «Tema abandonado»). Ningún tipo usa un ancla global. */
export const TIPOS_DE_ANCLA = ['plan', 'unidad'] as const;
export interface AnclaRecomendacion { tipo: typeof TIPOS_DE_ANCLA[number]; id: string }

/** El ancla que lleva cada tipo de recomendación. */
/** La marca con que la sugerencia de una unidad dice que es la Propuesta de una recomendación (va en su `chatId`, que ninguna sesión puede igualar). */
export const marcaDeRecomendacion = (recomendacionId: string): string => `recomendacion:${recomendacionId}`;

type SugerenciaMarcable = { chatId: string; estado: string } | undefined;

/** La sugerencia lleva la marca de esa recomendación, esté como esté. */
export const llevaLaMarca = (sugerencia: SugerenciaMarcable, recomendacionId: string): boolean => sugerencia?.chatId === marcaDeRecomendacion(recomendacionId);

/** La única regla de pertenencia: la sugerencia es de la recomendación si lleva su marca y está pendiente. Una sobrescrita desde un chat ya no lo es. */
export const esDeLaRecomendacion = (sugerencia: SugerenciaMarcable, recomendacionId: string): boolean => llevaLaMarca(sugerencia, recomendacionId) && sugerencia!.estado === 'pendiente';

/** La sugerencia pendiente de esta unidad es la Propuesta de una recomendación vigente: la decide su recomendación y las demás pantallas no la repiten. */
export const sugerenciaDeUnaRecomendacion = (unidad: { id: string; sugerencia?: SugerenciaMarcable }, recomendaciones: RecomendacionTutor[]): boolean =>
  recomendaciones.some(r => r.estado === 'vigente' && r.tipo === 'cambiar-enfoque' && r.propuestaId === unidad.id && esDeLaRecomendacion(unidad.sugerencia, r.id));

export const ANCLA_DEL_TIPO: Record<TipoRecomendacion, AnclaRecomendacion['tipo']> = { 'planificar-tarea': 'plan', 'cambiar-enfoque': 'unidad', 'preparar-hito': 'plan', 'tema-abandonado': 'unidad', 'priorizar-area': 'plan', 'plan-en-riesgo': 'plan' };

/** Cuántos pasos y cuánto puede medir cada uno: un bocadillo escaneable, lista numerada corta. */
export const PASOS_MAXIMOS = 4;
export const LIMITE_DE_PASO = 90;

/** Lo que el tutor dice, en dos frases: lo visto (la evidencia) y lo recomendado (cómo abordarlo, nunca qué toca).
 * «Planificar una tarea», cuando el modelo económico los redactó, añade tres o cuatro `pasos` (método, no elementos del plan): `recomendado` es entonces la frase que los introduce. */
export interface MotivoRecomendacion { visto: string; recomendado: string; pasos?: string[] }

export interface RecomendacionTutor {
  id: string;
  revision: number;
  tipo: TipoRecomendacion;
  ancla: AnclaRecomendacion;
  /** El elemento del plan sobre el que habla (la tarea en «Planificar una tarea», el hito en «Preparar un hito»); null si habla del plan o de la unidad entera. */
  elementoId: string | null;
  /** Otras filas del plan que son evidencia (en «Preparar un hito», los elementos débiles antes del hito); vacío en los demás tipos. */
  filas: string[];
  /** El espacio del ancla, para leer solo el activo. */
  areaId: string | null;
  motivo: MotivoRecomendacion;
  estado: EstadoRecomendacion;
  creadaEn: string;
  /** Cuándo dejó de estar vigente; null mientras lo está. */
  cerradaEn: string | null;
  /** Cuándo quien estudia la dejó para más tarde (la primera vez); la recomendación sigue vigente. */
  aplazadaEn: string | null;
  /** Cuándo se abrió el spotlight (la primera vez): una sola entrada por recomendación, también tras recargar. */
  mostradaEn: string | null;
  /** Solo si caducó. */
  caducidad: CausaDeCaducidad | null;
  /** Solo si se aceptó con «Hablarlo»: la conversación que abrió. */
  conversacionId: string | null;
  /** El cambio de plan del tutor (`PlanProposal`) que esta recomendación trae, o null: es un registro real de los de siempre, no una copia. Mientras ella está vigente, «Por decidir» no lo lista. */
  propuestaId: string | null;
}

function invalid(message: string): never { throw new StudyError('INVALID_INPUT', message); }

function ids(value: unknown, path: string): string[] {
  if (!Array.isArray(value)) invalid(`${path} must be an array`);
  return value.map((v, i) => id(v, `${path}[${i}]`));
}

function member<T extends string>(value: unknown, allowed: readonly T[], path: string): T {
  if (typeof value !== 'string' || !allowed.includes(value as T)) invalid(`${path} has an unsupported value`);
  return value as T;
}

const nullableInstant = (value: unknown, path: string) => (value === null ? null : instant(value, path));

export function parseRecomendacion(value: unknown): RecomendacionTutor {
  // Los registros anteriores a `mostradaEn` no lo traen: nunca se mostraron.
  // Los registros anteriores a `filas` no lo traen: no tenían más evidencia que su elemento.
  // Los registros anteriores a `propuestaId` no lo traen: no tenían Propuesta.
  const antiguo = value && typeof value === 'object' ? { ...(!('mostradaEn' in value) ? { mostradaEn: null } : {}), ...(!('filas' in value) ? { filas: [] } : {}), ...(!('propuestaId' in value) ? { propuestaId: null } : {}) } : {};
  const r = fields(value && typeof value === 'object' ? { ...value, ...antiguo } : value, ['id', 'revision', 'tipo', 'ancla', 'elementoId', 'filas', 'areaId', 'motivo', 'estado', 'creadaEn', 'cerradaEn', 'aplazadaEn', 'mostradaEn', 'caducidad', 'conversacionId', 'propuestaId'], 'recomendacion');
  if (!Number.isSafeInteger(r.revision) || (r.revision as number) < 1) invalid('recomendacion.revision must be a positive integer');
  const ancla = fields(r.ancla, ['tipo', 'id'], 'recomendacion.ancla');
  const tipoDeAncla = member(ancla.tipo, TIPOS_DE_ANCLA, 'recomendacion.ancla.tipo');
  // Los registros anteriores a `pasos` no lo traen: la segunda frase era de plantilla.
  const motivo = fields(r.motivo, ['visto', 'recomendado', 'pasos'], 'recomendacion.motivo');
  const pasos = motivo.pasos === undefined ? [] : Array.isArray(motivo.pasos) ? motivo.pasos.map((p, i) => text(p, LIMITE_DE_PASO, `recomendacion.motivo.pasos[${i}]`, { required: true })) : invalid('recomendacion.motivo.pasos must be an array');
  if (pasos.length > PASOS_MAXIMOS) invalid(`recomendacion.motivo.pasos has at most ${PASOS_MAXIMOS} steps`);
  const recomendacion: RecomendacionTutor = {
    id: id(r.id, 'recomendacion.id'), revision: r.revision as number,
    tipo: member(r.tipo, TIPOS_RECOMENDACION, 'recomendacion.tipo'),
    ancla: { tipo: tipoDeAncla, id: id(ancla.id, 'recomendacion.ancla.id') },
    elementoId: r.elementoId === null ? null : id(r.elementoId, 'recomendacion.elementoId'),
    filas: ids(r.filas, 'recomendacion.filas'),
    areaId: areaRef(r.areaId, 'recomendacion.areaId'),
    motivo: {
      visto: text(motivo.visto, 1000, 'recomendacion.motivo.visto', { required: true }),
      recomendado: text(motivo.recomendado, 1000, 'recomendacion.motivo.recomendado', { required: true }),
      ...(pasos.length > 0 ? { pasos } : {}),
    },
    estado: member(r.estado, ESTADOS_RECOMENDACION, 'recomendacion.estado'),
    creadaEn: instant(r.creadaEn, 'recomendacion.creadaEn'),
    cerradaEn: nullableInstant(r.cerradaEn, 'recomendacion.cerradaEn'),
    aplazadaEn: nullableInstant(r.aplazadaEn, 'recomendacion.aplazadaEn'),
    mostradaEn: nullableInstant(r.mostradaEn, 'recomendacion.mostradaEn'),
    caducidad: r.caducidad === null ? null : member(r.caducidad, CAUSAS_DE_CADUCIDAD, 'recomendacion.caducidad'),
    conversacionId: r.conversacionId === null ? null : id(r.conversacionId, 'recomendacion.conversacionId'),
    propuestaId: r.propuestaId === null ? null : id(r.propuestaId, 'recomendacion.propuestaId'),
  };
  if (ANCLA_DEL_TIPO[recomendacion.tipo] !== tipoDeAncla) invalid('recomendacion.ancla.tipo does not match the recommendation type');
  if ((recomendacion.estado === 'vigente') !== (recomendacion.cerradaEn === null)) invalid('recomendacion.cerradaEn is set exactly when it is no longer vigente');
  if ((recomendacion.estado === 'caducada') !== (recomendacion.caducidad !== null)) invalid('recomendacion.caducidad is set exactly when it expired');
  // Se acepta con «Hablarlo» (la conversación) o aplicando su Propuesta (sin conversación); la conversación solo existe si se aceptó.
  if (recomendacion.conversacionId !== null && recomendacion.estado !== 'aceptada') invalid('recomendacion.conversacionId is set only when it was accepted');
  if (recomendacion.estado === 'aceptada' && recomendacion.conversacionId === null && recomendacion.propuestaId === null) invalid('recomendacion accepted without a conversation needs a propuestaId');
  return recomendacion;
}
