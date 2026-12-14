import type { Inferencia, ModeloSpec } from '../entorno.ts';
import { fields, text } from '../study/schema.ts';
import { ModelReplyError, StudyError, type StudyUnit } from '../study/types.ts';
import { JUDGE_SYSTEM, judgeRequest, SCAFFOLD_SYSTEM, scaffoldRequest, TASK_SYSTEM, taskRequest } from './prompts.ts';
import { entregarRegistros, idsDeclarados, type Registro } from './registros.ts';
import { failureType, fidelity, LIMITS } from './schema.ts';
import { CUE_COUNT, type ModelJudgment, type ModelRef, type PracticeTask, type TaskKind } from './types.ts';

export type GeneratedTask = Omit<PracticeTask, 'id' | 'revision' | 'createdAt' | 'unitId'>;

const INVALID_TASK = 'El modelo no devolvió una tarea válida';
const INVALID_JUDGMENT = 'El modelo no devolvió un contraste válido';

/** The strong slot: task quality matters more than cost here. */
export async function strongModel(inference: Inferencia, para = 'generar tareas'): Promise<ModeloSpec> {
  const catalog = await inference.catalog();
  const pin = catalog.slots?.strong;
  if (!pin?.model) throw new StudyError('INVALID_INPUT', `Configura el modelo fuerte en Ajustes para ${para}.`);
  return { ...pin.model, ...(pin.thinkingLevel ? { thinkingLevel: pin.thinkingLevel } : {}) };
}

/** First balanced JSON object in the text, tolerating prose or code fences around it. */
export function firstJsonObject(raw: string): unknown {
  const start = raw.indexOf('{');
  if (start === -1) return undefined;
  let depth = 0, inString = false, escaped = false;
  for (let i = start; i < raw.length; i++) {
    const c = raw[i];
    if (inString) { if (escaped) escaped = false; else if (c === '\\') escaped = true; else if (c === '"') inString = false; continue; }
    if (c === '"') inString = true;
    else if (c === '{') depth++;
    else if (c === '}' && --depth === 0) {
      try { return JSON.parse(raw.slice(start, i + 1)); } catch { return undefined; }
    }
  }
  return undefined;
}

/** The reason a reply with no JSON object is refused, as the screen's «Detalles» and the session log show it. */
const NO_JSON = 'the reply has no readable JSON object';
const EXCERPT_MAX = 2000;

/** Asks the model and reads the first JSON object of its reply; `reply` is the whole text, for the reasons a later check can give. */
async function askForReply(inference: Inferencia, model: ModeloSpec, system: string, user: string, signal: AbortSignal, failure: string): Promise<{ value: unknown; reply: string }> {
  const message = await inference.complete({
    model, purpose: 'user', signal,
    context: { systemPrompt: system, messages: [{ role: 'user', content: user, timestamp: Date.now() }] },
  });
  if (message.stopReason === 'error' || message.stopReason === 'aborted') {
    throw new ModelReplyError(failure, message.errorMessage ?? message.stopReason, model.id, 'provider');
  }
  const raw = message.content.filter(block => block.type === 'text').map(block => (block as { text: string }).text).join('');
  const parsed = firstJsonObject(raw);
  if (parsed === undefined) throw new ModelReplyError(failure, NO_JSON, model.id, 'no-json', raw.slice(0, EXCERPT_MAX));
  return { value: parsed, reply: raw };
}

export async function ask(inference: Inferencia, model: ModeloSpec, system: string, user: string, signal: AbortSignal, failure: string): Promise<unknown> {
  return (await askForReply(inference, model, system, user, signal, failure)).value;
}

/** The reply parsed but does not fit the format: says which rule fails, with the start of the reply. */
function formatError(failure: string, model: ModeloSpec, reply: string, error: unknown): ModelReplyError {
  const shape = failure === INVALID_JUDGMENT ? 'judgment' : 'task';
  const rule = error instanceof Error ? error.message : String(error);
  return new ModelReplyError(failure, `the reply does not match the ${shape} format: ${rule}`, model.id, 'format', reply.slice(0, EXCERPT_MAX));
}

const checkCues = (cues: unknown): unknown[] => {
  if (!Array.isArray(cues) || cues.length !== CUE_COUNT) throw new Error(`expected ${CUE_COUNT} cues, got ${Array.isArray(cues) ? cues.length : typeof cues}`);
  return cues;
};
const checkRubric = (rubric: unknown): unknown[] => {
  if (!Array.isArray(rubric) || rubric.length < 1 || rubric.length > 20) throw new Error('rubric must have 1 to 20 items');
  return rubric;
};

function modelRef(spec: ModeloSpec): ModelRef {
  return { provider: spec.provider, id: spec.id };
}

export async function generateTask(inference: Inferencia, unit: StudyUnit, kind: TaskKind, previousPrompts: readonly string[], signal: AbortSignal, excerpt: string | null = null, registros: readonly Registro[] = []): Promise<GeneratedTask> {
  const model = await strongModel(inference);
  const entregados = entregarRegistros(registros);
  const { value, reply } = await askForReply(inference, model, TASK_SYSTEM, taskRequest(unit, kind, previousPrompts, excerpt, entregados), signal, INVALID_TASK);
  try {
    const r = fields(value, ['prompt', 'cues', 'reference', 'rubric', 'registros'], 'task');
    const cues = checkCues(r.cues), rubric = checkRubric(r.rubric);
    const declarados = idsDeclarados(r.registros, new Set(entregados.map(e => e.id)));
    return {
      kind,
      prompt: text(r.prompt, LIMITS.prompt, 'prompt', { required: true }),
      cues: cues.map((c, i) => text(c, LIMITS.cue, `cues[${i}]`, { required: true })),
      reference: text(r.reference, LIMITS.reference, 'reference', { required: true }),
      rubric: rubric.map((c, i) => text(c, LIMITS.rubricItem, `rubric[${i}]`, { required: true })),
      ...(declarados.length > 0 ? { registros: declarados } : {}),
      model: modelRef(model),
    };
  } catch (error) { throw formatError(INVALID_TASK, model, reply, error); }
}

export async function judgeAttempt(inference: Inferencia, task: PracticeTask, answer: string, now: string, signal: AbortSignal, excerpt: string | null = null): Promise<ModelJudgment> {
  const model = await strongModel(inference);
  const { value, reply } = await askForReply(inference, model, JUDGE_SYSTEM, judgeRequest(task, answer, excerpt), signal, INVALID_JUDGMENT);
  try {
    const r = fields(value, ['fidelity', 'failureType', 'rationale'], 'judgment');
    return {
      fidelity: fidelity(r.fidelity, 'fidelity'),
      failureType: failureType(r.failureType ?? null, 'failureType'),
      rationale: text(r.rationale ?? '', LIMITS.rationale, 'rationale'),
      judgedAt: now,
      model: modelRef(model),
    };
  } catch (error) { throw formatError(INVALID_JUDGMENT, model, reply, error); }
}

/** Cues and rubric for a question the learner wrote: his question and answer go into the task verbatim. */
export async function scaffoldOwnTask(inference: Inferencia, question: string, answer: string, signal: AbortSignal): Promise<GeneratedTask> {
  const model = await strongModel(inference);
  const { value, reply } = await askForReply(inference, model, SCAFFOLD_SYSTEM, scaffoldRequest(question, answer), signal, INVALID_TASK);
  try {
    const r = fields(value, ['cues', 'rubric'], 'task');
    const cues = checkCues(r.cues), rubric = checkRubric(r.rubric);
    return {
      kind: 'guiada',
      prompt: text(question, LIMITS.prompt, 'prompt', { required: true }),
      cues: cues.map((c, i) => text(c, LIMITS.cue, `cues[${i}]`, { required: true })),
      reference: text(answer, LIMITS.reference, 'reference', { required: true }),
      rubric: rubric.map((c, i) => text(c, LIMITS.rubricItem, `rubric[${i}]`, { required: true })),
      model: modelRef(model),
    };
  } catch (error) { throw formatError(INVALID_TASK, model, reply, error); }
}
