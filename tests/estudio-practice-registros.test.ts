import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { crearEstudio } from '../src/estudio/estudio.ts';
import type { Inferencia } from '../src/estudio/entorno.ts';
import { createNotebookService } from '../src/estudio/notebooks/service.ts';
import { createPracticeService } from '../src/estudio/practice/service.ts';
import { parseTask } from '../src/estudio/practice/schema.ts';
import { openStudyStore } from '../src/estudio/study/store.ts';
import { task } from './estudio-practice-fixtures.ts';
import { tempStore, unit } from './estudio-study-fixtures.ts';

const SCAFFOLD = JSON.stringify({ cues: ['p1', 'p2', 'p3', 'p4', 'p5'], rubric: ['Dice que es denso'] });

const inference = {
  async catalog() { return { slots: { strong: { model: { provider: 'test', id: 'strong' } } } }; },
  async complete() { return { role: 'assistant', stopReason: 'stop', content: [{ type: 'text', text: SCAFFOLD }] }; },
} as unknown as Inferencia;

function practica(t: TestContext) {
  const store = tempStore(t);
  let n = 0;
  const service = createPracticeService(store, {
    inference, now: () => '2026-11-11T09:00:00.000Z', newId: () => `id${++n}`, timeZone: 'Europe/Madrid', signal: new AbortController().signal,
  });
  store.saveUnit(unit({ id: 'u1' }), null);
  return { store, service };
}

test('practicar una pregunta con registros los traspasa a la tarea', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'estudio-registros-'));
  const kbDir = fs.mkdtempSync(path.join(os.tmpdir(), 'estudio-registros-kb-'));
  const previo = process.env.ESTUDIO_KB_DIR;
  process.env.ESTUDIO_KB_DIR = kbDir;
  const estudio = crearEstudio({
    dataDirectory: path.join(root, 'data'), signal: new AbortController().signal, avisar() {}, recomendacionesActivas: () => true,
    learning: { getSession: () => null, listSessions: () => [] }, inference,
  } as unknown as Parameters<typeof crearEstudio>[0]);
  t.after(() => {
    estudio.detener();
    if (previo === undefined) delete process.env.ESTUDIO_KB_DIR; else process.env.ESTUDIO_KB_DIR = previo;
    fs.rmSync(root, { recursive: true, force: true });
    fs.rmSync(kbDir, { recursive: true, force: true });
  });
  const call = async <T>(name: string, input?: unknown) => await estudio.operaciones[name]!(input) as T;
  const u = await call<{ id: string }>('crear-unidad', { title: 'Embeddings' });
  const nb = await call<{ id: string }>('crear-cuaderno', { title: 'Embeddings', kind: 'conocimiento', unitId: u.id });
  await call('guardar-cuaderno', { id: nb.id, expectedRevision: 1, title: 'Embeddings', kind: 'conocimiento', unitId: u.id, documentId: null,
    blocks: [{ id: 'q1', kind: 'recuperacion', question: '¿Qué es un embedding?', answer: 'Un vector denso aprendido.', registros: ['HE-1'] }] });
  const resultado = await call<{ attempt: { taskId: string } }>('practicar-pregunta', { notebookId: nb.id, blockId: 'q1', confidence: 70 });
  const store = openStudyStore(path.join(root, 'data', 'study'));
  assert.deepEqual(store.getTask(resultado.attempt.taskId)?.registros, ['HE-1']);
});

test('question() devuelve los registros del bloque, y una lista vacía si no los declara', t => {
  const store = tempStore(t);
  const cuadernos = createNotebookService(store, { now: () => '2026-11-11T09:00:00.000Z', newId: (() => { let n = 0; return () => `n${++n}`; })() });
  store.saveUnit(unit({ id: 'u1' }), null);
  const nb = cuadernos.create({ title: 'C', kind: 'conocimiento', unitId: 'u1' });
  cuadernos.save({ id: nb.id, expectedRevision: nb.revision, title: 'C', kind: 'conocimiento', unitId: 'u1', documentId: null, blocks: [
    { id: 'q1', kind: 'recuperacion', question: 'P1', answer: 'R1', registros: ['HE-1', 'HE-2'] },
    { id: 'q2', kind: 'recuperacion', question: 'P2', answer: 'R2' },
  ] });
  assert.deepEqual(cuadernos.question({ notebookId: nb.id, blockId: 'q1' }).registros, ['HE-1', 'HE-2']);
  assert.deepEqual(cuadernos.question({ notebookId: nb.id, blockId: 'q2' }).registros, []);
});

test('tareas antiguas sin registros se leen igual', () => {
  const { registros: _omitido, ...sinCampo } = { ...task(), registros: undefined };
  const leida = parseTask(JSON.parse(JSON.stringify(sinCampo)));
  assert.ok(leida.registros === undefined, 'una tarea escrita antes del campo no lo adquiere');
});

test('parseTask valida la lista de registros: ids, y 20 como máximo', () => {
  const base = JSON.parse(JSON.stringify(task()));
  assert.deepEqual(parseTask({ ...base, registros: ['HE-1'] }).registros, ['HE-1']);
  assert.throws(() => parseTask({ ...base, registros: 'HE-1' }), /registros/);
  assert.throws(() => parseTask({ ...base, registros: Array.from({ length: 21 }, (_, i) => `HE-${i}`) }), /registros/);
  assert.throws(() => parseTask({ ...base, registros: [''] }), /registros/);
});

test('un intento abierto de la unidad se reutiliza: no se crea tarea y los registros nuevos no se guardan', async t => {
  const f = practica(t);
  const primero = await f.service.startOwn({ unitId: 'u1', confidence: 50, question: 'P1', answer: 'R1' });
  // Comportamiento aceptado en esta versión: `begin` reutiliza el intento abierto sin crear tarea, de modo que los registros
  // de la pregunta practicada después no llegan a ninguna tarea. El intento conserva la tarea anterior, sin esos registros.
  const segundo = await f.service.startOwn({ unitId: 'u1', confidence: 80, question: 'P2', answer: 'R2', registros: ['HE-9'] });
  assert.equal(segundo.attempt.id, primero.attempt.id);
  assert.equal(segundo.attempt.taskId, primero.attempt.taskId);
  assert.ok(f.store.getTask(segundo.attempt.taskId)?.registros === undefined, 'la tarea reutilizada no adquiere los registros nuevos');
  assert.equal(f.store.listTasks('u1').length, 1);
});
