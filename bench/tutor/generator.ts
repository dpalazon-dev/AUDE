/**
 * The task generator under test: the app's own `generateTask` (its prompt, its request builder and its parser), run once
 * on a unit made from the case. The model under test is the one the tutor slot names, as the app uses the strong slot
 * for generating tasks. Nothing is stored: there is no Estudio here, only the unit the request is built from.
 */
import type { Inferencia, ModeloSpec } from '../../src/estudio/entorno.ts';
import { generateTask } from '../../src/estudio/practice/model.ts';
import type { StudyUnit } from '../../src/estudio/study/types.ts';
import type { GeneratorCase } from './cases.ts';
import type { ConversationEvent, ModelClient } from './conversation.ts';

const AT = '2026-11-10T10:00:00.000Z';

function unitOf(c: GeneratorCase): StudyUnit {
  const u = c.setup.units![c.generation.unit]!;
  return {
    id: 'bench-unit', revision: 1, createdAt: AT, updatedAt: AT, status: 'activa',
    title: u.title, capability: u.capability, criterion: u.criterion,
    kind: null, policy: null, sources: [], origin: { kind: 'manual' }, notes: '', areaId: null,
  };
}

/** What the judge reads: the request as the generator received it, and the task as the learner will meet it. */
export async function runGenerator(c: GeneratorCase, model: ModeloSpec, client: ModelClient, signal: AbortSignal = new AbortController().signal): Promise<ConversationEvent[]> {
  let request = '';
  const inference = {
    async catalog() { return { slots: { strong: { model: { provider: model.provider, id: model.id }, ...(model.thinkingLevel ? { thinkingLevel: model.thinkingLevel } : {}) } } }; },
    async complete(r) {
      request = String(r.context.messages[0]?.content ?? '');
      return await client.complete(r);
    },
  } as Inferencia;
  const task = await generateTask(inference, unitOf(c), c.generation.kind, c.generation.previousPrompts, signal);
  const rubric = task.rubric.map(item => `- ${item}`).join('\n');
  return [
    { who: 'request', text: request },
    { who: 'generated', text: `Consigna: ${task.prompt}\n\nReferencia: ${task.reference}\n\nRúbrica:\n${rubric}` },
  ];
}
