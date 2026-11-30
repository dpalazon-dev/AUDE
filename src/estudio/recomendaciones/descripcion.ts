import type { StudyStore } from '../study/store.ts';
import type { RecomendacionTutor } from './registro.ts';

/** De qué habla una recomendación y el objeto al que se ancla («Ver <objeto>»). En «Planificar una tarea», la tarea (o, si ya
 * no está, el plan) y el plan; en «Cambiar de enfoque», la unidad en ambos. */
export function describirRecomendacion(store: StudyStore, r: RecomendacionTutor): { titulo: string; objeto: string } {
  if (r.ancla.tipo === 'unidad') {
    const unidad = store.getUnit(r.ancla.id)?.title ?? '';
    return { titulo: unidad, objeto: unidad };
  }
  const plan = store.getPlan(r.ancla.id);
  const objeto = plan?.goal ?? '';
  return { titulo: plan?.elementos.find(e => e.id === r.elementoId)?.titulo ?? objeto, objeto };
}

/** Adónde lleva «Empezar»: practicar el tema abandonado o abrir la unidad en la que cambiar de enfoque. Los demás tipos no se empiezan
 * (en «Planificar una tarea» la principal es «Hablarlo»), y sin la unidad activa no hay adónde ir. */
export function empezarDe(store: StudyStore, r: RecomendacionTutor): { ruta: string } | null {
  if (r.tipo !== 'tema-abandonado' && r.tipo !== 'cambiar-enfoque') return null;
  const unidad = store.getUnit(r.ancla.id);
  if (!unidad || unidad.status !== 'activa') return null;
  return { ruta: r.tipo === 'tema-abandonado' ? `/practicar/${unidad.id}` : `/unidad/${unidad.id}` };
}
