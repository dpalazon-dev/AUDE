import type { CardDecisionsDetails } from '../../core/native-messages.ts';
import type { StudyStore } from '../study/store.ts';
import type { MensajeDeConversacion } from './practica-en-contexto.ts';

export interface NotaDeDecisiones { content: string; details: CardDecisionsDetails }

type Estado = CardDecisionsDetails['reportadas'][number]['estado'];
interface Decision { id: string; estado: Estado; texto: string }

const idDe = (details: unknown, campo: string): string | null => {
  const v = (details as Record<string, unknown> | null | undefined)?.[campo];
  return typeof v === 'string' && v !== '' ? v : null;
};

/**
 * Lo que quien estudia decidió sobre las propuestas que el tutor hizo en una conversación, para escribirlo como marcador
 * justo antes de su siguiente mensaje: el resultado de la herramienta del tutor sigue diciendo que la propuesta espera, y
 * el modelo no se entera de la decisión. Las propuestas salen de los resultados de las herramientas del tutor en esta
 * conversación (`estudio_proponer_plan`, `estudio_cambiar_plan`, `estudio_proponer_capacidad`, `estudio_proponer_requisito`,
 * `estudio_proponer_unidad` y `estudio_proponer_hecho`) y su estado actual, de Estudio. Solo cuenta lo decidido y no
 * dicho ya en un `card-decisions` anterior; devuelve null si no hay nada nuevo. Solo lee.
 *
 * Lo que no se puede distinguir no se cuenta: un cambio de plan obsoleto (nadie lo decidió) y una unidad archivada que
 * antes se aceptó (el archivo no es un «descarté»).
 */
export function notaDeDecisiones(chatId: string, store: StudyStore, mensajes: readonly MensajeDeConversacion[]): NotaDeDecisiones | null {
  const dichas = new Set(mensajes
    .filter(m => m.role === 'custom' && m.customType === 'card-decisions')
    .flatMap(m => (m.details as Partial<CardDecisionsDetails> | undefined)?.reportadas ?? [])
    .map(r => `${r.id}|${r.estado}`));
  const nuevas: Decision[] = [];
  const vistas = new Set<string>();
  const anotar = (d: Decision | null) => {
    if (!d || vistas.has(d.id) || dichas.has(`${d.id}|${d.estado}`)) return;
    vistas.add(d.id);
    nuevas.push(d);
  };

  for (const m of mensajes) {
    if (m.role !== 'toolResult' || m.isError || (m.details as { ok?: unknown } | null | undefined)?.ok !== true) continue;
    switch (m.toolName) {
      case 'estudio_proponer_plan': anotar(plan(store, idDe(m.details, 'planId'))); break;
      case 'estudio_cambiar_plan': anotar(cambioDePlan(store, idDe(m.details, 'proposalId'))); break;
      case 'estudio_proponer_capacidad': anotar(sugerencia(store, chatId, idDe(m.details, 'unitId'), 'capacidad')); break;
      case 'estudio_proponer_requisito': anotar(sugerencia(store, chatId, idDe(m.details, 'unitId'), 'requisito')); break;
      case 'estudio_proponer_unidad': anotar(unidad(store, chatId, idDe(m.details, 'unitId'))); break;
      case 'estudio_proponer_hecho': anotar(borrador(store, idDe(m.details, 'draftId'))); break;
    }
  }
  if (nuevas.length === 0) return null;
  return {
    content: `[Study context] — since your last turn he decided on proposals you made in this conversation: ${nuevas.map(d => d.texto).join('; ')}.`,
    details: { reportadas: nuevas.map(({ id, estado }) => ({ id, estado })) },
  };
}

/** Un plan propuesto sale de `propuesto` solo al aceptarlo (activo, y luego quizá archivado) o al descartarlo (a la papelera). */
function plan(store: StudyStore, planId: string | null): Decision | null {
  if (!planId) return null;
  const vivo = store.getPlan(planId);
  if (vivo) return vivo.estado === 'propuesto' ? null : { id: `plan:${planId}`, estado: 'aceptada', texto: `applied the proposed plan «${vivo.goal}»` };
  const descartado = store.getTrashedPlan(planId);
  return descartado ? { id: `plan:${planId}`, estado: 'descartada', texto: `discarded the proposed plan «${descartado.goal}»` } : null;
}

function cambioDePlan(store: StudyStore, proposalId: string | null): Decision | null {
  const cambio = proposalId ? store.getProposal(proposalId) : null;
  if (!cambio || (cambio.status !== 'aplicada' && cambio.status !== 'rechazada')) return null;
  const goal = (store.getPlan(cambio.planId) ?? store.getTrashedPlan(cambio.planId))?.goal;
  if (goal === undefined) return null;
  const aplicada = cambio.status === 'aplicada';
  return { id: `cambio:${cambio.id}`, estado: aplicada ? 'aceptada' : 'descartada', texto: `${aplicada ? 'applied' : 'rejected'} the plan change [${cambio.id}] to «${goal}»` };
}

/** La sugerencia se conserva en la unidad con su estado hasta que otra la sustituye. Solo cuenta la de esta conversación, y
 * su momento va en el id: una sugerencia nueva sobre la misma unidad se dice de nuevo. */
function sugerencia(store: StudyStore, chatId: string, unitId: string | null, tipo: 'capacidad' | 'requisito'): Decision | null {
  const unit = unitId ? store.getUnit(unitId) : null;
  const s = unit && (tipo === 'capacidad' ? unit.sugerencia : unit.sugerenciaRequisito);
  if (!unit || !s || s.chatId !== chatId || s.estado === 'pendiente') return null;
  const aceptada = s.estado === 'aceptada';
  const que = tipo === 'capacidad' ? 'capability and criterion' : 'Requisito';
  return { id: `${tipo}:${unit.id}:${s.createdAt}`, estado: aceptada ? 'aceptada' : 'descartada', texto: `${aceptada ? 'accepted' : 'discarded'} the suggested ${que} for «${unit.title}»` };
}

/** Una unidad propuesta está `activa` si se aceptó y `archivada` si se descartó, pero una activa también puede archivarse después:
 * si la conversación quedó atada a ella o un plan la enlaza, se aceptó y archivarla no es descartarla. */
function unidad(store: StudyStore, chatId: string, unitId: string | null): Decision | null {
  const unit = unitId ? store.getUnit(unitId) : null;
  if (!unit) return null;
  if (unit.status === 'activa') return { id: `unidad:${unit.id}`, estado: 'aceptada', texto: `accepted the unit «${unit.title}»` };
  if (unit.status !== 'archivada') return null;
  const aceptadaAntes = store.getConversation(chatId)?.unitId === unit.id || store.listPlans().some(p => p.elementos.some(e => e.unitId === unit.id));
  return aceptadaAntes ? null : { id: `unidad:${unit.id}`, estado: 'descartada', texto: `discarded the unit «${unit.title}»` };
}

function borrador(store: StudyStore, draftId: string | null): Decision | null {
  const draft = draftId ? store.getDraft(draftId) : null;
  if (!draft || draft.status === 'pendiente') return null;
  const confirmado = draft.status === 'confirmado';
  return { id: `borrador:${draft.id}`, estado: confirmado ? 'aceptada' : 'descartada', texto: `${confirmado ? 'confirmed' : 'discarded'} the drafted claim [${draft.id}]` };
}
