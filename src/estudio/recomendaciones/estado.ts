import type { PasoDeUnidad } from '../armazon.ts';
import type { Aprendizaje } from '../entorno.ts';
import type { AreaFilter } from '../study/areas.ts';
import type { FailureType, PracticeAttempt } from '../practice/types.ts';
import type { PlanProposal, StudyPlan, StudyUnit, TipoElemento } from '../study/types.ts';
import { localDate } from '../assessment/calendar.ts';
import { sugerenciaDeUnaRecomendacion, type RecomendacionTutor } from './registro.ts';

/** El resumen de estado sobre el que el tutor recomienda (spec, «Qué observa»): derivado por código al leer y nunca
 * guardado, del espacio activo y solo de registros de dominio. Aquí está lo que necesitan «Planificar una tarea» (planes) y
 * «Cambiar de enfoque» (la práctica de cada unidad); los demás tipos amplían lo que les haga falta (hitos, cuadernos). Nunca entran transcripciones ni el texto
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
  /** Todos los elementos en el orden del plan, hechos o no: «Preparar un hito» mira lo que queda antes del hito. */
  elementos: ElementoDelPlan[];
}

/** Un elemento del plan con lo que los disparadores miran de él: si está hecho, la unidad de un tema y la fecha de un hito. */
export interface ElementoDelPlan { id: string; tipo: TipoElemento; titulo: string; hecho: boolean; unitId: string | null; fecha: string | null }

/** Una conversación de las últimas cuatro semanas que habla de una tarea de un plan: la que «Hablarlo» abrió desde su recomendación. */
export interface ConversacionSobreTarea { id: string; actualizada: string; planId: string; elementoId: string }

/** Un intento calificado de una unidad con lo que el patrón mira: el tipo de fallo y la confianza frente al juicio, y las pistas con que se congeló. */
export interface IntentoEnEstado {
  id: string;
  /** Cuándo se abrió, para citarlo en el motivo. */
  abiertoEn: string;
  /** Cuándo se congeló: ordena los intentos y fecha el momento en que la evidencia cambió. */
  congeladoEn: string;
  /** Lo que quien estudia declaró antes de contrastar, 0–100. */
  confianza: number;
  /** Fidelidad de la última calificación vigente (0–3). */
  fidelidad: number;
  /** El tipo de fallo de esa calificación, o null si no hubo fallo. */
  fallo: FailureType | null;
  /** El nivel de pista alcanzado al congelar: 0 ninguna … 5 reconocimiento, 6 fuente abierta. */
  pistas: number;
  /** El último juicio del tutor sobre el intento (lo que el modelo valoró y por qué), o null si no hubo. */
  juicio: { fidelidad: number; fallo: FailureType | null; razon: string } | null;
}

/** Una unidad activa del espacio con toda su historia de práctica (no solo las últimas semanas), los intentos calificados del más antiguo al más reciente. */
export interface UnidadEnEstado {
  id: string;
  areaId: string | null;
  titulo: string;
  intentos: IntentoEnEstado[];
  /** El instante más reciente entre la apertura de cualquier intento de la unidad y la fecha de sus hechos del ciclo, o null si no tiene ninguno. */
  ultimaActividad: string | null;
  capacidad: string;
  criterio: string;
  /** Tiene una sugerencia de capacidad y criterio esperando a quien estudia que no es la Propuesta de una recomendación vigente (esa ya está en su recomendación). */
  sugerenciaPendiente: boolean;
}

export interface ResumenDeEstado {
  ahora: string;
  /** El día local de `ahora` (YYYY-MM-DD): los hitos se miden en días locales. */
  hoy: string;
  planes: PlanEnEstado[];
  unidades: UnidadEnEstado[];
  conversaciones: ConversacionSobreTarea[];
  /** Los pasos propuestos de las unidades (el primero es el principal; los de tipo `repasar` son los repasos de hoy), solo para no repetirlos. Se calculan al pedirlos: recorren las unidades. */
  pasos: () => PasoDeUnidad[];
  /** Los días estudiados en las últimas cuatro semanas, hoy incluido (el ritmo del espacio). Se calcula al pedirlo: recorre lo hecho. */
  diasEstudiados: () => number;
  /** Todas las que hizo el tutor, con su destino. */
  recomendaciones: RecomendacionTutor[];
  /** Los cambios del tutor que esperan a quien estudia en «Por decidir»: los pendientes que no son la Propuesta de una recomendación vigente. */
  cambiosPendientes: { id: string; planId: string }[];
}

export interface FuentesDeEstado {
  /** Los planes vivos del espacio, el último actualizado primero. */
  planes: (filter: AreaFilter) => StudyPlan[];
  /** Las unidades activas del espacio. */
  unidades: (filter: AreaFilter) => StudyUnit[];
  /** Todos los intentos de práctica de una unidad. */
  intentos: (unitId: string) => PracticeAttempt[];
  /** Los hechos del ciclo de una unidad (volcados, fuentes trabajadas, cierres de bloque). */
  hechos: (unitId: string) => { fecha: string }[];
  pasos: (filter: AreaFilter) => PasoDeUnidad[];
  /** El ritmo de estudio del espacio: «Plan en riesgo» solo mira los días estudiados de las últimas cuatro semanas. */
  ritmo: (filter: AreaFilter) => { diasEstudiados: number };
  recomendaciones: () => RecomendacionTutor[];
  /** Todos los cambios de plan guardados. */
  cambios: () => PlanProposal[];
  sesiones: () => ReturnType<Aprendizaje['listSessions']>;
  now: () => string;
  /** La zona horaria del día local. */
  timeZone: string;
}

/** Los intentos calificados, del más antiguo al más reciente por congelación, como los repasa el regulador. */
function intentosCalificados(intentos: PracticeAttempt[]): IntentoEnEstado[] {
  return intentos
    .filter(a => a.status === 'graded' && a.frozenAt !== null && a.cueLevelAtFreeze !== null && a.grades.length > 0)
    .sort((a, b) => a.frozenAt!.localeCompare(b.frozenAt!) || a.id.localeCompare(b.id))
    .map(a => {
      const calificacion = a.grades.at(-1)!;
      const juicio = a.judgments.at(-1);
      return {
        id: a.id, abiertoEn: a.openedAt, congeladoEn: a.frozenAt!, confianza: a.confidence, fidelidad: calificacion.fidelity, fallo: calificacion.failureType, pistas: a.cueLevelAtFreeze!,
        juicio: juicio ? { fidelidad: juicio.fidelity, fallo: juicio.failureType, razon: juicio.rationale } : null,
      };
    });
}

export function leerEstado(fuentes: FuentesDeEstado, filter: AreaFilter): ResumenDeEstado {
  const ahora = fuentes.now();
  const recomendaciones = fuentes.recomendaciones();
  const desde = Date.parse(ahora) - VENTANA_DIAS * DIA_MS;
  // Solo se miran las conversaciones si alguna recomendación abrió una: sin ellas no hay nada que buscar.
  const abiertas = recomendaciones.filter(r => r.conversacionId !== null && r.elementoId !== null);
  const sesiones = abiertas.length > 0 ? new Map(fuentes.sesiones().filter(s => s.messageCount > 0).map(s => [s.id, s])) : new Map();
  let dias: number | undefined;
  return {
    ahora,
    hoy: localDate(ahora, fuentes.timeZone),
    planes: fuentes.planes(filter).filter(p => p.estado === 'activo').map(p => ({
      id: p.id, areaId: p.areaId, objetivo: p.goal, actualizado: p.updatedAt,
      pendientes: p.elementos.filter(e => !e.hecho).map(e => ({ id: e.id, tipo: e.tipo, titulo: e.titulo })),
      elementos: p.elementos.map(e => ({ id: e.id, tipo: e.tipo, titulo: e.titulo, hecho: e.hecho, unitId: e.unitId ?? null, fecha: e.fecha ?? null })),
    })),
    unidades: fuentes.unidades(filter).map(u => {
      const todos = fuentes.intentos(u.id);
      const instantes = [...todos.map(a => a.openedAt), ...fuentes.hechos(u.id).map(h => h.fecha)];
      return {
        id: u.id, areaId: u.areaId, titulo: u.title, intentos: intentosCalificados(todos),
        ultimaActividad: instantes.length > 0 ? instantes.reduce((a, b) => (b > a ? b : a)) : null,
        capacidad: u.capability, criterio: u.criterion,
        sugerenciaPendiente: u.sugerencia?.estado === 'pendiente' && !sugerenciaDeUnaRecomendacion(u, recomendaciones),
      };
    }),
    conversaciones: abiertas.flatMap(r => {
      const sesion = sesiones.get(r.conversacionId!);
      return sesion && Date.parse(sesion.updatedAt) >= desde ? [{ id: sesion.id, actualizada: sesion.updatedAt, planId: r.ancla.id, elementoId: r.elementoId! }] : [];
    }),
    pasos: () => fuentes.pasos(filter),
    diasEstudiados: () => dias ??= fuentes.ritmo(filter).diasEstudiados,
    recomendaciones,
    cambiosPendientes: fuentes.cambios()
      .filter(c => c.status === 'pendiente' && c.author === 'tutor' && !recomendaciones.some(r => r.estado === 'vigente' && r.propuestaId === c.id))
      .map(c => ({ id: c.id, planId: c.planId })),
  };
}
