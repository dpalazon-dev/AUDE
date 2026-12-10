import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import type { Inferencia, Aprendizaje } from '../src/estudio/entorno.ts';
import { buildIndex, search } from '../src/estudio/kb/search.ts';
import { BRIEFING_MAX, composeBriefing } from '../src/estudio/sessions/briefing.ts';
import { CATCH_UP_MAX, createSessionService, IDLE_MS } from '../src/estudio/sessions/service.ts';
import { clip, transcriptText } from '../src/estudio/sessions/transcript.ts';
import type { ChatRecord } from '../src/estudio/probe.ts';
import { answerHash } from '../src/estudio/practice/schema.ts';
import { plan, tema, tempStore, unit } from './estudio-study-fixtures.ts';
import type { StudyArea } from '../src/estudio/study/types.ts';
import { nombreEstudiante } from '../src/estudio/identidad.ts';

const NOW = '2026-11-11T12:00:00.000Z';
const LONG = 'Hablamos de la red de desviación de grafos y de cómo aprende la estructura entre sensores. '.repeat(6);
const SUMMARY = { tema: 'ModeloA y su grafo aprendido', trabajado: ['Atención entre sensores'], claro: ['Explica el top-k'], abierto: ['Por qué el umbral es fijo'], siguiente: 'Comparar con ModeloB' };

function chat(id: string, updatedAt: string, extra: unknown[] = [], text = LONG): ChatRecord {
  return {
    id, title: `Charla ${id}`, createdAt: updatedAt, updatedAt, kind: 'teach',
    messages: [
      { id: 'm1', role: 'user', content: text, timestamp: 1 },
      { id: 'm2', role: 'assistant', content: [{ type: 'thinking', thinking: 'secreto' }, { type: 'text', text: 'Respuesta del tutor.' }], stopReason: 'stop', timestamp: 2 },
      { id: 'm3', role: 'assistant', content: [{ type: 'text', text: 'Turno fallido' }], stopReason: 'error', timestamp: 3 },
      ...extra,
    ],
  } as unknown as ChatRecord;
}

function setup(t: TestContext, options: { chats?: ChatRecord[]; cheap?: boolean; reply?: string; error?: string; area?: () => StudyArea | null } = {}) {
  const store = tempStore(t);
  const chats = new Map((options.chats ?? []).map(c => [c.id, c]));
  const requests: { purpose: string; model: { id: string } }[] = [];
  const learning = {
    listSessions: () => [...chats.values()].map(c => ({ id: c.id, title: c.title, createdAt: c.createdAt, updatedAt: c.updatedAt, kind: 'teach', messageCount: c.messages.length, busy: false })),
    getSession: (id: string) => chats.get(id) ?? null,
  } as unknown as Aprendizaje;
  const inference = {
    async catalog() { return { slots: { strong: { model: { provider: 'p', id: 'fuerte' } }, cheap: options.cheap === false ? null : { model: { provider: 'p', id: 'barato' } } } }; },
    async complete(request: { purpose: string; model: { id: string } }) {
      requests.push(request);
      if (options.error) return { stopReason: 'error', errorMessage: options.error, content: [] };
      return { stopReason: 'stop', content: [{ type: 'text', text: options.reply ?? JSON.stringify(SUMMARY) }] };
    },
  } as unknown as Inferencia;
  let changes = 0;
  const sessions = createSessionService({
    store, learning, inference, today: () => ({ queue: [], open: [] }), area: options.area ?? (() => null), kbRecords: () => [], now: () => NOW,
    signal: new AbortController().signal, onChange: () => { changes++; },
  });
  t.after(() => sessions.dispose());
  return { store, chats, sessions, requests, changes: () => changes };
}

test('the transcript keeps what the learner and the tutor said, without thinking, tools or failed turns; a long one keeps its end', () => {
  const text = transcriptText(chat('c1', NOW, [], 'Hola'));
  assert.equal(text, `${nombreEstudiante()}: Hola\n\nTutor: Respuesta del tutor.`);
  const clipped = clip('a'.repeat(50) + 'FINAL', 30);
  assert.ok(clipped.endsWith('FINAL'));
  assert.match(clipped, /omitidos/);
});

test('a conversation links the units born in it and what the study tools touched, drafts included', async t => {
  const traffic = [
    { id: 'm4', role: 'assistant', content: [{ type: 'toolCall', id: 't1', name: 'estudio_proponer_hecho', arguments: { documentId: 'doc-1', page: 2 } }], stopReason: 'toolUse', timestamp: 4 },
    { id: 'm5', role: 'toolResult', toolCallId: 't1', toolName: 'estudio_proponer_hecho', content: [{ type: 'text', text: 'ok' }], details: { ok: true, draftId: 'draft-1' }, isError: false, timestamp: 5 },
  ];
  const f = setup(t, { chats: [chat('c1', '2026-11-11T10:00:00.000Z', traffic)] });
  f.store.saveUnit(unit({ id: 'u-born', title: 'Nacida aquí', origin: { kind: 'tutor', chatId: 'c1' } }), null);
  f.store.saveUnit(unit({ id: 'u-other', title: 'Otra' }), null);
  f.store.saveDocument({ id: 'doc-1', revision: 1, title: 'ModeloA paper', path: 'C:/p.pdf', status: 'listo', error: null, startedAt: NOW, finishedAt: NOW, original: { sha256: 'a'.repeat(64), bytes: 1 }, doclingSha256: null, estructuraSha256: 'b'.repeat(64), paginas: 1, contraste: null, revisar: [], areaId: null }, null);
  f.store.saveDraft({ id: 'draft-1', revision: 1, kind: 'hecho', summary: 's', origin: 'tutor', status: 'pendiente', createdAt: NOW, commit: null, records: [{ record: { id: 'HE-1', type: 'hecho', title: 'ModeloA en AlphaSet' } as never, body: '' }] }, null);
  const [view] = f.sessions.list();
  assert.deepEqual(view!.links.map(l => [l.kind, l.id]).sort(), [['documento', 'doc-1'], ['hecho', 'HE-1'], ['unidad', 'u-born']]);
});

test('a conversation quiet for the idle time is summarized once with the cheap model, in the background', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const f = setup(t, { chats: [chat('c1', '2026-11-11T11:00:00.000Z')] });
  f.sessions.onTurnSettled('c1');
  t.mock.timers.tick(IDLE_MS - 1);
  f.sessions.onTurnSettled('c1');
  t.mock.timers.tick(IDLE_MS - 1);
  assert.equal(f.requests.length, 0, 'a new turn restarts the wait');
  t.mock.timers.tick(1);
  t.mock.timers.reset();
  for (let i = 0; i < 10 && !f.store.getConversation('c1')?.summary; i++) await new Promise(r => setImmediate(r));
  assert.deepEqual(f.requests.map(r => [r.purpose, r.model.id]), [['background', 'barato']]);
  assert.deepEqual(f.store.getConversation('c1')!.summary, SUMMARY);
  assert.equal(f.store.getConversation('c1')!.summaryOf, '2026-11-11T11:00:00.000Z');
});

test('without a cheap model nothing is sent to any model and the reason is recorded', async t => {
  const f = setup(t, { chats: [chat('c1', '2026-11-11T11:00:00.000Z')], cheap: false });
  await assert.rejects(f.sessions.summarizeNow('c1'), /Sin modelo barato/);
  assert.equal(f.requests.length, 0);
  assert.match(f.sessions.list()[0]!.summaryError!, /Sin modelo barato/);
});

test('an invalid summary is recorded as an error, and short conversations are not summarized', async t => {
  const f = setup(t, { chats: [chat('c1', '2026-11-11T11:00:00.000Z'), chat('c2', '2026-11-11T11:00:00.000Z', [], 'Hola')], reply: 'no es JSON' });
  await assert.rejects(f.sessions.summarizeNow('c1'), /resumen válido/);
  assert.match(f.store.getConversation('c1')!.summaryError!, /resumen válido/);
  await assert.rejects(f.sessions.summarizeNow('c2'), /demasiado corta/);
  assert.equal(f.requests.length, 1);
});

test('catching up summarizes only recent, quiet, unsummarized conversations, a bounded number of them', async t => {
  const recent = Array.from({ length: CATCH_UP_MAX + 2 }, (_, i) => chat(`r${i}`, `2026-11-0${(i % 9) + 1}T10:00:00.000Z`));
  const f = setup(t, { chats: [...recent, chat('old', '2026-09-01T10:00:00.000Z'), chat('busy-now', '2026-11-11T11:55:00.000Z')] });
  f.sessions.catchUp();
  for (let i = 0; i < 50 && f.requests.length < CATCH_UP_MAX; i++) await new Promise(r => setImmediate(r));
  await new Promise(r => setImmediate(r));
  // The conversation active five minutes ago takes a place but waits for its quiet period to end.
  assert.equal(f.requests.length, CATCH_UP_MAX - 1);
  assert.equal(f.store.getConversation('old'), null);
  assert.equal(f.store.getConversation('busy-now'), null, 'a conversation active in the last minutes waits');
});

test('the briefing carries what earlier conversations left open, never the current one, and is frozen', async t => {
  const first = { ...chat('now', '2026-11-11T11:59:00.000Z'), messages: [{ id: 'm1', role: 'user', content: 'Seguimos', timestamp: 1 }] } as unknown as ChatRecord;
  const f = setup(t, { chats: [chat('before', '2026-11-10T10:00:00.000Z'), first] });
  await f.sessions.summarizeNow('before');
  const briefing = f.sessions.briefingFor({ chatId: 'now', agent: 'teacher' });
  assert.match(briefing, /«Charla before».*: ModeloA y su grafo aprendido/);
  assert.match(briefing, /left open.*: Por qué el umbral es fijo/i);
  assert.doesNotMatch(briefing, /Charla now/);
  f.store.saveUnit(unit({ id: 'u-new', title: 'Unidad posterior', status: 'activa' }), null);
  assert.equal(f.sessions.briefingFor({ chatId: 'now', agent: 'prober' }), briefing);
});

test('the briefing labels everything that comes from a conversation summary as a model\'s reading', () => {
  const text = composeBriefing({
    area: null, plans: [], withoutPlan: [], due: [], openAttempts: 0, recent: [], questions: [], drafts: 0, summariesOff: false,
    previous: [{ date: '2026-11-10', title: 'Charla A', summary: SUMMARY }, { date: '2026-11-09', title: 'Charla B', summary: null }],
  });
  const lines = text.split('\n');
  for (const content of [SUMMARY.tema, ...SUMMARY.abierto, SUMMARY.siguiente]) {
    const line = lines.find(l => l.includes(content));
    assert.ok(line, `the briefing carries «${content}»`);
    assert.match(line, /Model's summary/, `«${content}» is labelled as the model's reading`);
  }
  const unsummarized = lines.find(l => l.includes('Charla B'));
  assert.ok(unsummarized && !/Model's summary/.test(unsummarized), 'a conversation without a summary claims none');
});

test('the briefing stays within its size whatever the state', () => {
  const many = Array.from({ length: 200 }, (_, i) => `Elemento ${i} ${'x'.repeat(80)}`);
  const text = composeBriefing({
    area: null,
    plans: [{ goal: 'Meta', proposed: false, items: many }], withoutPlan: many, due: [], openAttempts: 0, recent: [], questions: many, drafts: 3,
    previous: [{ date: '2026-11-10', title: 'T', summary: { ...SUMMARY, abierto: many.slice(0, 8) } }], summariesOff: false,
  });
  assert.ok(text.length <= BRIEFING_MAX);
  assert.match(text, /y 188 más|y 192 más/);
});

test('past conversations are searchable by what was said and by their summary', async t => {
  const f = setup(t, { chats: [chat('c1', '2026-11-10T10:00:00.000Z'), chat('c2', '2026-11-10T11:00:00.000Z', [], 'Hablamos de ModeloB y autoencoders adversariales en BetaSet. '.repeat(10))] });
  await f.sessions.summarizeNow('c1');
  const index = buildIndex(f.sessions.searchDocs());
  assert.equal(search(index, 'autoencoders adversariales').hits[0]!.id, 'conversacion:c2');
  assert.equal(search(index, 'umbral fijo').hits[0]!.id, 'conversacion:c1');
  assert.equal(search(index, 'umbral').cobertura.conversaciones, 2);
});

test('short conversations do not take catch-up places from long ones', async t => {
  const shorts = Array.from({ length: CATCH_UP_MAX }, (_, i) => chat(`s${i}`, '2026-11-10T11:00:00.000Z', [], 'hola'));
  const f = setup(t, { chats: [...shorts, chat('long', '2026-11-09T10:00:00.000Z')] });
  f.sessions.catchUp();
  for (let i = 0; i < 20 && !f.store.getConversation('long')?.summary; i++) await new Promise(r => setImmediate(r));
  assert.equal(f.requests.length, 1);
  assert.ok(f.store.getConversation('long')!.summary);
});

test('a conversation active just before activation is summarized once its quiet period ends', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const f = setup(t, { chats: [chat('recent', '2026-11-11T11:55:00.000Z')] });
  f.sessions.catchUp();
  t.mock.timers.tick(15 * 60 * 1000 - 1);
  assert.equal(f.requests.length, 0);
  t.mock.timers.tick(1);
  t.mock.timers.reset();
  for (let i = 0; i < 10 && !f.store.getConversation('recent')?.summary; i++) await new Promise(r => setImmediate(r));
  assert.equal(f.requests.length, 1);
});

test('a long provider error is recorded cut, and the caller still gets it', async t => {
  const f = setup(t, { chats: [chat('c1', '2026-11-11T11:00:00.000Z')], error: 'x'.repeat(5000) });
  await assert.rejects(f.sessions.summarizeNow('c1'), (error: Error) => error.message.length > 5000);
  assert.equal(f.store.getConversation('c1')!.summaryError!.length, 1000);
});

test('a conversation that already had tutor turns is frozen without a briefing, so its prompt never changes', async t => {
  const f = setup(t, { chats: [chat('old', '2026-11-11T11:00:00.000Z')] });
  assert.equal(f.sessions.briefingFor({ chatId: 'old', agent: 'teacher' }), '');
  f.store.saveUnit(unit({ id: 'u-x', title: 'Nueva' }), null);
  assert.equal(f.sessions.briefingFor({ chatId: 'old', agent: 'teacher' }), '');
  assert.equal(f.store.getConversation('old')!.briefing, '');
});

test('in a space, the briefing names it and carries only its plan, units and conversations, and the conversation keeps it', async t => {
  const area: StudyArea = { id: 'a-fis', revision: 1, name: 'Física', description: 'Mecánica clásica', archived: false, createdAt: NOW, updatedAt: NOW };
  const first = { ...chat('now', '2026-11-11T11:59:00.000Z'), messages: [{ id: 'm1', role: 'user', content: 'Seguimos', timestamp: 1 }] } as unknown as ChatRecord;
  const f = setup(t, { chats: [chat('fis', '2026-11-10T10:00:00.000Z'), chat('mat', '2026-11-10T11:00:00.000Z'), first], area: () => area });
  f.store.saveUnit(unit({ id: 'u-fis', title: 'Leyes de Newton', areaId: 'a-fis' }), null);
  f.store.saveUnit(unit({ id: 'u-mat', title: 'Regla de la cadena', areaId: 'a-mat' }), null);
  f.store.savePlan(plan({ id: 'p-fis', goal: 'Dinámica', elementos: [tema('e1', { titulo: 'Leyes de Newton', unitId: 'u-fis' })], areaId: 'a-fis', updatedAt: '2026-11-10T09:00:00.000Z' }), null);
  f.store.savePlan(plan({ id: 'p-mat', goal: 'Cálculo', elementos: [tema('e2', { titulo: 'Regla de la cadena', unitId: 'u-mat' })], areaId: 'a-mat', updatedAt: '2026-11-11T09:00:00.000Z' }), null);
  const record = (id: string, areaId: string) => ({ id, revision: 1, briefing: null, briefedAt: null, summary: null, summaryOf: null, summarizedAt: null, summaryError: null, areaId, unitId: null, origen: null });
  f.store.saveConversation(record('fis', 'a-fis'), null);
  f.store.saveConversation(record('mat', 'a-mat'), null);
  const briefing = f.sessions.briefingFor({ chatId: 'now', agent: 'teacher' });
  assert.match(briefing, /Study space: «Física» \(Mecánica clásica\)/);
  assert.match(briefing, /goal: Dinámica/);
  assert.match(briefing, /Leyes de Newton/);
  assert.match(briefing, /Charla fis/);
  assert.doesNotMatch(briefing, /Cálculo|Regla de la cadena|Charla mat/);
  assert.equal(f.store.getConversation('now')!.areaId, 'a-fis');
  assert.deepEqual(f.sessions.list('a-fis').map(v => v.id).sort(), ['fis', 'now']);
  assert.deepEqual(f.sessions.list().map(v => v.id).sort(), ['fis', 'mat', 'now']);
});

test('the briefing cites only the failure type the learner chose; one the model read comes apart, as the model\'s reading', () => {
  const text = composeBriefing({
    area: null, plans: [], withoutPlan: [], due: [], openAttempts: 0, questions: [], drafts: 0, summariesOff: false, previous: [],
    recent: [
      { title: 'Chosen', taskKind: 'libre', fidelity: 2, failureType: 'precision', modelFailureType: 'estructural', at: '2026-11-10T10:00:00.000Z' },
      { title: 'Only model', taskKind: 'libre', fidelity: 1, failureType: null, modelFailureType: 'acceso', at: '2026-11-09T10:00:00.000Z' },
      { title: 'Only learner', taskKind: 'libre', fidelity: 3, failureType: 'aplicacion', modelFailureType: null, at: '2026-11-08T10:00:00.000Z' },
      { title: 'Neither', taskKind: 'libre', fidelity: 3, failureType: null, modelFailureType: null, at: '2026-11-07T10:00:00.000Z' },
    ],
  });
  const line = (title: string) => text.split('\n').find(l => l.includes(` ${title}:`));
  assert.equal(line('Chosen'), '- 2026-11-10 Chosen: libre, fidelity 2, failure precision; Model\'s reading: failure estructural');
  assert.equal(line('Only model'), '- 2026-11-09 Only model: libre, fidelity 1; Model\'s reading: failure acceso');
  assert.equal(line('Only learner'), '- 2026-11-08 Only learner: libre, fidelity 3, failure aplicacion');
  assert.equal(line('Neither'), '- 2026-11-07 Neither: libre, fidelity 3');
});

test('an attempt the learner graded without a failure type reaches the briefing without one, though the model read one', t => {
  const first = { ...chat('now', '2026-11-11T11:59:00.000Z'), messages: [{ id: 'm1', role: 'user', content: 'Seguimos', timestamp: 1 }] } as unknown as ChatRecord;
  const f = setup(t, { chats: [first] });
  f.store.saveUnit(unit({ id: 'u-a', title: 'Unidad A' }), null);
  f.store.saveTask({ id: 't-a', revision: 1, unitId: 'u-a', kind: 'libre', prompt: 'Explica', cues: ['1', '2', '3', '4', '5'], reference: 'r', rubric: ['r'], createdAt: NOW, model: { provider: 'p', id: 'm' } }, null);
  f.store.saveAttempt({
    id: 'at-a', revision: 1, unitId: 'u-a', taskId: 't-a', taskKind: 'libre', openedAt: NOW, confidence: 50, cueLevel: 0, cueLevelAtFreeze: 0, answer: 'a',
    answerHash: answerHash('a'), frozenAt: NOW, status: 'graded', contextLabel: 'libre',
    judgments: [{ fidelity: 1, failureType: 'discriminacion', rationale: 'Confunde.', judgedAt: NOW, model: { provider: 'p', id: 'm' } }],
    grades: [{ fidelity: 2, use: null, failureType: null, gradedAt: NOW, correction: false }],
  }, null);
  const line = f.sessions.briefingFor({ chatId: 'now', agent: 'teacher' }).split('\n').find(l => l.includes('Unidad A: libre'));
  assert.equal(line, '- 2026-11-11 Unidad A: libre, fidelity 2; Model\'s reading: failure discriminacion');
});
