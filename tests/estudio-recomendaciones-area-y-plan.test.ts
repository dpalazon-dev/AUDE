/**
 * Recomendaciones del tutor, «Tema abandonado»: una unidad empezada, sin práctica con éxito y sin actividad en dos semanas mientras se
 * avanza en otras. Estudio construido y sus operaciones llamadas por nombre, el almacén real en una carpeta temporal y solo el reloj y la
 * inferencia simulados.
 */
import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { crearEstudio } from '../src/estudio/estudio.ts';
import { answerHash } from '../src/estudio/practice/schema.ts';
import { openStudyStore } from '../src/estudio/study/store.ts';

interface Recomendacion {
  id: string; tipo: string; ancla: { tipo: string; id: string }; elementoId: string | null; estado: string;
  motivo: { visto: string; recomendado: string }; conversacionId: string | null;
}
interface Contexto { content: string; details: { tipo: string; titulo: string; lineas: string[]; unidadId: string | null } }
interface Chat { id: string; title: string; updatedAt: string; messages: number }

const HORA = 3_600_000;
const DIA = 24 * HORA;
const AHORA = Date.parse('2026-11-30T09:00:00.000Z');

async function fixture(t: TestContext, { economico = true }: { economico?: boolean } = {}) {
  t.mock.timers.reset();
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: AHORA });
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'estudio-recomendaciones-area-y-plan-'));
  const dataDirectory = path.join(root, 'data');
  const chats = new Map<string, Chat>();
  let modelo = 0;
  const estudio = crearEstudio({
    dataDirectory, signal: new AbortController().signal, avisar: () => {}, recomendacionesActivas: () => true,
    learning: {
      getSession: (id: string) => { const c = chats.get(id); return c ? { id: c.id, title: c.title, createdAt: c.updatedAt, updatedAt: c.updatedAt, messages: [] } : null; },
      listSessions: () => [...chats.values()].map(c => ({ id: c.id, title: c.title, createdAt: c.updatedAt, updatedAt: c.updatedAt, kind: 'teach', messageCount: c.messages, busy: false })),
    },
    inference: {
      async catalog() { return { slots: economico ? { cheap: { model: { provider: 'test', id: 'barato' } } } : {} }; },
      async complete() { modelo++; throw new Error('sin respuesta preparada'); },
    },
  } as unknown as Parameters<typeof crearEstudio>[0]);
  const store = openStudyStore(path.join(dataDirectory, 'study'));
  t.after(() => { estudio.detener(); fs.rmSync(root, { recursive: true, force: true }); });
  const call = async <T>(name: string, input?: unknown) => await estudio.operaciones[name]!(input) as T;
  /** Deja que termine lo asíncrono de cada evaluación y su agrupado: cada candidata se hace vigente en la pasada siguiente a lanzar su generación. */
  const avanzarYAsentar = async (ms = 0) => {
    t.mock.timers.tick(ms);
    for (let i = 0; i < 3; i++) {
      for (let j = 0; j < 8; j++) await new Promise(resolve => setImmediate(resolve));
      t.mock.timers.tick(300);
    }
    for (let j = 0; j < 8; j++) await new Promise(resolve => setImmediate(resolve));
  };
  const vigentes = async () => { await avanzarYAsentar(); return call<Recomendacion[]>('recomendaciones'); };
  const hablarlo = async (chatId: string, recomendacionId: string) => {
    const contexto = await call<Contexto>('contexto-conversacion', { chatId, tipo: 'recomendacion', recomendacionId });
    chats.set(chatId, { id: chatId, title: contexto.details.titulo, updatedAt: new Date().toISOString(), messages: 1 });
    return contexto;
  };
  return { call, store, vigentes, hablarlo, usosDelModelo: () => modelo };
}
type F = Awaited<ReturnType<typeof fixture>>;

interface Sembrado { fidelidad?: number; haceDias: number }
let contador = 0;
/** Guarda intentos calificados abiertos hace los días indicados (sin pistas) y avisa con una escritura del dominio, que es como llegan al tutor. */
async function sembrar(f: F, unidadId: string, intentos: Sembrado[]): Promise<void> {
  const taskId = `tarea-${unidadId}`;
  if (!f.store.getTask(taskId)) {
    f.store.saveTask({ id: taskId, revision: 1, unitId: unidadId, kind: 'libre', prompt: 'Explica', cues: ['1', '2', '3', '4', '5'], reference: 'r', rubric: ['r'], createdAt: new Date().toISOString(), model: { provider: 'p', id: 'm' } }, null);
  }
  for (const { fidelidad = 1, haceDias } of intentos) {
    const abierto = new Date(Date.now() - haceDias * DIA);
    const congelado = new Date(abierto.getTime() + 10 * 60_000).toISOString();
    f.store.saveAttempt({
      id: `intento-${++contador}`, revision: 1, unitId: unidadId, taskId, taskKind: 'libre', openedAt: abierto.toISOString(), confidence: 50, cueLevel: 0, cueLevelAtFreeze: 0,
      answer: 'a', answerHash: answerHash('a'), frozenAt: congelado, status: 'graded', contextLabel: 'libre', judgments: [],
      grades: [{ fidelity: fidelidad, use: null, failureType: null, gradedAt: congelado, correction: false }],
    } as never, null);
  }
  await f.call('crear-unidad', { title: `Evento ${++contador}` });
}

/** «Matrices» abandonada y «Vectores» con actividad reciente: lo que dispara la recomendación, con las variaciones que cada frontera pide. */
async function escenario(f: F, { matrices = [{ fidelidad: 1, haceDias: 16 }, { fidelidad: 1, haceDias: 15 }], vectores = [{ fidelidad: 3, haceDias: 3 }, { fidelidad: 3, haceDias: 2 }, { fidelidad: 3, haceDias: 1 }] }: { matrices?: Sembrado[]; vectores?: Sembrado[] } = {}) {
  const x = await f.call<{ id: string }>('crear-unidad', { title: 'Matrices' });
  const y = await f.call<{ id: string }>('crear-unidad', { title: 'Vectores' });
  await sembrar(f, x.id, matrices);
  await sembrar(f, y.id, vectores);
  return { x, y };
}

const abandonada = async (f: F) => (await f.vigentes()).find(v => v.tipo === 'tema-abandonado') ?? null;

test('una unidad empezada, sin éxito y sin actividad en catorce días mientras avanzas en otras recomienda retomarla', async t => {
  const f = await fixture(t, { economico: false });
  const { x } = await escenario(f);
  const r = (await abandonada(f))!;
  assert.ok(r, 'hay recomendación de tema abandonado');
  assert.deepEqual(r.ancla, { tipo: 'unidad', id: x.id });
  assert.equal(r.elementoId, null);
  assert.match(r.motivo.visto, /«Matrices»/);
  assert.match(r.motivo.visto, /lleva 15 días sin actividad \(desde 2026-11-15\)/);
  assert.match(r.motivo.visto, /has hecho 3 intentos en otras unidades/);
  assert.match(r.motivo.recomendado, /^Te recomiendo retomarla/);
  for (const frase of [r.motivo.visto, r.motivo.recomendado]) assert.doesNotMatch(frase, /ponte con|empieza por|ahora toca|te toca|toca hacer/i);
});

test('con modelo económico no se pide diagnóstico para un tema abandonado: no es «Cambiar de enfoque»', async t => {
  const f = await fixture(t);
  await escenario(f);
  assert.ok(await abandonada(f));
  assert.equal(f.usosDelModelo(), 0);
});

test('fronteras: 13 días no; con un éxito no; con solo dos intentos en otras no; un volcado reciente cuenta como actividad', async t => {
  const trece = await fixture(t, { economico: false });
  await escenario(trece, { matrices: [{ fidelidad: 1, haceDias: 14 }, { fidelidad: 1, haceDias: 13 }] });
  assert.equal(await abandonada(trece), null, 'a 13 días todavía no');

  const catorce = await fixture(t, { economico: false });
  await escenario(catorce, { matrices: [{ fidelidad: 1, haceDias: 15 }, { fidelidad: 1, haceDias: 14 }] });
  assert.ok(await abandonada(catorce), 'a 14 días sí');

  const exito = await fixture(t, { economico: false });
  await escenario(exito, { matrices: [{ fidelidad: 3, haceDias: 16 }, { fidelidad: 1, haceDias: 15 }] });
  assert.equal(await abandonada(exito), null, 'con un éxito no');

  const pocos = await fixture(t, { economico: false });
  await escenario(pocos, { vectores: [{ fidelidad: 3, haceDias: 2 }, { fidelidad: 3, haceDias: 1 }] });
  assert.equal(await abandonada(pocos), null, 'con dos intentos en otras no');

  const volcado = await fixture(t, { economico: false });
  const { x } = await escenario(volcado);
  assert.ok(await abandonada(volcado), 'antes del volcado, sí');
  await volcado.call('guardar-volcado', { unitId: x.id, texto: 'Esto es lo que recuerdo de las matrices.' });
  assert.equal(await abandonada(volcado), null, 'un volcado reciente es actividad');
});

test('«Hablarlo» abre una conversación sobre retomar la unidad, vinculada a ella', async t => {
  const f = await fixture(t, { economico: false });
  const { x } = await escenario(f);
  const r = (await abandonada(f))!;
  const contexto = await f.hablarlo('chat-1', r.id);
  assert.equal(contexto.details.titulo, 'Retomar «Matrices»');
  assert.equal(contexto.details.unidadId, x.id);
  assert.equal(contexto.details.tipo, 'recomendacion');
  assert.match(contexto.content, /Matrices/);
  assert.match(contexto.content, /why he left it/i);
  assert.doesNotMatch(contexto.content, /change approach|getting stuck/);
});
