import type { FailureType } from '../practice/types.ts';
import type { IntentoEnEstado, ResumenDeEstado, UnidadEnEstado } from './estado.ts';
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
        visto: `«${tarea.titulo}» sigue pendiente en «${plan.objetivo}» y no tiene una conversación abierta desde aquí en las últimas cuatro semanas.`,
        recomendado: 'Te recomiendo plantearla con el tutor antes de empezar: qué pide exactamente, en qué partes dividirla y cómo comprobarás que está hecha.',
      },
    }];
  });
}

/** «Cambiar de enfoque en una unidad»: el patrón persiste a pesar del regulador. Se mira la historia de práctica de la
 * unidad entera y, en ella, sus últimos intentos calificados. Las cifras son iniciales y ajustables. */
export const INTENTOS_DEL_PATRON = 3;
/** Desde este nivel de la escalera de pistas (4: información parcial, 5: reconocimiento, 6: fuente abierta) el acceso es flojo. */
export const NIVEL_DE_PISTA_ALTO = 4;
/** «Confianza muy por encima del juicio»: la confianza (0–100) menos el juicio (la fidelidad valorada, 0–3, llevada a 0–100) llega a esta diferencia. */
export const DIFERENCIA_DE_CONFIANZA = 50;

/** El juicio de David sobre su intento en la misma escala que la confianza: 0 → 0 … 3 → 100. */
const juicioDe = (i: IntentoEnEstado): number => (i.fidelidad * 100) / 3;

const FALLO_EN_PALABRAS: Record<FailureType, string> = {
  acceso: 'acceder a lo que sabes', precision: 'la precisión', estructural: 'la estructura',
  discriminacion: 'distinguir unas ideas de otras', aplicacion: 'aplicarlo a un caso', transferencia: 'llevarlo a un contexto nuevo',
};

/** Las palabras con que David valora un intento al contrastar (fidelidad 0–3). */
const FIDELIDAD_EN_PALABRAS = ['No lo tenía', 'Errores importantes', 'Incompleto', 'Completo'];

type Patron = (recientes: IntentoEnEstado[], unidad: UnidadEnEstado, fechas: string) => string | null;

/** Los patrones, en orden de preferencia: el primero que se cumple da el motivo. Ninguno habla de tipos de tarea: eso es del regulador. */
const PATRONES: Patron[] = [
  (r, u, fechas) => {
    const fallo = r[0]!.fallo;
    return fallo !== null && r.every(i => i.fallo === fallo)
      ? `Los tres últimos intentos de «${u.titulo}» (${fechas}) fallaron en lo mismo: ${FALLO_EN_PALABRAS[fallo]}.` : null;
  },
  (r, u, fechas) => r.every(i => i.pistas >= NIVEL_DE_PISTA_ALTO)
    ? `Los tres últimos intentos de «${u.titulo}» (${fechas}) necesitaron pistas de nivel ${NIVEL_DE_PISTA_ALTO} o más: información parcial, reconocimiento o abrir la fuente.` : null,
  (r, u, fechas) => r.every(i => i.confianza - juicioDe(i) >= DIFERENCIA_DE_CONFIANZA)
    ? `En los tres últimos intentos de «${u.titulo}» (${fechas}) dijiste estar seguro al ${r.map(i => `${i.confianza} %`).join(', ')} y los valoraste como ${r.map(i => `«${FIDELIDAD_EN_PALABRAS[i.fidelidad]}»`).join(', ')}.` : null,
];

const RECOMENDADO_DEL_ENFOQUE = 'Te recomiendo cambiar de enfoque fuera de la práctica: leerla en otra fuente, ver ejemplos resueltos o repasarla en una conversación con el tutor; y, si el problema es la definición, revisar la capacidad y el criterio.';

function cambiarEnfoque(estado: ResumenDeEstado): Candidata[] {
  return estado.unidades.flatMap(unidad => {
    if (unidad.intentos.length < INTENTOS_DEL_PATRON) return [];
    const recientes = unidad.intentos.slice(-INTENTOS_DEL_PATRON);
    const fechas = recientes.map(i => i.abiertoEn.slice(0, 10)).join(', ');
    const visto = PATRONES.map(patron => patron(recientes, unidad, fechas)).find(motivo => motivo !== null);
    return visto ? [{
      tipo: 'cambiar-enfoque' as const, ancla: { tipo: 'unidad' as const, id: unidad.id }, elementoId: null, areaId: unidad.areaId,
      motivo: { visto, recomendado: RECOMENDADO_DEL_ENFOQUE },
    }] : [];
  });
}

/** Las candidatas en el orden de preferencia: primero las unidades atascadas (hay evidencia de dificultad) y después las
 * tareas de los planes del espacio, el último actualizado primero. */
export function candidatasDe(estado: ResumenDeEstado): Candidata[] {
  return [...cambiarEnfoque(estado), ...planificarTarea(estado)];
}
