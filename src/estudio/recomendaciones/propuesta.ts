import type { Inferencia } from '../entorno.ts';
import { firstJsonObject } from '../practice/model.ts';
import { cheapModel } from '../sessions/summary.ts';
import { parsePlanOp } from '../study/schema.ts';
import { applyOps } from '../study/proposals.ts';
import type { PlanOp, StudyPlan } from '../study/types.ts';
import { nombreEstudiante } from '../identidad.ts';
import type { Candidata } from './catalogo.ts';
import type { LibroDeRecomendaciones, ResultadoDeLaLlamada } from './libro-recomendaciones.ts';

/** La Propuesta de «Preparar un hito» (spec «Recomendaciones con Propuesta» y «Motor y coste»): el cambio de plan que el modelo
 * económico redacta cuando la recomendación está a punto de hacerse vigente. Solo el modelo económico y con propósito de fondo,
 * nunca el fuerte; una llamada por recomendación como mucho. Aquí solo se genera: el registro del cambio lo crea el servicio de
 * recomendaciones al hacerse vigente. */

/** Lo que se espera a la respuesta del modelo: si no vuelve, cuenta como fallo y la recomendación sigue sin Propuesta. */
export const PLAZO_DE_LA_LLAMADA_MS = 60_000;

export const SISTEMA_DE_LA_PROPUESTA = `You prepare one small change to a study plan for ${nombreEstudiante()}, a learner who has a milestone coming up with weak work before it.

The context lists the plan elements in order (id, type, title, date, done), the milestone, and the weak topics before it. Propose the smallest change to the plan that helps him get ready for the milestone: for example move a weak topic earlier, add a short review task or a topic that is missing, or remove something that clearly does not belong before the milestone. Do not mark anything as done, do not edit titles, and do not touch elements that are not needed. Never remove an element that is already done, the milestone itself, or a topic that already has a study unit.

Reply with one JSON object and nothing else:
{"ops": [{"op": "add", "tipo": "tema" | "tarea" | "hito", "titulo": string, "index": number}, {"op": "remove", "elementoId": string}, {"op": "move", "elementoId": string, "index": number}], "rationale": string}

- ops: between 1 and 4 changes, applied in order. "index" is the 0-based position in the list after the previous changes. Use only ids from the context, never invented ones. Only a milestone carries a date: never add one with "fecha".
- rationale: one or two short sentences in Spanish (Spain) saying why this change helps for the milestone, plain text, no markdown.
- If the plan already looks fine for the milestone, reply {"ops": [], "rationale": ""}.`;

export type ResultadoDeGenerar =
  | { resultado: 'propuesta'; ops: PlanOp[]; rationale: string }
  /** El modelo no vio nada que cambiar: la recomendación sigue sin Propuesta. */
  | { resultado: 'sin-propuesta' }
  | { resultado: 'fallo' }
  /** La aplicación se cerró durante la llamada: no es un fallo y no se guarda. */
  | { resultado: 'abortado' }
  /** No hubo llamada (sin modelo económico, tope alcanzado o corte por fallos): todo sigue como sin Propuesta. */
  | { resultado: 'no-llamado' };

function contexto(plan: StudyPlan, c: Candidata): string {
  const filas = plan.elementos.map((e, i) => `${i + 1}. id=${e.id} · ${e.tipo} · «${e.titulo}»${e.fecha ? ` · ${e.fecha}` : ''}${e.hecho ? ' · done' : ''}`);
  return [
    `Plan goal: ${plan.goal}`,
    'Elements in order:', ...filas,
    `Milestone: id=${c.elementoId}`,
    `Weak topics before it: ${c.filas.map(id => `id=${id}`).join(', ')}`,
    `What the app saw: ${c.motivo.visto}`,
  ].join('\n');
}

function leerRespuesta(texto: string, plan: StudyPlan, hitoId: string | null): ResultadoDeGenerar & { resultado: 'propuesta' | 'sin-propuesta' | 'fallo' } {
  const crudo = firstJsonObject(texto) as { ops?: unknown; rationale?: unknown } | undefined;
  if (!crudo || !Array.isArray(crudo.ops)) return { resultado: 'fallo' };
  if (crudo.ops.length === 0) return { resultado: 'sin-propuesta' };
  if (crudo.ops.length > 4) return { resultado: 'fallo' };
  try {
    const ops = crudo.ops.map((op, i) => parsePlanOp(op, `ops[${i}]`));
    // El cambio tiene que encajar en el plan tal y como está; si no, no hay Propuesta que valga.
    applyOps(plan.elementos, ops, () => 'x');
    // Nunca se quita lo ya hecho, el propio hito ni un tema con unidad (perdería su vínculo): si una operación no pasa, la Propuesta entera se descarta.
    for (const op of ops) {
      if (op.op !== 'remove') continue;
      const e = plan.elementos.find(x => x.id === op.elementoId);
      if (!e || e.hecho || e.id === hitoId || (e.unitId ?? null) !== null) return { resultado: 'fallo' };
    }
    return { resultado: 'propuesta', ops, rationale: typeof crudo.rationale === 'string' ? crudo.rationale.trim().slice(0, 600) : '' };
  } catch { return { resultado: 'fallo' }; }
}

export interface GeneradorDePropuestas {
  generar(candidata: Candidata, plan: StudyPlan): Promise<ResultadoDeGenerar>;
}

export function createGeneradorDePropuestas({ inference, signal, libro, now }: { inference: Inferencia; signal: AbortSignal; libro: LibroDeRecomendaciones; now: () => string }): GeneradorDePropuestas {
  return {
    async generar(candidata, plan) {
      // Sin modelo económico no hay Propuesta, y el fuerte nunca ocupa su lugar.
      const model = await cheapModel(inference).catch(() => null);
      if (!model || !libro.puedeLlamar()) return { resultado: 'no-llamado' };
      const ficha = libro.abrir();
      const inicio = Date.now();
      // Un error de disco al apuntar no convierte en fallo una llamada que fue bien.
      const apunte = (resultado: ResultadoDeLaLlamada, uso?: { input?: number; output?: number; cacheRead?: number; cacheWrite?: number }) => {
        try {
          ficha.cerrar({ at: now(), tipo: candidata.tipo, objeto: candidata.ancla.id, resultado, model: `${model.provider}/${model.id}`, input: uso?.input ?? 0, output: uso?.output ?? 0, cacheRead: uso?.cacheRead ?? 0, cacheWrite: uso?.cacheWrite ?? 0, ms: Date.now() - inicio });
        } catch { /* sin disco: la llamada ya está hecha */ }
      };
      const plazo = new AbortController();
      let vencido: ReturnType<typeof setTimeout> | undefined;
      try {
        const message = await Promise.race([
          inference.complete({
            model, purpose: 'background', signal: AbortSignal.any([signal, plazo.signal]),
            context: { systemPrompt: SISTEMA_DE_LA_PROPUESTA, messages: [{ role: 'user', content: contexto(plan, candidata), timestamp: Date.now() }] },
          }),
          // Aunque la petición no atienda la señal, el plazo libera la espera.
          new Promise<never>((_, rechazar) => { vencido = setTimeout(() => { plazo.abort(); rechazar(new Error('La llamada superó su plazo')); }, PLAZO_DE_LA_LLAMADA_MS); }),
        ]);
        if (message.stopReason === 'error' || message.stopReason === 'aborted') throw new Error(message.errorMessage ?? message.stopReason);
        const leida = leerRespuesta(message.content.filter(b => b.type === 'text').map(b => (b as { text: string }).text).join(''), plan, candidata.elementoId);
        apunte(leida.resultado, message.usage);
        return leida;
      } catch {
        // Cerrar la aplicación no es un fallo del modelo; el plazo vencido y cualquier otro error sí. Un intento, sin reintento.
        if (signal.aborted) { apunte('abortado'); return { resultado: 'abortado' }; }
        apunte('fallo');
        return { resultado: 'fallo' };
      } finally {
        clearTimeout(vencido);
      }
    },
  };
}
