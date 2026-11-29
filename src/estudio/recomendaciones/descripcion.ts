import type { StudyStore } from '../study/store.ts';
import type { RecomendacionTutor } from './registro.ts';

/** De qué habla una recomendación: la tarea (o, si ya no está, el plan) y el objeto al que se ancla (el plan, para «Ver <objeto>»). */
export function describirRecomendacion(store: StudyStore, r: RecomendacionTutor): { titulo: string; objeto: string } {
  const plan = store.getPlan(r.ancla.id);
  const objeto = plan?.goal ?? '';
  return { titulo: plan?.elementos.find(e => e.id === r.elementoId)?.titulo ?? objeto, objeto };
}
