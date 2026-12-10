/**
 * Cobertura de tipos de tarea y registro de ayuda en la lectura de una unidad (ticket 33): derivados por regla de los
 * Intentos que ya existen, sin dato nuevo, llamados por nombre como la vista, con Estudio activado.
 */
import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { crearEstudio } from '../src/estudio/estudio.ts';
import { openStudyStore } from '../src/estudio/study/store.ts';
import { answerHash } from '../src/estudio/practice/schema.ts';
import type { AttemptStatus, TaskKind } from '../src/estudio/practice/types.ts';

async function fixture(t: TestContext) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'estudio-cobertura-'));
  const controller = new AbortController();
  const dataDirectory = path.join(root, 'data');
  const estudio = crearEstudio({
    dataDirectory, signal: controller.signal, avisar() {}, recomendacionesActivas: () => true,
    learning: { getSession: () => null, listSessions: () => [] },
    inference: { async catalog() { return { slots: {} }; }, async complete() { throw new Error('sin modelo en estas pruebas'); } },
  } as unknown as Parameters<typeof crearEstudio>[0]);
  const store = openStudyStore(path.join(dataDirectory, 'study'));
  t.after(() => { estudio.detener(); fs.rmSync(root, { recursive: true, force: true }); });
  const call = async <T>(name: string, input?: unknown) => await estudio.operaciones[name]!(input) as T;
  return { call, store };
}
type F = Awaited<ReturnType<typeof fixture>>;

interface Lectura {
  intentos: { id: string }[];
  cobertura: { tarea: TaskKind; intentos: number }[];
  ayuda: { attemptId: string; dia: string; tarea: TaskKind; pistas: number | null; fuenteAbierta: boolean; trasExposicion: boolean }[];
}

const hace = (minutos: number) => new Date(Date.now() - minutos * 60_000).toISOString();

async function unidad(f: F): Promise<string> {
  const area = await f.call<{ id: string }>('crear-espacio', { name: 'Grafos' });
  await f.call('activar-espacio', { areaId: area.id });
  const plan = await f.call<{ id: string }>('crear-plan', { goal: 'Grafos' });
  await f.call('cambiar-plan', { id: plan.id, expectedRevision: 1, ops: [{ op: 'add', tipo: 'tema', titulo: 'Caminos mínimos' }] });
  const u = await f.call<{ id: string }>('trabajar-tema', { planId: plan.id, elementoId: f.store.getPlan(plan.id)!.elementos[0]!.id });
  return u.id;
}

function intento(f: F, unitId: string, id: string, abierto: string, opciones: { tarea?: TaskKind; cue?: number; estado?: AttemptStatus; congelado?: boolean } = {}) {
  const { tarea = 'libre', cue = 0, estado = 'graded', congelado = true } = opciones;
  f.store.saveTask({ id: `t-${id}`, revision: 1, unitId, kind: tarea, prompt: 'Explica', cues: ['1', '2', '3', '4', '5'], reference: 'r', rubric: ['r'], createdAt: abierto, model: { provider: 'p', id: 'm' } }, null);
  f.store.saveAttempt({
    id, revision: 1, unitId, taskId: `t-${id}`, taskKind: tarea, openedAt: abierto, confidence: 50,
    cueLevel: cue, cueLevelAtFreeze: congelado ? cue : null, answer: 'a', answerHash: congelado ? answerHash('a') : null, frozenAt: congelado ? abierto : null,
    status: estado, contextLabel: tarea, judgments: [],
    grades: estado === 'graded' ? [{ fidelity: 3, use: null, failureType: null, gradedAt: abierto, correction: false }] : [],
  }, null);
}

test('sin intentos la cobertura cuenta cero de cada tipo y no hay registro de ayuda', async t => {
  const f = await fixture(t);
  const id = await unidad(f);
  const u = await f.call<Lectura>('unidad', { id });
  assert.deepEqual(u.cobertura.map(c => [c.tarea, c.intentos]), [['guiada', 0], ['libre', 0], ['estructural', 0], ['aplicada', 0], ['comparacion', 0], ['transferencia', 0]]);
  assert.deepEqual(u.ayuda, []);
});

test('la cobertura cuenta los intentos terminados por tipo de tarea, valorados o solo congelados, y no los abiertos ni los abandonados', async t => {
  const f = await fixture(t);
  const id = await unidad(f);
  intento(f, id, 'a1', hace(6000), { tarea: 'guiada' });
  intento(f, id, 'a2', hace(5000), { tarea: 'libre' });
  intento(f, id, 'a3', hace(4000), { tarea: 'libre', estado: 'frozen' });
  intento(f, id, 'a4', hace(3000), { tarea: 'estructural', estado: 'open', congelado: false });
  intento(f, id, 'a5', hace(2000), { tarea: 'comparacion', estado: 'abandoned', congelado: false });
  const u = await f.call<Lectura>('unidad', { id });
  assert.deepEqual(u.cobertura.map(c => [c.tarea, c.intentos]), [['guiada', 1], ['libre', 2], ['estructural', 0], ['aplicada', 0], ['comparacion', 0], ['transferencia', 0]]);
});

test('el registro de ayuda describe cada intento terminado, del más reciente al más antiguo: pistas, fuente abierta y exposición previa', async t => {
  const f = await fixture(t);
  const id = await unidad(f);
  intento(f, id, 'a1', hace(6000), { cue: 0 });
  intento(f, id, 'a2', hace(5000), { cue: 2 });
  intento(f, id, 'a3', hace(4000), { cue: 6 });
  intento(f, id, 'a4', hace(3000), { estado: 'open', congelado: false });
  // Una exposición al contenido de la unidad en las 24 horas previas a abrir el intento a5 lo hace práctica.
  f.store.saveExposures({ id, revision: 1, instants: [hace(1500)] }, null);
  intento(f, id, 'a5', hace(1000), { cue: 1 });
  const u = await f.call<Lectura>('unidad', { id });
  assert.deepEqual(u.ayuda.map(a => [a.attemptId, a.pistas, a.fuenteAbierta, a.trasExposicion]), [
    ['a5', 1, false, true], ['a3', null, true, false], ['a2', 2, false, false], ['a1', 0, false, false],
  ]);
  assert.match(u.ayuda[0]!.dia, /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(u.ayuda[0]!.tarea, 'libre');
});

test('la cobertura y el registro de ayuda se leen aunque la unidad esté archivada, y no cambian los intentos guardados', async t => {
  const f = await fixture(t);
  const id = await unidad(f);
  intento(f, id, 'a1', hace(6000), { tarea: 'aplicada' });
  const antes = JSON.stringify(f.store.listAttempts(id));
  await f.call('archivar-unidad', { id, expectedRevision: f.store.getUnit(id)!.revision });
  const u = await f.call<Lectura>('unidad', { id });
  assert.equal(u.cobertura.find(c => c.tarea === 'aplicada')!.intentos, 1);
  assert.deepEqual(u.ayuda.map(a => a.attemptId), ['a1']);
  assert.equal(JSON.stringify(f.store.listAttempts(id)), antes);
});
