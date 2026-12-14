import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import type { Inferencia } from '../src/estudio/entorno.ts';
import { createPracticeService } from '../src/estudio/practice/service.ts';
import { tempStore, unit } from './estudio-study-fixtures.ts';

const TASK = { prompt: 'Explica la derivada.', cues: ['c1', 'c2', 'c3', 'c4', 'c5'], reference: 'REFERENCIA-SECRETA', rubric: ['Cociente', 'Límite'] };
const JUDGE = { fidelity: 2, failureType: 'precision', rationale: 'Falta el límite.' };

function fixture(t: TestContext, { judge = JSON.stringify(JUDGE) as string | null, throwJudge = false, task = JSON.stringify(TASK) } = {}) {
  const store = tempStore(t);
  let clock = Date.UTC(2026, 10, 11, 9);
  let n = 0;
  const calls: string[] = [];
  const state = { judge };
  const events: { evento: string; datos: Record<string, unknown> }[] = [];
  const inference = {
    async catalog() { return { slots: { strong: { model: { provider: 'p', id: 'm' } } } }; },
    async complete(request: { context: { systemPrompt: string } }) {
      const isJudge = request.context.systemPrompt.includes('contraste');
      calls.push(isJudge ? 'judge' : 'task');
      if (isJudge && throwJudge) throw new Error('network down');
      if (isJudge && state.judge === null) return { role: 'assistant', stopReason: 'error', errorMessage: 'caído', content: [] };
      return { role: 'assistant', stopReason: 'stop', content: [{ type: 'text', text: isJudge ? state.judge : task }] };
    },
  } as unknown as Inferencia;
  const service = createPracticeService(store, {
    inference, now: () => new Date(clock += 60_000).toISOString(), newId: () => `id${++n}`, timeZone: 'Europe/Madrid', signal: new AbortController().signal,
    registrarEvento: (evento, datos) => { events.push({ evento, datos }); },
  });
  store.saveUnit(unit({ id: 'u1', createdAt: '2026-11-10T09:00:00.000Z', origin: { kind: 'sondeo', chatId: 'chat-1' } }), null);
  return { store, service, calls, events, state, advance: (ms: number) => { clock += ms; } };
}

test('a full attempt: start, cue, answer, freeze with contrast, self-grade', async t => {
  const f = fixture(t);
  assert.deepEqual(f.service.today().queue.map(q => [q.unitId, q.nextTaskKind]), [['u1', 'libre']]);
  const started = await f.service.start({ unitId: 'u1', confidence: 70 });
  assert.equal(JSON.stringify(started).includes('REFERENCIA-SECRETA'), false);
  const attemptId = started.attempt.id;
  assert.deepEqual(f.service.cue({ attemptId }).cues, ['c1']);
  f.service.saveAnswer({ attemptId, answer: 'cociente incremental' });
  const frozen = await f.service.freeze({ attemptId });
  assert.equal(frozen.reference, 'REFERENCIA-SECRETA');
  assert.equal(frozen.attempt.judgments[0]?.failureType, 'precision');
  const graded = f.service.grade({ attemptId, fidelity: 2, failureType: 'precision' });
  assert.equal(graded.attempt.status, 'graded');
  assert.equal(f.store.getExposures('u1')?.instants.length, 1);
  assert.deepEqual(f.calls, ['task', 'judge']);
  assert.deepEqual(f.service.today().queue, []);
});

test('starting again while an attempt is unfinished resumes it instead of generating a new task', async t => {
  const f = fixture(t);
  const first = await f.service.start({ unitId: 'u1', confidence: 50 });
  const again = await f.service.start({ unitId: 'u1', confidence: 90 });
  assert.equal(again.attempt.id, first.attempt.id);
  assert.deepEqual(f.calls, ['task']);
  assert.deepEqual(f.service.today().open.map(o => o.attempt.id), [first.attempt.id]);
  assert.deepEqual(f.service.today().queue, []);
});

test('a failed contrast leaves the attempt frozen and gradable, without contrast, and logs why', async t => {
  const f = fixture(t, { judge: null });
  const { attempt } = await f.service.start({ unitId: 'u1', confidence: 50 });
  const frozen = await f.service.freeze({ attemptId: attempt.id });
  assert.equal(frozen.attempt.status, 'frozen');
  assert.deepEqual(frozen.attempt.judgments, []);
  const fallo = f.events.find(e => e.evento === 'estudio-contraste-fallido');
  assert.deepEqual({ motivo: fallo?.datos.motivo, modelo: fallo?.datos.modelo, causa: fallo?.datos.causa }, { motivo: 'caído', modelo: 'm', causa: 'provider' });
  assert.equal(f.service.grade({ attemptId: attempt.id, fidelity: 1, failureType: null }).attempt.status, 'graded');
});

test('opening the source freezes the attempt as not recalled and goes to the contrast', async t => {
  const f = fixture(t);
  const { attempt } = await f.service.start({ unitId: 'u1', confidence: 50 });
  const result = await f.service.openSource({ attemptId: attempt.id });
  assert.equal(result.attempt.status, 'frozen');
  assert.equal(result.attempt.cueLevelAtFreeze, 6);
  assert.equal(result.reference, 'REFERENCIA-SECRETA');
  assert.equal(f.store.getExposures('u1')?.instants.length, 1);
  assert.throws(() => f.service.abandon({ attemptId: attempt.id }), /frozen/);
});

test('a native session turn exposes the units that came from that chat', t => {
  const f = fixture(t);
  assert.equal(f.service.recordSessionExposure('chat-1'), 1);
  assert.equal(f.service.recordSessionExposure('other'), 0);
  assert.equal(f.store.getExposures('u1')?.instants.length, 1);
});

test('inputs are validated and unknown attempts or inactive units are refused', async t => {
  const f = fixture(t);
  await assert.rejects(f.service.start({ unitId: 'u1', confidence: 101 }), /confidence/);
  await assert.rejects(f.service.start({ unitId: 'nope', confidence: 5 }), /does not exist/);
  assert.throws(() => f.service.cue({ attemptId: 'nope' }), /does not exist/);
  assert.throws(() => f.service.grade({ attemptId: 'x', fidelity: 2, extra: 1 }), /not allowed/);
});

test('a judge that throws a plain error still leaves a frozen, gradable attempt', async t => {
  const f = fixture(t, { throwJudge: true });
  const { attempt } = await f.service.start({ unitId: 'u1', confidence: 50 });
  const frozen = await f.service.freeze({ attemptId: attempt.id });
  assert.equal(frozen.attempt.status, 'frozen');
  assert.equal(f.events.find(e => e.evento === 'estudio-contraste-fallido')?.datos.motivo, 'network down');
});

test('a malformed task from the model writes neither a task nor an attempt', async t => {
  const f = fixture(t, { task: '{"prompt": "x"' });
  await assert.rejects(f.service.start({ unitId: 'u1', confidence: 50 }), /tarea válida/);
  assert.deepEqual(f.store.listTasks(), []);
  assert.deepEqual(f.store.listAttempts(), []);
});

test('a task reply that cannot be used leaves its reason and the start of the reply in the log', async t => {
  const long = 'sin json '.repeat(400);
  for (const [task, causa, motivo] of [
    [long, 'no-json', 'the reply has no readable JSON object'],
    [JSON.stringify({ ...TASK, cues: ['1', '2'] }), 'format', 'the reply does not match the task format: expected 5 cues, got 2'],
  ] as const) {
    const f = fixture(t, { task });
    await assert.rejects(f.service.start({ unitId: 'u1', confidence: 50 }), /no devolvió una tarea válida/);
    assert.equal(f.events.length, 1);
    const { evento, datos } = f.events[0]!;
    assert.equal(evento, 'estudio-modelo-invalido');
    assert.deepEqual({ operacion: datos.operacion, modelo: datos.modelo, causa: datos.causa, motivo: datos.motivo }, { operacion: 'generar-tarea', modelo: 'm', causa, motivo });
    assert.equal(datos.extracto, task.slice(0, 2000));
  }
});

test('a judgment that cannot be used is logged with its operation when the attempt is frozen', async t => {
  const f = fixture(t, { judge: 'ni una llave' });
  const { attempt } = await f.service.start({ unitId: 'u1', confidence: 50 });
  await f.service.freeze({ attemptId: attempt.id });
  assert.deepEqual(f.events.map(e => [e.evento, e.datos.operacion, e.datos.causa]), [['estudio-modelo-invalido', 'contrastar', 'no-json'], ['estudio-contraste-fallido', undefined, 'no-json']]);
  assert.equal(f.events[1]?.datos.motivo, 'the reply has no readable JSON object');
});

test('the own-question scaffold is logged under its own operation', async t => {
  const f = fixture(t);
  await assert.rejects(f.service.startOwn({ unitId: 'u1', confidence: 50, question: 'P', answer: 'R' }), /no devolvió una tarea válida/);
  assert.deepEqual(f.events.map(e => [e.evento, e.datos.operacion, e.datos.causa]), [['estudio-modelo-invalido', 'andamiar-tarea', 'format']]);
});

test('asking again for the contrast stores it on a frozen attempt that has none', async t => {
  const f = fixture(t, { judge: null });
  const { attempt } = await f.service.start({ unitId: 'u1', confidence: 50 });
  await f.service.freeze({ attemptId: attempt.id });
  f.state.judge = JSON.stringify(JUDGE);
  const asked = await f.service.askContrast({ attemptId: attempt.id });
  assert.equal(asked.attempt.status, 'frozen');
  assert.equal(asked.attempt.judgments[0]?.failureType, 'precision');
  assert.equal(f.store.getAttempt(attempt.id)?.judgments.length, 1);
  assert.deepEqual(f.calls, ['task', 'judge', 'judge']);
  await assert.rejects(f.service.askContrast({ attemptId: attempt.id }), /already has one/);
});

test('a contrast that fails again changes nothing and says why', async t => {
  const f = fixture(t, { judge: null });
  const { attempt } = await f.service.start({ unitId: 'u1', confidence: 50 });
  await f.service.freeze({ attemptId: attempt.id });
  const before = f.store.getAttempt(attempt.id);
  await assert.rejects(f.service.askContrast({ attemptId: attempt.id }), /no devolvió un contraste válido: caído/);
  assert.deepEqual(f.store.getAttempt(attempt.id), before);
});

test('the contrast is only asked for a frozen attempt without one and not graded', async t => {
  const f = fixture(t);
  const { attempt } = await f.service.start({ unitId: 'u1', confidence: 50 });
  await assert.rejects(f.service.askContrast({ attemptId: attempt.id }), /open/, 'still open');
  f.state.judge = null as never;
  await f.service.freeze({ attemptId: attempt.id });
  f.service.grade({ attemptId: attempt.id, fidelity: 1, failureType: null });
  await assert.rejects(f.service.askContrast({ attemptId: attempt.id }), /graded/, 'already graded');
  await assert.rejects(f.service.askContrast({ attemptId: 'nope' }), /does not exist/);
  await assert.rejects(f.service.askContrast({}), /attemptId/);
});
