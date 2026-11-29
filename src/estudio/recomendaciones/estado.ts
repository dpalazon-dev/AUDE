import type { PasoDeUnidad } from '../armazon.ts';
import type { Aprendizaje } from '../entorno.ts';
import type { AreaFilter } from '../study/areas.ts';
import type { StudyPlan, TipoElemento } from '../study/types.ts';
import type { RecomendacionTutor } from './registro.ts';

/** El resumen de estado sobre el que el tutor recomienda (spec, «Qué observa»): derivado por código al leer y nunca
 * guardado, del espacio activo y solo de registros de dominio. Aquí está la parte que necesita «Planificar una tarea»;
 * los demás tipos amplían lo que les haga falta (unidades, hitos, cuadernos). Nunca entran transcripciones ni el texto
 * de los cuadernos. */

/** La actividad se mira solo en las últimas cuatro semanas. */
export const VENTANA_DIAS = 28;
const DIA_MS = 86_400_000;

export interface ElementoPendiente { id: string; tipo: TipoElemento; titulo: string }

/** Un plan activo del espacio, con lo que aún no está hecho en el orden del plan. */
export interface PlanEnEstado {
  id: string;
  areaId: string | null;
  objetivo: string;
  /** La última edición del plan: lo que cambia su evidencia. */
  actualizado: string;
  pendientes: ElementoPendiente[];
}

/** Una conversación de las últimas cuatro semanas que habla de una tarea de un plan: la que «Hablarlo» abrió desde su recomendación. */
export interface ConversacionSobreTarea { id: string; actualizada: string; planId: string; elementoId: string }

export interface ResumenDeEstado {
  ahora: string;
  planes: PlanEnEstado[];
  conversaciones: ConversacionSobreTarea[];
  /** El paso propuesto principal, solo para no repetirlo. Se calcula al pedirlo: recorre las unidades y ningún tipo lo usa aún. */
  paso: () => PasoDeUnidad | null;
  /** Todas las que hizo el tutor, con su destino. */
  recomendaciones: RecomendacionTutor[];
}

export interface FuentesDeEstado {
  /** Los planes vivos del espacio, el último actualizado primero. */
  planes: (filter: AreaFilter) => StudyPlan[];
  paso: (filter: AreaFilter) => PasoDeUnidad | null;
  recomendaciones: () => RecomendacionTutor[];
  sesiones: () => ReturnType<Aprendizaje['listSessions']>;
  now: () => string;
}

export function leerEstado(fuentes: FuentesDeEstado, filter: AreaFilter): ResumenDeEstado {
  const ahora = fuentes.now();
  const recomendaciones = fuentes.recomendaciones();
  const desde = Date.parse(ahora) - VENTANA_DIAS * DIA_MS;
  // Solo se miran las conversaciones si alguna recomendación abrió una: sin ellas no hay nada que buscar.
  const abiertas = recomendaciones.filter(r => r.conversacionId !== null && r.elementoId !== null);
  const sesiones = abiertas.length > 0 ? new Map(fuentes.sesiones().filter(s => s.messageCount > 0).map(s => [s.id, s])) : new Map();
  return {
    ahora,
    planes: fuentes.planes(filter).filter(p => p.estado === 'activo').map(p => ({
      id: p.id, areaId: p.areaId, objetivo: p.goal, actualizado: p.updatedAt,
      pendientes: p.elementos.filter(e => !e.hecho).map(e => ({ id: e.id, tipo: e.tipo, titulo: e.titulo })),
    })),
    conversaciones: abiertas.flatMap(r => {
      const sesion = sesiones.get(r.conversacionId!);
      return sesion && Date.parse(sesion.updatedAt) >= desde ? [{ id: sesion.id, actualizada: sesion.updatedAt, planId: r.ancla.id, elementoId: r.elementoId! }] : [];
    }),
    paso: () => fuentes.paso(filter),
    recomendaciones,
  };
}
