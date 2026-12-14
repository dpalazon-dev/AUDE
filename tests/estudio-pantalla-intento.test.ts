/**
 * La pantalla de intento del armazón (ticket 06) usa las mismas operaciones
 * que la vista antigua (`empezar`, `guardar-respuesta`, `congelar`,
 * `autoevaluar`) y una lectura nueva, `intento`, para retomar o revisar un
 * intento sin volver a pedir la confianza. Aquí se comprueba que la evidencia
 * llega al regulador como antes y que la lectura no adelanta la referencia.
 */
import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { crearEstudio } from '../src/estudio/estudio.ts';

const TAREA = { prompt: 'Explica por qué Dijkstra no admite pesos negativos.', cues: ['c1', 'c2', 'c3', 'c4', 'c5'], reference: 'Porque fija distancias definitivas.', rubric: ['Distancias definitivas'] };

async function fixture(t: TestContext) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'estudio-intento-'));
  const controller = new AbortController();
  const dataDirectory = path.join(root, 'data');
  const juez = { cae: false };
  const estudio = crearEstudio({
    dataDirectory, signal: controller.signal, avisar() {}, recomendacionesActivas: () => true,
    learning: { getSession: () => null, listSessions: () => [] },
    inference: {
      async catalog() { return { slots: { strong: { model: { provider: 'test', id: 'strong' } } } }; },
      async complete(request: { context: { systemPrompt: string } }) {
        if (juez.cae && !request.context.systemPrompt.includes('generador de tareas')) return { stopReason: 'error', errorMessage: '{"error":{"code":503,"status":"UNAVAILABLE"}}', content: [] };
        const json = request.context.systemPrompt.includes('generador de tareas') ? TAREA : { fidelity: 2, failureType: 'precision', rationale: 'Le falta el porqué.' };
        return { stopReason: 'stop', content: [{ type: 'text', text: JSON.stringify(json) }] };
      },
    },
  } as unknown as Parameters<typeof crearEstudio>[0]);
  t.after(() => { estudio.detener(); fs.rmSync(root, { recursive: true, force: true }); });
  return Object.assign(async <T>(name: string, input?: unknown) => await estudio.operaciones[name]!(input) as T, { juez });
}

interface Publico { attempt: { id: string; unitId: string; status: string; answer: string; confidence: number }; prompt: string; reference: string | null; rubric: string[] | null; titulo?: string }
interface Unidad { intentos: { id: string; estado: string; fidelidad: number | null }[]; proximoRepaso: string | null; ciclo: { mantener: string } }

test('un intento hecho desde la pantalla llega al regulador como antes', async t => {
  const call = await fixture(t);
  const unidad = await call<{ id: string }>('crear-unidad', { title: 'Caminos mínimos' });
  const antes = await call<Unidad>('unidad', { id: unidad.id });
  assert.equal(antes.proximoRepaso, null);

  const abierto = await call<Publico>('empezar', { unitId: unidad.id, confidence: 60 });
  const leido = await call<Publico>('intento', { attemptId: abierto.attempt.id });
  assert.equal(leido.titulo, 'Caminos mínimos');
  assert.equal(leido.prompt, TAREA.prompt);
  assert.equal(leido.reference, null, 'antes de congelar no sale la referencia');
  assert.equal(leido.rubric, null);

  await call('guardar-respuesta', { attemptId: abierto.attempt.id, answer: 'Porque una vez fijada una distancia no se revisa.' });
  const retomado = await call<Publico>('intento', { attemptId: abierto.attempt.id });
  assert.equal(retomado.attempt.answer, 'Porque una vez fijada una distancia no se revisa.', 'un intento a medias conserva la respuesta');
  const otraVez = await call<Publico>('empezar', { unitId: unidad.id, confidence: 10 });
  assert.equal(otraVez.attempt.id, abierto.attempt.id, 'practicar de nuevo retoma el intento abierto');
  assert.equal(otraVez.attempt.confidence, 60);

  const congelado = await call<Publico>('congelar', { attemptId: abierto.attempt.id });
  assert.equal(congelado.reference, TAREA.reference);
  assert.equal((await call<Unidad>('unidad', { id: unidad.id })).intentos[0]?.estado, 'frozen');

  await call('autoevaluar', { attemptId: abierto.attempt.id, fidelity: 2, failureType: 'precision' });
  const despues = await call<Unidad>('unidad', { id: unidad.id });
  assert.deepEqual(despues.intentos.map(i => [i.id, i.estado, i.fidelidad]), [[abierto.attempt.id, 'graded', 2]]);
  assert.match(despues.proximoRepaso ?? '', /^\d{4}-\d{2}-\d{2}$/, 'el regulador fija el próximo repaso');
  const progreso = await call<{ units: { unitId: string; trace: { fidelity?: number }[] }[] }>('progreso');
  assert.equal(progreso.units.find(u => u.unitId === unidad.id)?.trace.length, 1, 'la traza del regulador recoge el intento');

  const revisado = await call<Publico>('intento', { attemptId: abierto.attempt.id });
  assert.equal(revisado.attempt.status, 'graded');
  assert.equal(revisado.reference, TAREA.reference);
});

test('la lectura de intento dice si su unidad está sin definir, del estado actual de la unidad', async t => {
  const call = await fixture(t);
  const unidad = await call<{ id: string; revision: number }>('crear-unidad', { title: 'Caminos mínimos' });
  const abierto = await call<Publico>('empezar', { unitId: unidad.id, confidence: 60 });
  const leer = async () => (await call<Publico & { sinDefinir: boolean }>('intento', { attemptId: abierto.attempt.id })).sinDefinir;
  assert.equal(await leer(), true, 'se puede practicar sin definir, y la pantalla lo dice');

  const media = await call<{ revision: number }>('editar-unidad', { id: unidad.id, expectedRevision: unidad.revision, capability: 'Explicar Dijkstra' });
  assert.equal(await leer(), true, 'con solo la Capacidad sigue sin definir');
  await call('editar-unidad', { id: unidad.id, expectedRevision: media.revision, criterion: 'Lo explico sin mirar' });
  assert.equal(await leer(), false, 'definida la unidad, la advertencia desaparece aunque el intento ya existiera');
});

test('la lectura de intento rechaza un intento que no existe y entradas extrañas', async t => {
  const call = await fixture(t);
  await assert.rejects(async () => call('intento', { attemptId: 'nope' }), /does not exist/);
  await assert.rejects(async () => call('intento', { attemptId: 'nope', extra: 1 }), /not allowed/);
});

test('el tipo de fallo que lee el modelo no llega a los datos si quien estudia no lo elige', async t => {
  const call = await fixture(t);
  type Progreso = { units: { trace: { failureType: string | null }[] }[]; failures: Record<string, number> };
  const unidad = await call<{ id: string }>('crear-unidad', { title: 'Caminos mínimos' });
  const hacer = async (valoracion: Record<string, unknown>) => {
    const abierto = await call<Publico & { attempt: { taskKind: string } }>('empezar', { unitId: unidad.id, confidence: 60 });
    const uso = abierto.attempt.taskKind === 'aplicada' ? { use: 1 } : {};
    await call('guardar-respuesta', { attemptId: abierto.attempt.id, answer: 'Porque una vez fijada una distancia no se revisa.' });
    const congelado = await call<{ attempt: { judgments: { failureType: string | null }[] } }>('congelar', { attemptId: abierto.attempt.id });
    assert.equal(congelado.attempt.judgments[0]?.failureType, 'precision', 'el modelo sí lee un fallo');
    await call('autoevaluar', { attemptId: abierto.attempt.id, ...uso, ...valoracion });
  };

  await hacer({ fidelity: 2 });
  let progreso = await call<Progreso>('progreso');
  assert.deepEqual(progreso.failures, {}, 'sin elegir, el intento no entra en el recuento de tipos declarados');
  assert.deepEqual(progreso.units.flatMap(u => u.trace.map(e => e.failureType)), [null]);

  await hacer({ fidelity: 2, failureType: null });
  progreso = await call<Progreso>('progreso');
  assert.deepEqual(progreso.failures, {}, 'elegir «sin fallo» tampoco lo declara');

  await hacer({ fidelity: 2, failureType: 'estructural' });
  progreso = await call<Progreso>('progreso');
  assert.deepEqual(progreso.failures, { estructural: 1 }, 'solo cuenta el que quien estudia eligió, no el del modelo');
});

test('una Corrección añade una valoración a un intento valorado: la última manda y la anterior se conserva', async t => {
  const call = await fixture(t);
  type Progreso = { units: { unitId: string; trace: { attemptId: string; corrected: boolean; effect: string; days: number | null }[] }[]; calibration: { attempts: number; brier: number } | null };
  type Leido = Publico & { attempt: { grades: { fidelity: number; correction: boolean }[] } };
  type Lectura = Unidad & { etapa: { kind: string } };
  const unidad = await call<{ id: string }>('crear-unidad', { title: 'Caminos mínimos' });
  const abierto = await call<Publico & { attempt: { taskKind: string } }>('empezar', { unitId: unidad.id, confidence: 60 });
  const uso = abierto.attempt.taskKind === 'aplicada' ? { use: 1 } : {};
  const attemptId = abierto.attempt.id;
  await call('guardar-respuesta', { attemptId, answer: 'Porque una vez fijada una distancia no se revisa.' });
  await call('congelar', { attemptId });

  await call('autoevaluar', { attemptId, fidelity: 0, ...uso });
  const antes = await call<Lectura>('unidad', { id: unidad.id });
  const progresoAntes = await call<Progreso>('progreso');
  assert.equal(antes.etapa.kind, 'reaprendiendo');
  assert.deepEqual(progresoAntes.units[0]?.trace.map(e => [e.corrected, e.effect]), [[false, 'verificar']], 'sin Corrección la traza no marca nada');

  await call('autoevaluar', { attemptId, fidelity: 3, ...uso });
  const despues = await call<Lectura>('unidad', { id: unidad.id });
  const progresoDespues = await call<Progreso>('progreso');
  assert.deepEqual(despues.intentos.map(i => i.fidelidad), [3], 'la última valoración manda');
  assert.equal(despues.etapa.kind, 'intervalo', 'la etapa se recalcula');
  assert.notEqual(despues.proximoRepaso, antes.proximoRepaso, 'el calendario se recalcula');
  assert.deepEqual(progresoDespues.units[0]?.trace.map(e => [e.corrected, e.effect, e.days]), [[true, 'intervalo', 2]], 'la traza marca la Corrección');
  assert.ok(progresoAntes.calibration && progresoDespues.calibration);
  assert.ok(Math.abs(progresoAntes.calibration.brier - 0.36) < 1e-9 && Math.abs(progresoDespues.calibration.brier - 0.16) < 1e-9, 'la calibración se recalcula');

  const leido = await call<Leido>('intento', { attemptId });
  assert.deepEqual(leido.attempt.grades.map(g => [g.fidelity, g.correction]), [[0, false], [3, true]], 'la valoración anterior se conserva');
});

test('un contraste que falló se puede pedir otra vez, también tras recargar la lectura del intento', async t => {
  const call = await fixture(t);
  const unidad = await call<{ id: string }>('crear-unidad', { title: 'Caminos mínimos' });
  const abierto = await call<Publico>('empezar', { unitId: unidad.id, confidence: 60 });
  await call('guardar-respuesta', { attemptId: abierto.attempt.id, answer: 'Porque no se revisa.' });
  call.juez.cae = true;
  const congelado = await call<{ attempt: { status: string; judgments: unknown[] } }>('congelar', { attemptId: abierto.attempt.id });
  assert.deepEqual([congelado.attempt.status, congelado.attempt.judgments], ['frozen', []]);

  const recargado = await call<{ attempt: { status: string; judgments: unknown[] } }>('intento', { attemptId: abierto.attempt.id });
  assert.deepEqual([recargado.attempt.status, recargado.attempt.judgments], ['frozen', []], 'la lectura trae lo que la pantalla necesita para el aviso');

  await assert.rejects(call('pedir-contraste', { attemptId: abierto.attempt.id }), /no devolvió un contraste válido/);
  assert.equal((await call<{ attempt: { judgments: unknown[] } }>('intento', { attemptId: abierto.attempt.id })).attempt.judgments.length, 0, 'un fallo no cambia el intento');

  call.juez.cae = false;
  const pedido = await call<{ attempt: { status: string; judgments: { failureType: string }[] } }>('pedir-contraste', { attemptId: abierto.attempt.id });
  assert.equal(pedido.attempt.status, 'frozen');
  assert.equal(pedido.attempt.judgments[0]?.failureType, 'precision');
  assert.equal((await call<{ attempt: { judgments: unknown[] } }>('intento', { attemptId: abierto.attempt.id })).attempt.judgments.length, 1);
});
