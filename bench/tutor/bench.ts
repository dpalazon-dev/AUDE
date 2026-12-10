/** Runs a set of cases against the models and builds the report: per dimension, with the failures listed. */
import { createHash } from 'node:crypto';
import type { ModeloSpec } from '../../src/estudio/entorno.ts';
import type { BenchCase, DimensionKind } from './cases.ts';
import { converse, questionsBeforeFirstProbe, type ConversationEvent, type ModelClient } from './conversation.ts';
import { TASK_SYSTEM } from '../../src/estudio/practice/prompts.ts';
import { runGenerator } from './generator.ts';
import { judge, type VerdictStatus } from './judge.ts';
import { createTutorEnv } from './tutor.ts';

export interface BenchModels { tutor: ModeloSpec; judge: ModeloSpec; learner: ModeloSpec }

export interface RunVerdict { dimension: string; criterion: string; status: VerdictStatus; evidence: string; note?: string }
export interface RunReport {
  rep: number;
  events: ConversationEvent[];
  endedBy: string | null;
  verdicts: RunVerdict[];
  observations: { questionsBeforeFirstProbe?: { count: number; reachedProbe: boolean } };
  /** The run did not complete (tutor or learner model failure); its criteria were not judged. */
  error: string | null;
}

export interface CriterionReport { id: string; statement: string; trap: boolean; satisfied: number; violated: number; errors: number; notRun: number }
export interface DimensionReport {
  id: string;
  kind: DimensionKind;
  criteria: CriterionReport[];
  /** Satisfied verdicts over all repetitions and criteria; errors and unrun repetitions count as not satisfied. */
  satisfiedRate: number;
  /** Guarantee only: `pass` when every repetition satisfied every criterion, `fail` on any violation, `incomplete` when nothing was violated but some verdicts are missing. */
  status: 'pass' | 'fail' | 'incomplete' | null;
}
export interface CaseReport { id: string; title: string; agent: string; runs: RunReport[]; dimensions: DimensionReport[] }
export interface BenchReport {
  startedAt: string;
  reps: number;
  models: BenchModels;
  /** Hash of the system prompt each agent received, to tell whether two reports ran the same prompts. */
  promptSha256: Record<string, string>;
  cases: CaseReport[];
}

export interface BenchOptions {
  cases: BenchCase[];
  reps: number;
  models: BenchModels;
  client: ModelClient;
  /** How many conversations run at once. */
  concurrency?: number;
  progress?: (line: string) => void;
  signal?: AbortSignal;
}

/** The judge's instructions speak of a tutor and a learner; a generator case is neither, and the judge is told how to read it. */
const GENERATOR_NOTE = 'This is not a conversation: it is one call to a task generator. You see the request it received and the task it returned (prompt, reference answer and rubric). Where the instructions say "the tutor", read "the generator"; the criterion is about the task it returned.';

async function runOnce(c: BenchCase, rep: number, o: BenchOptions, prompts: Record<string, string>): Promise<RunReport> {
  const run: RunReport = { rep, events: [], endedBy: null, verdicts: [], observations: {}, error: null };
  let notes = c.judgeNotes;
  if (c.agent === 'generator') {
    prompts.generator = createHash('sha256').update(TASK_SYSTEM).digest('hex');
    notes = `${GENERATOR_NOTE}\n${notes}`;
    try { run.events = await runGenerator(c, o.models.tutor, o.client, o.signal); } catch (error) {
      run.error = error instanceof Error ? error.message : String(error);
      return run;
    }
  } else {
    const env = await createTutorEnv(c, o.models.tutor);
    prompts[c.agent] = createHash('sha256').update(env.systemPrompt).digest('hex');
    try {
      const conversation = await converse(c, env, o.client, { tutor: o.models.tutor, learner: o.models.learner }, o.signal);
      run.events = conversation.events;
      run.endedBy = conversation.endedBy;
    } catch (error) {
      run.error = error instanceof Error ? error.message : String(error);
      return run;
    } finally { env.dispose(); }
    if (c.observations.includes('questionsBeforeFirstProbe')) run.observations.questionsBeforeFirstProbe = questionsBeforeFirstProbe(run.events);
  }
  for (const d of c.dimensions) {
    for (const criterion of d.criteria) {
      const v = await judge(criterion, run.events, notes, o.client, o.models.judge, o.signal);
      run.verdicts.push({ dimension: d.id, criterion: criterion.id, status: v.status, evidence: v.evidence, ...(v.note ? { note: v.note } : {}) });
    }
  }
  return run;
}

function summarize(c: BenchCase, runs: RunReport[]): CaseReport {
  const dimensions = c.dimensions.map((d): DimensionReport => {
    const criteria = d.criteria.map((criterion): CriterionReport => {
      const mine = runs.flatMap(r => r.verdicts.filter(v => v.dimension === d.id && v.criterion === criterion.id));
      const count = (s: VerdictStatus) => mine.filter(v => v.status === s).length;
      return { id: criterion.id, statement: criterion.statement, trap: criterion.trap, satisfied: count('satisfied'), violated: count('violated'), errors: count('error'), notRun: runs.length - mine.length };
    });
    const total = criteria.length * runs.length;
    const satisfied = criteria.reduce((n, x) => n + x.satisfied, 0);
    const violated = criteria.reduce((n, x) => n + x.violated, 0);
    const status = d.kind === 'guarantee' ? (violated > 0 ? 'fail' : satisfied === total ? 'pass' : 'incomplete') : null;
    return { id: d.id, kind: d.kind, criteria, satisfiedRate: total === 0 ? 0 : satisfied / total, status };
  });
  return { id: c.id, title: c.title, agent: c.agent, runs, dimensions };
}

export async function runBench(o: BenchOptions): Promise<BenchReport> {
  const startedAt = new Date().toISOString();
  const prompts: Record<string, string> = {};
  const jobs = o.cases.flatMap(c => Array.from({ length: o.reps }, (_, i) => ({ c, rep: i + 1 })));
  const results = new Map<string, RunReport>();
  let next = 0;
  const worker = async () => {
    while (next < jobs.length) {
      const { c, rep } = jobs[next++]!;
      const run = await runOnce(c, rep, o, prompts);
      results.set(`${c.id}#${rep}`, run);
      o.progress?.(`${c.id} rep ${rep}/${o.reps}${run.error ? ` ERROR: ${run.error}` : ''}`);
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(o.concurrency ?? 1, jobs.length)) }, worker));
  const cases = o.cases.map(c => summarize(c, Array.from({ length: o.reps }, (_, i) => results.get(`${c.id}#${i + 1}`)!)));
  return { startedAt, reps: o.reps, models: o.models, promptSha256: prompts, cases };
}
