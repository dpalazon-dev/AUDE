/**
 * La práctica de la unidad en el historial de su conversación: Estudio dice qué marcador `unit-practice` escribir antes
 * del siguiente mensaje de quien estudia (o null). Se prueba con Estudio construido y su lectura de solo lectura.
 */
import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { crearEstudio } from '../src/estudio/estudio.ts';
import { openStudyStore, type StudyStore } from '../src/estudio/study/store.ts';
import { answerHash } from '../src/estudio/practice/schema.ts';

async function fixture(t: TestContext) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'estudio-practica-contexto-'));
  const dataDirectory = path.join(root, 'data');
  const estudio = crearEstudio({
    dataDirectory, signal: new AbortController().signal, avisar() {}, recomendacionesActivas: () => true,
    learning: { getSession: () => null, listSessions: () => [] },
    inference: { async catalog() { return { slots: {} }; }, async complete() { throw new Error('sin modelo en estas pruebas'); } },
  } as unknown as Parameters<typeof crearEstudio>[0]);
  const store = openStudyStore(path.join(dataDirectory, 'study'));
  t.after(() => { estudio.detener(); fs.rmSync(root, { recursive: true, force: true }); });
  const call = async <T>(name: string, input?: unknown) => await estudio.operaciones[name]!(input) as T;
  const unidad = await call<{ id: string }>('crear-unidad', { title: 'Leyes de Newton', capability: 'Resolver problemas de dinámica', criterion: 'Sin mirar el libro' });
  await call('contexto-conversacion', { chatId: 'chat-u', tipo: 'unidad', unitId: unidad.id });
  return { estudio, store, unidad };
}

const hace = (minutos: number) => new Date(Date.now() - minutos * 60_000).toISOString();

function intento(store: StudyStore, unitId: string, id: string, frozenAt: string, graded: boolean, fidelity = 3) {
  store.saveTask({ id: `t-${id}`, revision: 1, unitId, kind: 'libre', prompt: 'Explica', cues: ['1', '2', '3', '4', '5'], reference: 'r', rubric: ['r'], createdAt: frozenAt, model: { provider: 'p', id: 'm' } }, null);
  store.saveAttempt({
    id, revision: 1, unitId, taskId: `t-${id}`, taskKind: 'libre', openedAt: frozenAt, confidence: 50,
    cueLevel: 0, cueLevelAtFreeze: 0, answer: 'a', answerHash: answerHash('a'), frozenAt,
    status: graded ? 'graded' : 'frozen', contextLabel: 'libre', judgments: [],
    grades: graded ? [{ fidelity: fidelity as 3, use: null, failureType: null, gradedAt: frozenAt, correction: false }] : [],
  }, null);
}

const contexto = (timestamp: number) => ({ role: 'custom', customType: 'study-context', timestamp });
const marcador = (details: unknown) => ({ role: 'custom', customType: 'unit-practice', timestamp: 1, details });

test('tras una calificación nueva da el marcador con el texto aprobado', async t => {
  const f = await fixture(t);
  const abierta = Date.now() - 3_600_000;
  intento(f.store, f.unidad.id, 'a1', hace(30), true);
  const nota = f.estudio.practicaDeLaUnidad('chat-u', [contexto(abierta)])!;
  assert.ok(nota);
  const dia = hace(30).slice(0, 10);
  assert.match(nota.content, new RegExp(`^\\[Study context\\] — the practice of this conversation's unit «Leyes de Newton», as the application records it now: graded attempts: 1 \\(last ${dia}, fidelity 3/3\\); next review: \\d{4}-\\d{2}-\\d{2} \\((?:today: it is due now|overdue by \\d+ days?|in \\d+ days?)\\)\\.$`));
  assert.equal(nota.details.titulo, 'Leyes de Newton');
  assert.equal(nota.details.calificados, 1);
  assert.equal(nota.details.ultima, dia);
  assert.equal(nota.details.fidelidad, 3);
});

test('no se repite sin cambios y vuelve a salir con una calificación nueva', async t => {
  const f = await fixture(t);
  const abierta = Date.now() - 3_600_000;
  intento(f.store, f.unidad.id, 'a1', hace(30), true);
  const primera = f.estudio.practicaDeLaUnidad('chat-u', [contexto(abierta)])!;
  const historial = [contexto(abierta), marcador(primera.details)];
  assert.equal(f.estudio.practicaDeLaUnidad('chat-u', historial), null);
  intento(f.store, f.unidad.id, 'a2', hace(10), true);
  const segunda = f.estudio.practicaDeLaUnidad('chat-u', historial)!;
  assert.equal(segunda.details.calificados, 2);
  assert.notEqual(segunda.details.clave, primera.details.clave);
});

test('sin Intentos calificados no da nada (uno sin calificar tampoco cuenta)', async t => {
  const f = await fixture(t);
  assert.equal(f.estudio.practicaDeLaUnidad('chat-u', []), null);
  intento(f.store, f.unidad.id, 'a1', hace(30), false);
  assert.equal(f.estudio.practicaDeLaUnidad('chat-u', []), null);
});

test('en una conversación sin unidad no da nada', async t => {
  const f = await fixture(t);
  intento(f.store, f.unidad.id, 'a1', hace(30), true);
  assert.equal(f.estudio.practicaDeLaUnidad('chat-libre', []), null);
});

test('sin marcador anterior solo cuenta lo calificado después del contexto de estudio inicial', async t => {
  const f = await fixture(t);
  intento(f.store, f.unidad.id, 'a1', hace(30), true);
  // La conversación se abrió después de calificar: el contexto inicial ya lo contaba.
  assert.equal(f.estudio.practicaDeLaUnidad('chat-u', [contexto(Date.now() - 60_000)]), null);
  // Sin contexto de estudio en el historial, cualquier calificación cuenta.
  assert.ok(f.estudio.practicaDeLaUnidad('chat-u', []));
  // Un marcador anterior con otra clave manda sobre el contexto.
  assert.ok(f.estudio.practicaDeLaUnidad('chat-u', [contexto(Date.now() - 60_000), marcador({ clave: 'otra' })]));
});
