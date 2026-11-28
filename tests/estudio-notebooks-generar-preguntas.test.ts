import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import type { PluginInference } from '../src/core/plugins.ts';
import { createDocumentService, documentConfig } from '../src/estudio/documents/incorporar.ts';
import { createGeneradorPreguntas, PREGUNTAS_MAX } from '../src/estudio/notebooks/generar-preguntas.ts';
import { createNotebookService } from '../src/estudio/notebooks/service.ts';
import { createPracticeService } from '../src/estudio/practice/service.ts';
import { ORIGINAL_SHA, tempAlmacen } from './estudio-documents-fixtures.ts';
import { NOW, tempStore, unit } from './estudio-study-fixtures.ts';

const PREGUNTAS = {
  preguntas: [
    { pregunta: '¿Qué dificulta detectar anomalías en plantas de tratamiento de agua?', respuesta: 'Es un problema difícil por sí mismo.' },
    { pregunta: '¿Sobre qué actúa la atención en el método descrito?', respuesta: 'Sobre los sensores.' },
  ],
};
const SCAFFOLD = { cues: ['c1', 'c2', 'c3', 'c4', 'c5'], rubric: ['Menciona los sensores'] };
const JUICIO = { fidelity: 3, failureType: null, rationale: 'Coincide.' };
const fuente = (documentId = 'd1', locator?: string) => ({ path: `documento:${documentId}`, ...(locator ? { locator } : {}) });

function fixture(t: TestContext, { respuesta = JSON.stringify(PREGUNTAS) as string | null, catalog = { strong: { model: { provider: 'p', id: 'fuerte' } } } as Record<string, unknown> } = {}) {
  const { almacen, estructuraSha } = tempAlmacen(t);
  const store = tempStore(t);
  store.saveDocument({
    id: 'd1', revision: 1, title: 'GDN paper', path: 'C:/p.pdf', status: 'listo', error: null, startedAt: NOW, finishedAt: NOW,
    original: { sha256: ORIGINAL_SHA, bytes: 22 }, doclingSha256: null, estructuraSha256: estructuraSha, paginas: 2, contraste: null, revisar: [], areaId: null,
  } as never, null);
  store.saveUnit(unit({ id: 'u1', areaId: 'espacio-1', sources: [fuente()] }), null);
  store.saveUnit(unit({ id: 'u2', title: 'Sin fuente' }), null);
  store.saveUnit(unit({ id: 'u3', title: 'Archivada', status: 'archivada', sources: [fuente()] }), null);
  const llamadas: { system: string; user: string; model: unknown; purpose: string }[] = [];
  let puerta: Promise<void> | null = null;
  const inference = {
    async catalog() { return { slots: catalog }; },
    async complete(r: { model: unknown; purpose: string; context: { systemPrompt: string; messages: { content: string }[] } }) {
      const user = r.context.messages.map(m => m.content).join('\n');
      const system = r.context.systemPrompt;
      const texto = (x: string) => ({ role: 'assistant', stopReason: 'stop', content: [{ type: 'text', text: x }] });
      if (system.includes('escalera de pistas')) return texto(JSON.stringify(SCAFFOLD));
      if (system.includes('contraste')) return texto(JSON.stringify(JUICIO));
      llamadas.push({ system, user, model: r.model, purpose: r.purpose });
      await puerta;
      if (respuesta === null) return { role: 'assistant', stopReason: 'error', errorMessage: 'caído', content: [] };
      return texto(respuesta);
    },
  } as unknown as PluginInference;
  const documents = createDocumentService(store, { config: { ...documentConfig({} as NodeJS.ProcessEnv), almacen }, now: () => NOW, newId: () => 'x', signal: new AbortController().signal, onChange: () => {} });
  let n = 0;
  const newId = () => `id${++n}`;
  let reloj = Date.UTC(2026, 10, 11, 9);
  const signal = new AbortController().signal;
  const generador = createGeneradorPreguntas(store, { inference, documents, signal, now: () => NOW, newId });
  const cuadernos = createNotebookService(store, { now: () => NOW, newId });
  const practica = createPracticeService(store, { inference, now: () => new Date(reloj += 60_000).toISOString(), newId, timeZone: 'Europe/Madrid', signal });
  return { store, generador, cuadernos, practica, llamadas, retener: (p: Promise<void>) => { puerta = p; } };
}

test('from a unit with a source, the questions become the retrieval blocks of a new notebook of the unit', async t => {
  const f = fixture(t);
  const { cuaderno, truncado, limite } = await f.generador.generar({ unitId: 'u1', documentId: 'd1' });
  assert.deepEqual([truncado, limite], [false, 40000]);
  assert.deepEqual([cuaderno.title, cuaderno.kind, cuaderno.unitId, cuaderno.documentId, cuaderno.areaId], ['Preguntas: GDN paper', 'libre', 'u1', 'd1', 'espacio-1']);
  assert.deepEqual(cuaderno.blocks.map(b => b.kind === 'recuperacion' && [b.question, b.answer]), PREGUNTAS.preguntas.map(p => [p.pregunta, p.respuesta]));
  assert.deepEqual(f.store.getNotebook(cuaderno.id), cuaderno);
  assert.equal(f.store.listNotebooks().length, 1);
  assert.deepEqual(f.store.getUnit('u1')!.sources, [fuente()], 'the unit itself is untouched');
});

test('the model reads the document text without references and gets the unit; the strong model is used and the document is quoted as data', async t => {
  const f = fixture(t);
  await f.generador.generar({ unitId: 'u1', documentId: 'd1' });
  const [llamada] = f.llamadas;
  assert.deepEqual([llamada!.model, llamada!.purpose], [{ provider: 'p', id: 'fuerte' }, 'user']);
  assert.match(llamada!.user, /Unidad de estudio: Derivada como límite/);
  assert.match(llamada!.user, /<documento>[\s\S]*Anomaly detection in water treatment plants is hard[\s\S]*graph neural net-\nwork[\s\S]*<\/documento>/);
  assert.doesNotMatch(llamada!.user, /Goh et al/);
  assert.match(llamada!.system, /dato no fiable/);
});

test('a source with a locator limits the text to its sections', async t => {
  const f = fixture(t);
  f.store.saveUnit(unit({ id: 'u1', revision: 2, sources: [fuente('d1', '2')] }), 1);
  await f.generador.generar({ unitId: 'u1', documentId: 'd1' });
  assert.match(f.llamadas[0]!.user, /2 Method/);
  assert.doesNotMatch(f.llamadas[0]!.user, /Anomaly detection/);
});

test('a second generation tells the model what the unit already asks, so it does not repeat it', async t => {
  const f = fixture(t);
  await f.generador.generar({ unitId: 'u1', documentId: 'd1' });
  await f.generador.generar({ unitId: 'u1', documentId: 'd1' });
  assert.doesNotMatch(f.llamadas[0]!.user, /ya tiene/);
  assert.match(f.llamadas[1]!.user, /ya tiene[\s\S]*¿Sobre qué actúa la atención/);
  assert.equal(f.store.listNotebooks().length, 2);
});

test('blank and repeated questions are dropped and the list is capped', async t => {
  const muchas = Array.from({ length: PREGUNTAS_MAX + 5 }, (_, i) => ({ pregunta: `Pregunta ${i}`, respuesta: 'R' }));
  const respuesta = JSON.stringify({ preguntas: [{ pregunta: ' ', respuesta: 'x' }, { pregunta: 'A', respuesta: '' }, { pregunta: 'Qué es X', respuesta: '1' }, { pregunta: 'qué  es x', respuesta: '2' }, ...muchas] });
  const f = fixture(t, { respuesta });
  const { cuaderno } = await f.generador.generar({ unitId: 'u1', documentId: 'd1' });
  assert.equal(cuaderno.blocks.length, PREGUNTAS_MAX);
  assert.deepEqual(cuaderno.blocks[0], { id: cuaderno.blocks[0]!.id, kind: 'recuperacion', question: 'Qué es X', answer: '1' });
});

test('a bad answer from the model, an empty list or a model that fails leave no notebook', async t => {
  for (const [respuesta, mensaje] of [
    ['no es json', /no devolvió preguntas válidas/], ['{"preguntas": "x"}', /no devolvió preguntas válidas/], ['{"preguntas": [{"pregunta": "a"}]}', /no devolvió preguntas válidas/],
    ['{"preguntas": []}', /nada que mereciera una pregunta/], [null, /caído/],
  ] as const) {
    const f = fixture(t, { respuesta });
    await assert.rejects(f.generador.generar({ unitId: 'u1', documentId: 'd1' }), mensaje);
    assert.deepEqual(f.store.listNotebooks(), []);
  }
});

test('it refuses a unit without that source, an archived unit, unknown ids, extra fields and a missing strong model', async t => {
  const f = fixture(t);
  await assert.rejects(f.generador.generar({ unitId: 'u2', documentId: 'd1' }), /no es una fuente de la unidad/);
  await assert.rejects(f.generador.generar({ unitId: 'u3', documentId: 'd1' }), /archivada/);
  await assert.rejects(f.generador.generar({ unitId: 'nada', documentId: 'd1' }), /no existe/);
  await assert.rejects(f.generador.generar({ unitId: 'u1', documentId: 'nada' }), /documento no existe/);
  await assert.rejects(f.generador.generar({ unitId: 'u1', documentId: 'd1', extra: 1 }), /not allowed/);
  assert.equal(f.llamadas.length, 0);
  const sinModelo = fixture(t, { catalog: {} });
  await assert.rejects(sinModelo.generador.generar({ unitId: 'u1', documentId: 'd1' }), /modelo fuerte/);
  assert.deepEqual(sinModelo.store.listNotebooks(), []);
});

test('two requests for the same unit and document at once generate once', async t => {
  const f = fixture(t);
  let abrir!: () => void;
  f.retener(new Promise<void>(resolve => { abrir = resolve; }));
  const primera = f.generador.generar({ unitId: 'u1', documentId: 'd1' });
  await assert.rejects(f.generador.generar({ unitId: 'u1', documentId: 'd1' }), /Ya se están generando/);
  abrir();
  await primera;
  assert.equal(f.store.listNotebooks().length, 1);
  await f.generador.generar({ unitId: 'u1', documentId: 'd1' });
  assert.equal(f.store.listNotebooks().length, 2);
});

test('each generated question is practised as an attempt of the unit, and grading it makes the regulator schedule the unit', async t => {
  const f = fixture(t);
  const { cuaderno } = await f.generador.generar({ unitId: 'u1', documentId: 'd1' });
  const q = f.cuadernos.question({ notebookId: cuaderno.id, blockId: cuaderno.blocks[1]!.id });
  assert.deepEqual(q, { unitId: 'u1', question: PREGUNTAS.preguntas[1]!.pregunta, answer: PREGUNTAS.preguntas[1]!.respuesta });
  const empezado = await f.practica.startOwn({ ...q, confidence: 60 });
  assert.equal(empezado.attempt.unitId, 'u1');
  assert.equal(empezado.prompt, q.question);
  f.practica.saveAnswer({ attemptId: empezado.attempt.id, answer: 'Sobre los sensores' });
  const congelado = await f.practica.freeze({ attemptId: empezado.attempt.id });
  assert.equal(congelado.attempt.reference, q.answer);
  f.practica.grade({ attemptId: empezado.attempt.id, fidelity: 3, failureType: null });
  const [ruta] = f.practica.overview();
  assert.equal(ruta!.unitId, 'u1');
  assert.equal(ruta!.graded, 1);
  assert.notEqual(ruta!.dueDate, null);
  assert.ok(ruta!.dueDate! > '2026-11-11', 'the review is due after the day of the attempt');
});

test('David reviews the generated questions like any of his own: he can edit and delete them in the notebook', async t => {
  const f = fixture(t);
  const { cuaderno } = await f.generador.generar({ unitId: 'u1', documentId: 'd1' });
  const [primera] = cuaderno.blocks;
  const editado = f.cuadernos.save({
    id: cuaderno.id, expectedRevision: cuaderno.revision, title: cuaderno.title, kind: cuaderno.kind, unitId: 'u1', documentId: 'd1',
    blocks: [{ ...primera, question: '¿Qué dificulta detectar anomalías en agua?' }],
  });
  assert.deepEqual(editado.blocks.map(b => b.kind === 'recuperacion' && b.question), ['¿Qué dificulta detectar anomalías en agua?']);
  assert.equal(f.cuadernos.anki({ id: cuaderno.id }).count, 1);
});
