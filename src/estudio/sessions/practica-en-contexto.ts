import type { UnitPracticeDetails } from '../../core/native-messages.ts';
import type { LecturasArmazon } from '../armazon.ts';
import { repasoRelativo } from '../calendar.ts';

/** Lo que se lee de los mensajes de la conversación: los marcadores `study-context`, `unit-practice` y `card-decisions`, y los resultados de herramientas. */
export interface MensajeDeConversacion {
  role: string;
  customType?: string;
  timestamp?: number;
  details?: unknown;
  toolName?: string;
  isError?: boolean;
}

export interface NotaDePractica { content: string; details: UnitPracticeDetails }

/**
 * La práctica de la unidad de una conversación, como la registra la aplicación ahora, para escribirla como marcador
 * justo antes del siguiente mensaje de quien estudia. Es la misma lectura que `estudio_estado`: un Intento calificado
 * es el que está `graded` y tiene fidelidad. Devuelve null si la conversación no tiene unidad, si no hay Intentos
 * calificados o si la práctica no cambió desde el último marcador. El próximo repaso lleva su relación con hoy (en la
 * zona horaria del espacio), pero la clave de «solo si cambió» sigue siendo la fecha: pasar los días no escribe otro marcador.
 *
 * Sin marcador anterior, solo cuenta una calificación posterior al `study-context` inicial (el que abrió la
 * conversación desde la unidad ya la contaba); sin ese contexto, cualquier calificación cuenta.
 */
export function notaDePractica(
  unitId: string | null | undefined,
  lecturas: Pick<LecturasArmazon, 'unidad' | 'hoy'>,
  mensajes: readonly MensajeDeConversacion[],
): NotaDePractica | null {
  if (!unitId) return null;
  const lectura = lecturas.unidad(unitId, null);
  const calificados = lectura.intentos.filter(i => i.estado === 'graded' && i.fidelidad !== null);
  const ultimo = calificados[0];
  if (!ultimo || ultimo.fidelidad === null) return null;
  const clave = [calificados.length, ultimo.fecha, ultimo.fidelidad, lectura.proximoRepaso ?? ''].join('|');
  const anterior = mensajes.findLast(m => m.role === 'custom' && m.customType === 'unit-practice');
  if (anterior) {
    if ((anterior.details as { clave?: unknown } | undefined)?.clave === clave) return null;
  } else {
    const contexto = mensajes.find(m => m.role === 'custom' && m.customType === 'study-context');
    if (contexto?.timestamp !== undefined && Date.parse(ultimo.fecha) <= contexto.timestamp) return null;
  }
  const fecha = ultimo.fecha.slice(0, 10);
  const content = `[Study context] — the practice of this conversation's unit «${lectura.titulo}», as the application records it now: graded attempts: ${calificados.length} (last ${fecha}, fidelity ${ultimo.fidelidad}/3)${lectura.proximoRepaso ? `; next review: ${lectura.proximoRepaso} (${repasoRelativo(lectura.proximoRepaso, lecturas.hoy())})` : ''}.`;
  return {
    content,
    details: { clave, titulo: lectura.titulo, calificados: calificados.length, ultima: fecha, fidelidad: ultimo.fidelidad, proximoRepaso: lectura.proximoRepaso },
  };
}
