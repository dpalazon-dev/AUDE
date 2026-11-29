import { areaRef, fields, id, instant, text } from '../study/schema.ts';
import { StudyError } from '../study/types.ts';

/** El registro de dominio de una Recomendación del tutor: la verdad de la que se proyecta lo que se ve. Se guarda uno
 * por recomendación, también tras cerrarse, porque el tutor recuerda qué hizo con ellas. Los demás tipos del catálogo
 * (preparar un hito) añaden su tipo y, si hace falta, su tipo de ancla. */
export const TIPOS_RECOMENDACION = ['planificar-tarea', 'cambiar-enfoque'] as const;
export type TipoRecomendacion = typeof TIPOS_RECOMENDACION[number];

export const ESTADOS_RECOMENDACION = ['vigente', 'aceptada', 'descartada', 'caducada'] as const;
export type EstadoRecomendacion = typeof ESTADOS_RECOMENDACION[number];

/** Por qué caducó: su disparador dejó de cumplirse, pasaron siete días sin atenderla, se cambió de espacio activo o David apagó las recomendaciones. */
export const CAUSAS_DE_CADUCIDAD = ['disparador', 'tiempo', 'espacio', 'ajuste'] as const;
export type CausaDeCaducidad = typeof CAUSAS_DE_CADUCIDAD[number];

/** El objeto al que se ancla: el plan («Planificar una tarea») o la unidad («Cambiar de enfoque»). Ningún tipo usa un ancla global. */
export const TIPOS_DE_ANCLA = ['plan', 'unidad'] as const;
export interface AnclaRecomendacion { tipo: typeof TIPOS_DE_ANCLA[number]; id: string }

/** El ancla que lleva cada tipo de recomendación. */
export const ANCLA_DEL_TIPO: Record<TipoRecomendacion, AnclaRecomendacion['tipo']> = { 'planificar-tarea': 'plan', 'cambiar-enfoque': 'unidad' };

/** Lo que el tutor dice, en dos frases: lo visto (la evidencia) y lo recomendado (cómo abordarlo, nunca qué toca). */
export interface MotivoRecomendacion { visto: string; recomendado: string }

export interface RecomendacionTutor {
  id: string;
  revision: number;
  tipo: TipoRecomendacion;
  ancla: AnclaRecomendacion;
  /** El elemento del plan sobre el que habla (la tarea, en «Planificar una tarea»); null si habla del plan o de la unidad entera. */
  elementoId: string | null;
  /** El espacio del ancla, para leer solo el activo. */
  areaId: string | null;
  motivo: MotivoRecomendacion;
  estado: EstadoRecomendacion;
  creadaEn: string;
  /** Cuándo dejó de estar vigente; null mientras lo está. */
  cerradaEn: string | null;
  /** Cuándo David la dejó para más tarde (la primera vez); la recomendación sigue vigente. */
  aplazadaEn: string | null;
  /** Cuándo se abrió el spotlight (la primera vez): una sola entrada por recomendación, también tras recargar. */
  mostradaEn: string | null;
  /** Solo si caducó. */
  caducidad: CausaDeCaducidad | null;
  /** Solo si se aceptó: la conversación que «Hablarlo» abrió. */
  conversacionId: string | null;
}

function invalid(message: string): never { throw new StudyError('INVALID_INPUT', message); }

function member<T extends string>(value: unknown, allowed: readonly T[], path: string): T {
  if (typeof value !== 'string' || !allowed.includes(value as T)) invalid(`${path} has an unsupported value`);
  return value as T;
}

const nullableInstant = (value: unknown, path: string) => (value === null ? null : instant(value, path));

export function parseRecomendacion(value: unknown): RecomendacionTutor {
  // Los registros anteriores a `mostradaEn` no lo traen: nunca se mostraron.
  const r = fields(value && typeof value === 'object' && !('mostradaEn' in value) ? { ...value, mostradaEn: null } : value, ['id', 'revision', 'tipo', 'ancla', 'elementoId', 'areaId', 'motivo', 'estado', 'creadaEn', 'cerradaEn', 'aplazadaEn', 'mostradaEn', 'caducidad', 'conversacionId'], 'recomendacion');
  if (!Number.isSafeInteger(r.revision) || (r.revision as number) < 1) invalid('recomendacion.revision must be a positive integer');
  const ancla = fields(r.ancla, ['tipo', 'id'], 'recomendacion.ancla');
  const tipoDeAncla = member(ancla.tipo, TIPOS_DE_ANCLA, 'recomendacion.ancla.tipo');
  const motivo = fields(r.motivo, ['visto', 'recomendado'], 'recomendacion.motivo');
  const recomendacion: RecomendacionTutor = {
    id: id(r.id, 'recomendacion.id'), revision: r.revision as number,
    tipo: member(r.tipo, TIPOS_RECOMENDACION, 'recomendacion.tipo'),
    ancla: { tipo: tipoDeAncla, id: id(ancla.id, 'recomendacion.ancla.id') },
    elementoId: r.elementoId === null ? null : id(r.elementoId, 'recomendacion.elementoId'),
    areaId: areaRef(r.areaId, 'recomendacion.areaId'),
    motivo: {
      visto: text(motivo.visto, 1000, 'recomendacion.motivo.visto', { required: true }),
      recomendado: text(motivo.recomendado, 1000, 'recomendacion.motivo.recomendado', { required: true }),
    },
    estado: member(r.estado, ESTADOS_RECOMENDACION, 'recomendacion.estado'),
    creadaEn: instant(r.creadaEn, 'recomendacion.creadaEn'),
    cerradaEn: nullableInstant(r.cerradaEn, 'recomendacion.cerradaEn'),
    aplazadaEn: nullableInstant(r.aplazadaEn, 'recomendacion.aplazadaEn'),
    mostradaEn: nullableInstant(r.mostradaEn, 'recomendacion.mostradaEn'),
    caducidad: r.caducidad === null ? null : member(r.caducidad, CAUSAS_DE_CADUCIDAD, 'recomendacion.caducidad'),
    conversacionId: r.conversacionId === null ? null : id(r.conversacionId, 'recomendacion.conversacionId'),
  };
  if (ANCLA_DEL_TIPO[recomendacion.tipo] !== tipoDeAncla) invalid('recomendacion.ancla.tipo does not match the recommendation type');
  if ((recomendacion.estado === 'vigente') !== (recomendacion.cerradaEn === null)) invalid('recomendacion.cerradaEn is set exactly when it is no longer vigente');
  if ((recomendacion.estado === 'caducada') !== (recomendacion.caducidad !== null)) invalid('recomendacion.caducidad is set exactly when it expired');
  if ((recomendacion.estado === 'aceptada') !== (recomendacion.conversacionId !== null)) invalid('recomendacion.conversacionId is set exactly when it was accepted');
  return recomendacion;
}
