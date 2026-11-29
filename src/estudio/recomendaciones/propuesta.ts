import type { Inferencia } from '../entorno.ts';
import { firstJsonObject } from '../practice/model.ts';
import type { FailureType } from '../practice/types.ts';
import { cheapModel } from '../sessions/summary.ts';
import { parsePlanOp } from '../study/schema.ts';
import { applyOps } from '../study/proposals.ts';
import type { PlanOp, StudyPlan, StudyUnit } from '../study/types.ts';
import { nombreEstudiante } from '../identidad.ts';
import type { Candidata } from './catalogo.ts';
import type { IntentoEnEstado } from './estado.ts';
import type { LibroDeRecomendaciones, ResultadoDeLaLlamada } from './libro-recomendaciones.ts';

/** La Propuesta de una recomendación (spec «Recomendaciones con Propuesta» y «Motor y coste»): el cambio de plan de «Preparar un hito», o la
 * capacidad y el criterio de «Cambiar de enfoque», que el modelo económico redacta cuando la recomendación está a punto de hacerse vigente.
 * Solo el modelo económico y con propósito de fondo, nunca el fuerte; una llamada por recomendación como mucho, con el mismo libro, tope y corte
 * por fallos para las dos. Aquí solo se genera: el registro (el cambio del tutor, la sugerencia de la unidad) lo crea el servicio de recomendaciones
 * al hacerse vigente. */

/** Lo que se espera a la respuesta del modelo: si no vuelve, cuenta como fallo y la recomendación sigue sin Propuesta. */
export const PLAZO_DE_LA_LLAMADA_MS = 60_000;

/** Cuánto pueden medir la capacidad y el criterio que redacta el modelo: una sugerencia es una frase o dos, no un texto largo. */
export const LIMITE_DE_CAPACIDAD = 300;
export const LIMITE_DE_CRITERIO = 600;

export const SISTEMA_DE_LA_PROPUESTA = `You prepare one small change to a study plan for ${nombreEstudiante()}, a learner who has a milestone coming up with weak work before it.

The context lists the plan elements in order (id, type, title, date, done), the milestone, and the weak topics before it. Propose the smallest change to the plan that helps him get ready for the milestone: for example move a weak topic earlier, add a short review task or a topic that is missing, or remove something that clearly does not belong before the milestone. Do not mark anything as done, do not edit titles, and do not touch elements that are not needed. Never remove an element that is already done, the milestone itself, or a topic that already has a study unit.

Reply with one JSON object and nothing else:
{"ops": [{"op": "add", "tipo": "tema" | "tarea" | "hito", "titulo": string, "index": number}, {"op": "remove", "elementoId": string}, {"op": "move", "elementoId": string, "index": number}], "rationale": string}

- ops: between 1 and 4 changes, applied in order. "index" is the 0-based position in the list after the previous changes. Use only ids from the context, never invented ones. Only a milestone carries a date: never add one with "fecha".
- rationale: one or two short sentences in Spanish (Spain) saying why this change helps for the milestone, plain text, no markdown.
- If the plan already looks fine for the milestone, reply {"ops": [], "rationale": ""}.`;

export const SISTEMA_DE_LA_CAPACIDAD = `You review how one study unit is defined for ${nombreEstudiante()}, a learner whose recent practice on it keeps failing in the same way, which points to a capability or a criterion that is too vague or ambiguous.

The context gives the unit, its current capability (what he wants to be able to do) and criterion (how he will know he can), and his latest graded attempts. Rewrite the capability and the criterion so they are specific and checkable: the capability names one thing he can do; the criterion says how he will recognise, concretely, that he can do it. Keep the same subject and level; do not add topics, do not turn it into a study plan and do not explain the subject.

Reply with one JSON object and nothing else:
{"capability": string, "criterion": string}

- capability: one or two short sentences in Spanish (Spain), at most ${LIMITE_DE_CAPACIDAD} characters, plain text, no markdown.
- criterion: one to three short sentences in Spanish (Spain), at most ${LIMITE_DE_CRITERIO} characters, plain text, no markdown.
- If the current definition is already specific and the practice problem is elsewhere, reply {"capability": "", "criterion": ""}.`;

export type ResultadoDeGenerar =
  | { resultado: 'propuesta'; ops: PlanOp[]; rationale: string }
  /** La capacidad y el criterio que el modelo sugiere para la unidad. */
  | { resultado: 'capacidad'; capacidad: string; criterio: string }
  /** El modelo no vio nada que cambiar: la recomendación sigue sin Propuesta. */
  | { resultado: 'sin-propuesta' }
  | { resultado: 'fallo' }
  /** La aplicación se cerró durante la llamada: no es un fallo y no se guarda. */
  | { resultado: 'abortado' }
  /** No hubo llamada (sin modelo económico, tope alcanzado o corte por fallos): todo sigue como sin Propuesta. */
  | { resultado: 'no-llamado' };

type Leido = ResultadoDeGenerar & { resultado: 'propuesta' | 'capacidad' | 'sin-propuesta' | 'fallo' };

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

function leerRespuesta(texto: string, plan: StudyPlan, hitoId: string | null): Leido {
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

const FALLO_EN_PALABRAS: Record<FailureType, string> = {
  acceso: 'could not access what he knows', precision: 'imprecise', estructural: 'wrong structure', discriminacion: 'could not tell similar ideas apart',
  aplicacion: 'could not apply it to a case', transferencia: 'could not carry it to a new context',
};

function contextoDeLaUnidad(unidad: StudyUnit, intentos: IntentoEnEstado[], c: Candidata): string {
  const ultimos = intentos.slice(-3).map(i => `- ${i.abiertoEn.slice(0, 10)}: ${i.fallo ? FALLO_EN_PALABRAS[i.fallo] : 'no failure'}, fidelity ${i.fidelidad}/3, confidence ${i.confianza}/100, hint level ${i.pistas}`);
  return [
    `Unit: «${unidad.title}»`,
    `Current capability: ${unidad.capability || '(empty)'}`,
    `Current criterion: ${unidad.criterion || '(empty)'}`,
    'Latest graded attempts, oldest first:', ...ultimos,
    `What the app saw: ${c.motivo.visto}`,
  ].join('\n');
}

/** Campos y longitudes: una respuesta que no pasa se descarta entera. Las dos vacías significan que la definición está bien; una sola vacía no es válida. */
function leerCapacidad(texto: string, unidad: StudyUnit): Leido {
  const crudo = firstJsonObject(texto) as { capability?: unknown; criterion?: unknown } | undefined;
  if (!crudo || typeof crudo.capability !== 'string' || typeof crudo.criterion !== 'string') return { resultado: 'fallo' };
  const capacidad = crudo.capability.trim();
  const criterio = crudo.criterion.trim();
  if (capacidad === '' && criterio === '') return { resultado: 'sin-propuesta' };
  if (capacidad === '' || criterio === '' || capacidad.length > LIMITE_DE_CAPACIDAD || criterio.length > LIMITE_DE_CRITERIO) return { resultado: 'fallo' };
  // Lo mismo que ya tiene no es una propuesta.
  if (capacidad === unidad.capability.trim() && criterio === unidad.criterion.trim()) return { resultado: 'sin-propuesta' };
  return { resultado: 'capacidad', capacidad, criterio };
}

export interface GeneradorDePropuestas {
  /** El cambio de plan de «Preparar un hito». */
  generar(candidata: Candidata, plan: StudyPlan): Promise<ResultadoDeGenerar>;
  /** La capacidad y el criterio de «Cambiar de enfoque». Comparte el libro, el tope y el corte por fallos con `generar`. */
  generarCapacidad(candidata: Candidata, unidad: StudyUnit, intentos: IntentoEnEstado[]): Promise<ResultadoDeGenerar>;
}

export function createGeneradorDePropuestas({ inference, signal, libro, now }: { inference: Inferencia; signal: AbortSignal; libro: LibroDeRecomendaciones; now: () => string }): GeneradorDePropuestas {
  /** Una llamada al modelo económico, con su línea en el libro, su plazo y un solo intento; `leer` convierte la respuesta en resultado. */
  async function llamar(candidata: Candidata, sistema: string, usuario: string, leer: (texto: string) => Leido): Promise<ResultadoDeGenerar> {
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
          context: { systemPrompt: sistema, messages: [{ role: 'user', content: usuario, timestamp: Date.now() }] },
        }),
        // Aunque la petición no atienda la señal, el plazo libera la espera.
        new Promise<never>((_, rechazar) => { vencido = setTimeout(() => { plazo.abort(); rechazar(new Error('La llamada superó su plazo')); }, PLAZO_DE_LA_LLAMADA_MS); }),
      ]);
      if (message.stopReason === 'error' || message.stopReason === 'aborted') throw new Error(message.errorMessage ?? message.stopReason);
      const leida = leer(message.content.filter(b => b.type === 'text').map(b => (b as { text: string }).text).join(''));
      apunte(leida.resultado === 'capacidad' ? 'propuesta' : leida.resultado, message.usage);
      return leida;
    } catch {
      // Cerrar la aplicación no es un fallo del modelo; el plazo vencido y cualquier otro error sí. Un intento, sin reintento.
      if (signal.aborted) { apunte('abortado'); return { resultado: 'abortado' }; }
      apunte('fallo');
      return { resultado: 'fallo' };
    } finally {
      clearTimeout(vencido);
    }
  }

  return {
    generar: (candidata, plan) => llamar(candidata, SISTEMA_DE_LA_PROPUESTA, contexto(plan, candidata), texto => leerRespuesta(texto, plan, candidata.elementoId)),
    generarCapacidad: (candidata, unidad, intentos) => llamar(candidata, SISTEMA_DE_LA_CAPACIDAD, contextoDeLaUnidad(unidad, intentos, candidata), texto => leerCapacidad(texto, unidad)),
  };
}
