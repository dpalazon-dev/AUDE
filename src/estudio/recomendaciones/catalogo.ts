import type { ResumenDeEstado } from './estado.ts';
import type { AnclaRecomendacion, MotivoRecomendacion, RecomendacionTutor, TipoRecomendacion } from './registro.ts';

/** El catálogo: qué recomendaciones merecen existir sobre un resumen de estado. Es determinista y no usa ningún modelo;
 * el motivo sale de una plantilla por tipo que cita la evidencia. Cada tipo nuevo añade aquí su disparador. */

/** Una recomendación que el estado justifica, antes de ser un registro. */
export interface Candidata {
  tipo: TipoRecomendacion;
  ancla: AnclaRecomendacion;
  elementoId: string | null;
  areaId: string | null;
  motivo: MotivoRecomendacion;
}

type Clave = Pick<RecomendacionTutor, 'tipo' | 'ancla' | 'elementoId'>;

/** Lo mismo que otra: el mismo tipo sobre el mismo objeto. Su disparador sigue cumpliéndose mientras haya una candidata con su clave. */
export const mismaClave = (a: Clave, b: Clave): boolean => a.tipo === b.tipo && a.ancla.id === b.ancla.id && a.elementoId === b.elementoId;

/** «Planificar una tarea»: la primera Tarea pendiente en el orden de un plan activo, si no hay conversación sobre ella en
 * las últimas cuatro semanas. El motivo dice cómo abordarla, nunca qué toca: eso es del paso propuesto. */
function planificarTarea(estado: ResumenDeEstado): Candidata[] {
  return estado.planes.flatMap(plan => {
    const tarea = plan.pendientes.find(e => e.tipo === 'tarea');
    if (!tarea || estado.conversaciones.some(c => c.planId === plan.id && c.elementoId === tarea.id)) return [];
    return [{
      tipo: 'planificar-tarea' as const, ancla: { tipo: 'plan' as const, id: plan.id }, elementoId: tarea.id, areaId: plan.areaId,
      motivo: {
        visto: `«${tarea.titulo}» es la primera tarea pendiente de «${plan.objetivo}» y no has hablado de ella con el tutor en las últimas cuatro semanas.`,
        recomendado: 'Te recomiendo plantearla con el tutor antes de empezar: qué pide exactamente, en qué partes dividirla y cómo comprobarás que está hecha.',
      },
    }];
  });
}

/** Las candidatas en el orden de preferencia: los planes del espacio, el último actualizado primero. */
export function candidatasDe(estado: ResumenDeEstado): Candidata[] {
  return planificarTarea(estado);
}
