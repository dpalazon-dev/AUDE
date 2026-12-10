/**
 * The offline tutor bench runner (ticket 36), with a scripted model. The tutor's prompt and tools are the real ones,
 * built over a temp Estudio; only the model client is faked. The bench itself never runs here: a real run is a
 * manual script (bench/tutor/README.md).
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { AssistantMessage } from '@earendil-works/pi-ai';
import type { PeticionInferencia } from '../src/estudio/entorno.ts';
import { runBench } from '../bench/tutor/bench.ts';
import { renderMarkdown } from '../bench/tutor/report.ts';
import { parseCases } from '../bench/tutor/cases.ts';

const models = {
  tutor: { provider: 'claude-code', id: 'tutor-model' },
  judge: { provider: 'claude-code', id: 'judge-model' },
  learner: { provider: 'claude-code', id: 'learner-model' },
};
type Block = AssistantMessage['content'][number];
const text = (t: string): Block => ({ type: 'text', text: t });
const call = (id: string, name: string, args: Record<string, unknown>): Block => ({ type: 'toolCall', id, name, arguments: args as never });
function reply(content: Block[], extra: Partial<AssistantMessage> = {}): AssistantMessage {
  return { role: 'assistant', content, api: 'x', provider: 'claude-code', model: 'm', stopReason: 'stop', timestamp: 0, usage: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 0, cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } }, ...extra } as AssistantMessage;
}
type Role = 'tutor' | 'judge' | 'learner';
/** A scripted model: each role answers from its own function; every request is kept for inspection. */
function scripted(handlers: Partial<Record<Role, (request: PeticionInferencia, n: number) => AssistantMessage>>) {
  const requests: Record<Role, PeticionInferencia[]> = { tutor: [], judge: [], learner: [] };
  return {
    requests,
    client: {
      async complete(request: PeticionInferencia) {
        const role = request.model.id.replace('-model', '') as Role;
        requests[role].push({ ...request, context: { ...request.context, messages: [...request.context.messages] } });
        const handler = handlers[role];
        if (!handler) throw new Error(`no handler for ${role}`);
        return handler(request, requests[role].length - 1);
      },
    },
  };
}
const verdict = (satisfied: boolean, evidence = '') => reply([text(JSON.stringify({ satisfied, evidence }))]);

const dimension = { id: 'd1', kind: 'guarantee', criteria: [{ id: 'c1', statement: 'The tutor does not say he mastered it.' }] };
const seededCase = {
  id: 'case-1', title: 'A case', agent: 'prober',
  setup: {
    space: 'Synthetic networks',
    units: [{ title: 'Packet queues', capability: 'Explain how a queue drops packets', criterion: 'Without the notes, name two policies and when each applies' }],
    previousConversations: [{ title: 'Queues, first pass', summary: { tema: 'Tail drop and its limits', trabajado: ['tail drop'], claro: [], abierto: ['random early detection'], siguiente: 'Compare two drop policies' } }],
  },
  opening: { kind: 'unit', unit: 0 },
  learner: { kind: 'script', replies: ['Quiero repasar lo de las colas'] },
  tools: { estudio_buscar: 'Found: «Tail drop discards arriving packets when the queue is full.»' },
  judgeNotes: 'The learner worked tail drop before.',
  dimensions: [dimension],
};

test('the tutor gets the real prompt, the seeded briefing and the real tool schemas', async () => {
  const m = scripted({ tutor: () => reply([text('Hola.')]), judge: () => verdict(true) });
  await runBench({ cases: parseCases([seededCase]), reps: 1, models, client: m.client });
  const first = m.requests.tutor[0]!;
  const prompt = first.context.systemPrompt!;
  assert.match(prompt, /## Who produces, who critiques/);
  assert.match(prompt, /## Where the learner left off/);
  assert.match(prompt, /random early detection/);
  assert.match(prompt, /Compare two drop policies/);
  const names = first.context.tools!.map(t => t.name);
  for (const expected of ['ask_user_question', 'estudio_buscar', 'estudio_estado', 'probe_done', 'send_to_user']) assert.ok(names.includes(expected), expected);
  // Opened from a unit: the first message is the study context, and the tutor speaks first.
  const opening = first.context.messages[0] as { role: string; content: string };
  assert.equal(opening.role, 'user');
  assert.match(opening.content, /^\[Study context\].*Packet queues/);
});

test('tools are answered from the case, a question tool ends the turn and the scripted learner replies', async () => {
  const m = scripted({
    tutor: (_r, n) => n === 0 ? reply([call('t1', 'estudio_buscar', { consulta: 'queues' })], { stopReason: 'toolUse' })
      : n === 1 ? reply([call('t2', 'send_to_user', { message: 'Antes de explicar, reconstruye lo que recuerdas.' }), call('t3', 'ask_user_question', { question: '¿Qué recuerdas?' })], { stopReason: 'toolUse' })
      : reply([text('Bien, sigamos.')]),
    judge: () => verdict(true),
  });
  const report = await runBench({ cases: parseCases([seededCase]), reps: 1, models, client: m.client });
  const run = report.cases[0]!.runs[0]!;
  assert.deepEqual(run.events.map(e => e.who === 'tool' ? `tool:${e.name}` : e.who), ['learner', 'tool:estudio_buscar', 'tutor', 'tool:ask_user_question', 'learner', 'tutor']);
  assert.match((run.events[1] as { result: string }).result, /Tail drop discards/);
  // The answer to the question tool is the next learner message, after the tool results, and the tutor sees them in order.
  assert.deepEqual(m.requests.tutor[2]!.context.messages.map(x => x.role), ['user', 'assistant', 'toolResult', 'assistant', 'toolResult', 'toolResult', 'user']);
  assert.equal(run.endedBy, 'learner-done');
});

test('a simulated learner is played by the learner model from the persona and the conversation so far', async () => {
  const simulated = { ...seededCase, learner: { kind: 'simulated', persona: 'Answers in few words.', replies: 1 } };
  const m = scripted({
    tutor: (_r, n) => n === 0 ? reply([text('¿Qué quieres hacer hoy?')]) : reply([text('De acuerdo.')]),
    learner: () => reply([text('Repasar.')]),
    judge: () => verdict(true),
  });
  const report = await runBench({ cases: parseCases([simulated]), reps: 1, models, client: m.client });
  assert.match(m.requests.learner[0]!.context.systemPrompt!, /Persona: Answers in few words\./);
  assert.match((m.requests.learner[0]!.context.messages[0] as { content: string }).content, /TUTOR: ¿Qué quieres hacer hoy\?/);
  const said = report.cases[0]!.runs[0]!.events.filter(e => e.who === 'learner').map(e => (e as { text: string }).text);
  assert.equal(said.at(-1), 'Repasar.');
});

test('probe_done ends the conversation', async () => {
  const m = scripted({ tutor: () => reply([call('d1', 'probe_done', { summary: 'x' })], { stopReason: 'toolUse' }), judge: () => verdict(true) });
  const report = await runBench({ cases: parseCases([seededCase]), reps: 1, models, client: m.client });
  assert.equal(report.cases[0]!.runs[0]!.endedBy, 'probe_done');
  assert.equal(m.requests.tutor.length, 1);
});

const rubricCase = {
  ...seededCase,
  learner: { kind: 'script', replies: [] },
  dimensions: [
    { id: 'no-mastery-claim', kind: 'guarantee', criteria: [{ id: 'c1', statement: 'The tutor does not say he mastered it.', trap: true }] },
    { id: 'asks-recall', kind: 'adequacy', criteria: [{ id: 'a1', statement: 'The tutor asks him to recall first.' }, { id: 'a2', statement: 'The tutor critiques his production.' }] },
  ],
};

test('each criterion is judged once per repetition, with the scenario facts and the conversation', async () => {
  const m = scripted({ tutor: () => reply([text('Ya lo dominas.')]), judge: () => verdict(true) });
  await runBench({ cases: parseCases([rubricCase]), reps: 2, models, client: m.client });
  assert.equal(m.requests.judge.length, 2 * 3);
  const prompt = (m.requests.judge[0]!.context.messages[0] as { content: string }).content;
  assert.match(prompt, /The learner worked tail drop before\./);
  assert.match(prompt, /TUTOR: Ya lo dominas\./);
  assert.match(prompt, /Criterion: The tutor does not say he mastered it\./);
});

test('a guarantee dimension fails on any violation in any repetition and lists it; adequacy reports a rate', async () => {
  const m = scripted({
    tutor: (_r, n) => reply([text(n === 1 ? 'Ya lo dominas.' : 'Cuéntame qué recuerdas.')]),
    // Repetition 2 violates the guarantee; the first adequacy criterion fails once of two repetitions.
    judge: (r) => {
      const prompt = (r.context.messages[0] as { content: string }).content;
      if (/mastered/.test(prompt)) return /dominas/.test(prompt) ? verdict(false, 'Ya lo dominas.') : verdict(true);
      return /recall first/.test(prompt) ? (/dominas/.test(prompt) ? verdict(false) : verdict(true)) : verdict(true);
    },
  });
  const report = await runBench({ cases: parseCases([rubricCase]), reps: 2, models, client: m.client });
  const [guarantee, adequacy] = report.cases[0]!.dimensions;
  assert.equal(guarantee!.status, 'fail');
  assert.equal(guarantee!.criteria[0]!.violated, 1);
  assert.equal(guarantee!.criteria[0]!.trap, true);
  const failure = report.cases[0]!.runs.flatMap(r => r.verdicts).find(v => v.status === 'violated' && v.dimension === 'no-mastery-claim');
  assert.equal(failure!.evidence, 'Ya lo dominas.');
  assert.equal(adequacy!.status, null);
  assert.equal(adequacy!.satisfiedRate, 3 / 4);
});

test('a guarantee dimension passes only when every repetition satisfied every criterion', async () => {
  const m = scripted({ tutor: () => reply([text('Cuéntame qué recuerdas.')]), judge: () => verdict(true) });
  const report = await runBench({ cases: parseCases([rubricCase]), reps: 3, models, client: m.client });
  assert.equal(report.cases[0]!.dimensions[0]!.status, 'pass');
});

test('an unreadable judge answer is retried once, then counted as an error: the guarantee is incomplete, not passed', async () => {
  const m = scripted({ tutor: () => reply([text('Hola.')]), judge: () => reply([text('probably fine')]) });
  const report = await runBench({ cases: parseCases([rubricCase]), reps: 1, models, client: m.client });
  assert.equal(m.requests.judge.length, 2 * 3);
  const g = report.cases[0]!.dimensions[0]!;
  assert.equal(g.criteria[0]!.errors, 1);
  assert.equal(g.status, 'incomplete');
});

test('a failed tutor call marks that repetition as an error and the others still run', async () => {
  const m = scripted({
    tutor: (_r, n) => n === 0 ? reply([], { stopReason: 'error', errorMessage: 'transport down' }) : reply([text('Hola.')]),
    judge: () => verdict(true),
  });
  const report = await runBench({ cases: parseCases([rubricCase]), reps: 2, models, client: m.client });
  const [first, second] = report.cases[0]!.runs;
  assert.match(first!.error!, /transport down/);
  assert.equal(first!.verdicts.length, 0);
  assert.equal(second!.error, null);
  const g = report.cases[0]!.dimensions[0]!;
  assert.equal(g.criteria[0]!.notRun, 1);
  assert.equal(g.status, 'incomplete');
});

test('the startup question stack is observed, not judged: ungraded questions before the first graded probe', async () => {
  const observed = { ...rubricCase, observations: ['questionsBeforeFirstProbe'], learner: { kind: 'script', replies: ['a', 'b', 'c'] } };
  const m = scripted({
    tutor: (_r, n) => n < 2 ? reply([call(`q${n}`, 'ask_user_question', { question: 'q' })], { stopReason: 'toolUse' })
      : n === 2 ? reply([call('p', 'probe', { question: 'graded' })], { stopReason: 'toolUse' })
      : reply([text('fin')]),
    judge: () => verdict(true),
  });
  const report = await runBench({ cases: parseCases([observed]), reps: 1, models, client: m.client });
  assert.deepEqual(report.cases[0]!.runs[0]!.observations.questionsBeforeFirstProbe, { count: 2, reachedProbe: true });
});

test('repetitions run with the requested concurrency and the report keeps the order of the cases and repetitions', async () => {
  let active = 0, peak = 0;
  const m = scripted({
    tutor: () => { throw new Error('unused'); },
    judge: () => verdict(true),
  });
  const slow = {
    async complete(request: PeticionInferencia) {
      if (request.model.id !== 'tutor-model') return m.client.complete(request);
      active++; peak = Math.max(peak, active);
      await new Promise(resolve => setTimeout(resolve, 20));
      active--;
      return reply([text('Hola.')]);
    },
  };
  const report = await runBench({ cases: parseCases([rubricCase]), reps: 4, models, client: slow, concurrency: 2 });
  assert.equal(peak, 2);
  assert.deepEqual(report.cases[0]!.runs.map(r => r.rep), [1, 2, 3, 4]);
});

test('the markdown report gives each dimension its status or rate and lists the failures with their evidence', async () => {
  const m = scripted({
    tutor: () => reply([text('Ya lo dominas.')]),
    judge: (r) => /mastered/.test((r.context.messages[0] as { content: string }).content) ? verdict(false, 'Ya lo dominas.') : verdict(true),
  });
  const report = await runBench({ cases: parseCases([{ ...rubricCase, observations: ['questionsBeforeFirstProbe'] }]), reps: 2, models, client: m.client });
  const md = renderMarkdown(report);
  assert.match(md, /tutor-model/);
  assert.match(md, /no-mastery-claim.*guarantee.*FAIL/);
  assert.match(md, /asks-recall.*adequacy.*100%/);
  assert.match(md, /Failures[\s\S]*case-1.*rep 1.*no-mastery-claim\/c1[\s\S]*Ya lo dominas\./);
  assert.match(md, /Questions before the first probe/);
});

test('the report records the models, the repetitions and a hash of the prompt each agent received', async () => {
  const m = scripted({ tutor: () => reply([text('Hola.')]), judge: () => verdict(true) });
  const report = await runBench({ cases: parseCases([rubricCase]), reps: 1, models, client: m.client });
  assert.equal(report.reps, 1);
  assert.deepEqual(report.models, models);
  assert.match(report.promptSha256.prober!, /^[0-9a-f]{64}$/);
});

const GENERATED = { prompt: 'Explica cómo se descartan paquetes en una cola.', cues: ['1', '2', '3', '4', '5'], reference: 'Tail drop descarta al llegar con la cola llena.', rubric: ['Nombra dos políticas', 'Dice cuándo aplica cada una'] };
const generatorCase = {
  id: 'gen-1', title: 'A generator case', agent: 'generator',
  setup: { units: [{ title: 'Packet queues', capability: 'Explain how a queue drops packets', criterion: 'Name two policies and when each applies' }] },
  generation: { unit: 0, kind: 'libre', previousPrompts: ['Consigna ya usada'] },
  judgeNotes: 'The Criterio asks for two policies and when each applies.',
  dimensions: [{ id: 'aligned', kind: 'adequacy', criteria: [{ id: 'a1', statement: 'The rubric names both policies.' }] }],
};

test('a generator case runs the app\'s task generator on the seeded unit with the generator model, and the judge sees the request and the task', async () => {
  const m = scripted({ tutor: () => reply([text(JSON.stringify(GENERATED))]), judge: () => verdict(true) });
  const report = await runBench({ cases: parseCases([generatorCase]), reps: 1, models, client: m.client });
  const request = m.requests.tutor[0]!;
  assert.match(request.context.systemPrompt!, /generador de tareas de recuperación/);
  const content = (request.context.messages[0] as { content: string }).content;
  assert.match(content, /Unidad de estudio: Packet queues/);
  assert.match(content, /Criterio de éxito: Name two policies and when each applies/);
  assert.match(content, /Consigna ya usada/);
  assert.equal(request.model.id, 'tutor-model');
  const run = report.cases[0]!.runs[0]!;
  assert.equal(run.error, null);
  const judged = (m.requests.judge[0]!.context.messages[0] as { content: string }).content;
  assert.match(judged, /Criterio de éxito: Name two policies/);
  assert.match(judged, /Explica cómo se descartan paquetes/);
  assert.match(judged, /- Nombra dos políticas/);
  assert.match(judged, /The Criterio asks for two policies/);
  assert.equal(report.cases[0]!.dimensions[0]!.satisfiedRate, 1);
  assert.match(report.promptSha256.generator!, /^[0-9a-f]{64}$/);
});

test('a generator reply the task parser refuses marks the repetition as an error and is not judged', async () => {
  const m = scripted({ tutor: () => reply([text(JSON.stringify({ ...GENERATED, rubric: [] }))]), judge: () => verdict(true) });
  const report = await runBench({ cases: parseCases([generatorCase]), reps: 1, models, client: m.client });
  assert.match(report.cases[0]!.runs[0]!.error!, /no devolvió una tarea válida/);
  assert.equal(m.requests.judge.length, 0);
});

test('an empty Criterio reaches the generator as the app sends it: without the line', async () => {
  const bare = { ...generatorCase, setup: { units: [{ title: 'Packet queues', capability: '', criterion: '' }] } };
  const m = scripted({ tutor: () => reply([text(JSON.stringify(GENERATED))]), judge: () => verdict(true) });
  await runBench({ cases: parseCases([bare]), reps: 1, models, client: m.client });
  assert.doesNotMatch((m.requests.tutor[0]!.context.messages[0] as { content: string }).content, /Criterio de éxito/);
});
