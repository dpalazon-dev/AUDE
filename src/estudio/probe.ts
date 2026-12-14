import type { Aprendizaje } from './entorno.ts';
import { isLegacyProbeCall } from '../core/native-messages.ts';

export type ChatRecord = NonNullable<ReturnType<Aprendizaje['getSession']>>;
type Message = ChatRecord['messages'][number];

/** El volcado que pidió el sondeador (spec, historia 27): en una conversación abierta desde una unidad, la primera
 * respuesta libre de quien estudia a ask_user_question antes de concluir el sondeo. El contexto de esa conversación pide el
 * volcado como primera pregunta cuando la unidad no lo tiene; si quien estudia la salta o elige una opción, no hay volcado. */
export function extractProbeDump(record: ChatRecord): { unitId: string; texto: string } | null {
  const first = record.messages[0] as { role?: string; customType?: string; details?: { tipo?: unknown; unidadId?: unknown } } | undefined;
  if (first?.role !== 'custom' || first.customType !== 'study-context' || first.details?.tipo !== 'unidad' || typeof first.details.unidadId !== 'string') return null;
  const unitId = first.details.unidadId;
  const messages = record.messages as Message[];
  // Las preguntas de la fase de charla (el encuadre) no son el volcado: solo cuenta lo que se pregunta una vez
  // empezado el sondeo. Un registro anterior a la fase de charla ya sondeaba desde el principio.
  const startCalls = new Set<string>();
  let legacyProbe = false;
  for (const message of messages) {
    if (message.role !== 'assistant') continue;
    for (const block of message.content) {
      if (block.type !== 'toolCall') continue;
      if (block.name === 'start_probe') startCalls.add(block.id);
      else if (isLegacyProbeCall(block.name, block.arguments)) legacyProbe = true;
    }
  }
  const isStartResult = (m: Message) => m.role === 'toolResult' && m.toolName === 'start_probe' && startCalls.has(m.toolCallId) && !m.isError &&
    (m.details as { ok?: unknown } | null | undefined)?.ok !== false;
  const started = messages.some(isStartResult);
  if (!started && !legacyProbe) return null;
  let armed = !started;
  const asked = new Set<string>();
  for (const message of messages) {
    if (isStartResult(message)) armed = true;
    if (message.role === 'assistant') {
      if (message.stopReason === 'error' || message.stopReason === 'aborted' || !armed) continue;
      for (const block of message.content) if (block.type === 'toolCall' && block.name === 'ask_user_question') asked.add(block.id);
    } else if (message.role === 'toolResult' && !message.isError) {
      if (message.toolName === 'probe_done' && (message.details as { ok?: unknown } | null | undefined)?.ok !== false) return null;
      if (message.toolName !== 'ask_user_question' || !asked.has(message.toolCallId)) continue;
      // Libre sin opciones llega en `text`; con opciones, lo que escribe en «Otra» llega en `other`.
      const answer = message.details as { text?: unknown; other?: unknown; dismissed?: unknown } | null | undefined;
      const texto = answer?.dismissed === true ? '' : [answer?.text, answer?.other].find((x): x is string => typeof x === 'string' && x.trim() !== '')?.trim() ?? '';
      // Solo cuenta la primera pregunta: si la saltó, otra respuesta posterior no es su volcado.
      return texto ? { unitId, texto } : null;
    }
  }
  return null;
}
