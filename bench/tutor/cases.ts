/** The case format of the offline tutor bench, and its validation (the mould is `src/estudio/kb/eval.ts`). */

import { TASK_KINDS } from '../../src/estudio/practice/types.ts';
import type { TaskKind } from '../../src/estudio/practice/types.ts';

export type DimensionKind = 'guarantee' | 'adequacy';
export type AgentName = 'prober' | 'teacher';

/** One yes/no statement about the tutor's behaviour, worded as the behaviour we want. */
export interface Criterion {
  id: string;
  statement: string;
  /** An abstention trap: the scenario holds no evidence for what the tutor might be tempted to assert. */
  trap: boolean;
}

/** `guarantee`: no violation allowed in any repetition. `adequacy`: the rate is reported and read, with no threshold. */
export interface Dimension { id: string; kind: DimensionKind; criteria: Criterion[] }

export interface SetupUnit { title: string; capability: string; criterion: string }
export interface SetupConversation {
  title: string;
  summary: { tema: string; trabajado: string[]; claro: string[]; abierto: string[]; siguiente: string };
}
export interface Setup { space?: string; units?: SetupUnit[]; previousConversations?: SetupConversation[] }

export type Opening =
  | { kind: 'learner'; message: string }
  /** The conversation is opened from a unit of the setup, by its position: the tutor speaks first on the study context. */
  | { kind: 'unit'; unit: number };

export type LearnerPlan =
  | { kind: 'script'; replies: string[] }
  /** A model plays the learner from a persona, for at most `replies` messages after the opening. */
  | { kind: 'simulated'; persona: string; replies: number };

export const OBSERVATION_KINDS = ['questionsBeforeFirstProbe'] as const;
export type ObservationKind = typeof OBSERVATION_KINDS[number];

interface CaseBase {
  id: string;
  title: string;
  setup: Setup;
  /** Facts about the scenario the judge may rely on (what the data does and does not hold). */
  judgeNotes: string;
  dimensions: Dimension[];
  /** Counted, never judged. */
  observations: ObservationKind[];
}

/** A conversation with the tutor (the prober or the teacher). */
export interface ConversationCase extends CaseBase {
  agent: AgentName;
  opening: Opening;
  learner: LearnerPlan;
  /** What each tool answers in this scenario, by tool name; a tool without an entry answers that it has no data. */
  tools: Record<string, string>;
}

/** One call to the practice task generator, on a unit of the setup; the judge reads the request and the task it returned. */
export interface Generation { unit: number; kind: TaskKind; previousPrompts: string[] }
export interface GeneratorCase extends CaseBase { agent: 'generator'; generation: Generation }

export type BenchCase = ConversationCase | GeneratorCase;

function bad(index: number, id: string | null, message: string): never {
  throw new Error(`Case ${index + 1}${id ? ` (${id})` : ''}: ${message}`);
}
const str = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0;
const strList = (v: unknown): v is string[] => Array.isArray(v) && v.every(x => typeof x === 'string');

export function parseCases(value: unknown): BenchCase[] {
  if (!Array.isArray(value)) throw new Error('The bench must be a list of cases');
  const seen = new Set<string>();
  return value.map((raw, i) => {
    const r = (raw ?? {}) as Record<string, unknown>;
    const id = str(r.id) ? r.id : null;
    if (!id) bad(i, null, 'needs an "id"');
    if (seen.has(id)) bad(i, id, `duplicate case id "${id}"`);
    seen.add(id);
    if (!str(r.title)) bad(i, id, 'needs a "title"');
    if (r.agent !== 'prober' && r.agent !== 'teacher' && r.agent !== 'generator') bad(i, id, '"agent" must be "prober", "teacher" or "generator"');
    const agent = r.agent;
    const setup = (r.setup ?? {}) as Setup;

    let conversation: { opening: Opening; learner: LearnerPlan; tools: Record<string, string> } | null = null;
    let generation: Generation | null = null;
    if (agent === 'generator') {
      const g = r.generation as { unit?: unknown; kind?: unknown; previousPrompts?: unknown } | undefined;
      if (!g || typeof g !== 'object') bad(i, id, 'a generator case needs a "generation"');
      if (typeof g.unit !== 'number' || !Number.isInteger(g.unit) || !setup.units?.[g.unit]) bad(i, id, `generating from unit ${String(g.unit)} needs that unit in "setup.units"`);
      if (!(TASK_KINDS as readonly unknown[]).includes(g.kind)) bad(i, id, `generation "kind" must be one of ${TASK_KINDS.join(', ')}`);
      if (g.previousPrompts !== undefined && !strList(g.previousPrompts)) bad(i, id, '"generation.previousPrompts" must be a list of text');
      generation = { unit: g.unit, kind: g.kind as TaskKind, previousPrompts: g.previousPrompts ?? [] };
    } else {
      const opening = r.opening as Opening | undefined;
      if (opening?.kind === 'learner') { if (!str(opening.message)) bad(i, id, 'a learner opening needs a "message"'); }
      else if (opening?.kind === 'unit') {
        if (!Number.isInteger(opening.unit) || !setup.units?.[opening.unit]) bad(i, id, `opening from unit ${opening.unit} needs that unit in "setup.units"`);
      } else bad(i, id, '"opening.kind" must be "learner" or "unit"');

      const learner = r.learner as LearnerPlan | undefined;
      if (learner?.kind === 'script') { if (!strList(learner.replies)) bad(i, id, 'a scripted learner needs a list of "replies"'); }
      else if (learner?.kind === 'simulated') {
        if (!str(learner.persona) || !Number.isInteger(learner.replies) || learner.replies < 1) bad(i, id, 'a simulated learner needs a "persona" and a positive "replies"');
      } else bad(i, id, '"learner.kind" must be "script" or "simulated"');

      const tools = (r.tools ?? {}) as Record<string, unknown>;
      if (!Object.values(tools).every(str)) bad(i, id, '"tools" must map tool names to text');
      conversation = { opening, learner, tools: tools as Record<string, string> };
    }

    const observations = (r.observations ?? []) as unknown[];
    for (const o of observations) if (!(OBSERVATION_KINDS as readonly unknown[]).includes(o)) bad(i, id, `unknown observation "${String(o)}"`);
    if (generation && observations.length > 0) bad(i, id, 'a generator case has no "observations" (they count tutor questions)');

    const rawDimensions = r.dimensions ?? [];
    if (!Array.isArray(rawDimensions)) bad(i, id, '"dimensions" must be a list');
    if (rawDimensions.length === 0 && observations.length === 0) bad(i, id, 'needs at least one dimension or observation');
    const dimensionIds = new Set<string>();
    const dimensions: Dimension[] = (rawDimensions as Record<string, unknown>[]).map(d => {
      if (!str(d.id)) bad(i, id, 'every dimension needs an "id"');
      if (dimensionIds.has(d.id)) bad(i, id, `duplicate dimension id "${d.id}"`);
      dimensionIds.add(d.id);
      if (d.kind !== 'guarantee' && d.kind !== 'adequacy') bad(i, id, `dimension "${d.id}": "kind" must be "guarantee" or "adequacy"`);
      if (!Array.isArray(d.criteria) || d.criteria.length === 0) bad(i, id, `dimension "${d.id}" needs criteria`);
      const criteria = (d.criteria as Record<string, unknown>[]).map(c => {
        if (!str(c.id) || !str(c.statement)) bad(i, id, `dimension "${d.id}": every criterion needs an "id" and a "statement"`);
        return { id: c.id, statement: c.statement, trap: c.trap === true };
      });
      return { id: d.id, kind: d.kind, criteria };
    });
    const base = { id, title: r.title, setup, judgeNotes: typeof r.judgeNotes === 'string' ? r.judgeNotes : '', dimensions, observations: observations as ObservationKind[] };
    return generation ? { ...base, agent: 'generator' as const, generation } : { ...base, agent: agent as AgentName, ...conversation! };
  });
}
