import assert from 'node:assert/strict';
import { test } from 'node:test';
import { evidenciaUnidad, peldanoRegistro } from '../src/estudio/grafo/evidencia.ts';
import { INTERVALS } from '../src/estudio/practice/policy.ts';
import type { PracticeAttempt, PracticeTask } from '../src/estudio/practice/types.ts';
import type { StudyUnit } from '../src/estudio/study/types.ts';
import { attempt, MODEL, task } from './estudio-practice-fixtures.ts';
import { unit } from './estudio-study-fixtures.ts';

const TZ = 'Europe/Madrid';
const at = (days: number, hour = 10) => new Date(Date.UTC(2026, 10, 1 + days, hour)).toISOString();
const NOW = at(40);

let seq = 0;
function intento(day: number, o: { taskId?: string; nota?: 0 | 1 | 2 | 3; modelo?: 0 | 1 | 2 | 3; cue?: number; unitId?: string } = {}): PracticeAttempt {
  return attempt({
    id: `a${++seq}`, unitId: o.unitId ?? 'u1', taskId: o.taskId ?? 't1', openedAt: at(day), frozenAt: at(day, 11), cueLevel: o.cue ?? 0, cueLevelAtFreeze: o.cue ?? 0,
    answer: 'x', status: 'graded',
    judgments: o.modelo === undefined ? [] : [{ fidelity: o.modelo, failureType: null, rationale: '', judgedAt: at(day, 11), model: MODEL }],
    grades: [{ fidelity: o.nota ?? 3, use: null, failureType: null, gradedAt: at(day, 11), correction: false }],
  });
}

function deps(over: { exposiciones?: string[]; anteriores?: string[]; tareas?: PracticeTask[]; intentos?: PracticeAttempt[]; unidades?: StudyUnit[] } = {}) {
  return {
    anteriores: over.anteriores ?? [], tareas: over.tareas ?? [task({ registros: ['r1'] })], intentos: over.intentos ?? [],
    unidades: over.unidades ?? [unit({ createdAt: at(0) })], exposiciones: () => over.exposiciones ?? [], now: NOW, timeZone: TZ,
  };
}

test('sin intentos es capturado', () => {
  const r = peldanoRegistro('r1', deps());
  assert.equal(r.peldano, 'capturado');
  assert.deepEqual(r.pruebas, []);
});

test('un intento con nota 2 es producido', () => {
  const r = peldanoRegistro('r1', deps({ intentos: [intento(0, { nota: 2 })] }));
  assert.equal(r.peldano, 'producido');
  assert.equal(r.pruebas.length, 1);
  assert.equal(r.pruebas[0]!.nota, 2);
});

test('un solo éxito es producido, no consolidado', () => {
  assert.equal(peldanoRegistro('r1', deps({ intentos: [intento(0)] })).peldano, 'producido');
});

test('dos éxitos sin pista en días espaciados es consolidado', () => {
  const r = peldanoRegistro('r1', deps({ intentos: [intento(0), intento(INTERVALS[0])] }));
  assert.equal(r.peldano, 'consolidado');
  assert.deepEqual(r.pruebas.map(p => p.exito), [true, true]);
});

test('la evidencia de una unidad archivada cuenta', () => {
  const r = peldanoRegistro('r1', deps({ unidades: [unit({ createdAt: at(0), status: 'archivada' })], intentos: [intento(0), intento(INTERVALS[0])] }));
  assert.equal(r.peldano, 'consolidado');
});

test('la evidencia de una unidad localizar no consolida', () => {
  const r = peldanoRegistro('r1', deps({ unidades: [unit({ createdAt: at(0), policy: 'localizar' })], intentos: [intento(0), intento(INTERVALS[0])] }));
  assert.equal(r.peldano, 'producido');
});

test('un éxito con pista no consolida', () => {
  const r = peldanoRegistro('r1', deps({ intentos: [intento(0, { cue: 3 }), intento(INTERVALS[0], { cue: 3 })] }));
  assert.equal(r.peldano, 'producido');
  assert.deepEqual(r.pruebas.map(p => [p.pista, p.exito]), [[3, false], [3, false]]);
});

test('una Corrección recalcula el peldaño con la última valoración, y la anterior no desaparece', () => {
  const fallado = intento(INTERVALS[0], { nota: 1 });
  const corregido: PracticeAttempt = { ...fallado, grades: [...fallado.grades, { fidelity: 3, use: null, failureType: null, gradedAt: at(INTERVALS[0], 12), correction: true }] };
  assert.equal(peldanoRegistro('r1', deps({ intentos: [intento(0), fallado] })).peldano, 'producido', 'con la valoración original solo hay un éxito');
  const r = peldanoRegistro('r1', deps({ intentos: [intento(0), corregido] }));
  assert.equal(r.peldano, 'consolidado');
  assert.deepEqual(r.pruebas.map(p => [p.nota, p.exito]), [[3, true], [3, true]]);
  assert.deepEqual(corregido.grades.map(g => g.fidelity), [1, 3]);
});

test('las pruebas se devuelven por fecha', () => {
  const r = peldanoRegistro('r1', deps({ intentos: [intento(5), intento(1)] }));
  assert.deepEqual(r.pruebas.map(p => p.fecha), [at(1, 11), at(5, 11)]);
});

test('las pruebas sobre la versión anterior se enseñan pero no cuentan', () => {
  const r = peldanoRegistro('r1', deps({ anteriores: ['r0'], tareas: [task({ registros: ['r0'] })], intentos: [intento(0), intento(INTERVALS[0])] }));
  assert.equal(r.peldano, 'capturado');
  assert.equal(r.pruebas[0]!.sobreAnterior, true);
});

test('discrepancia marcada', () => {
  const r = peldanoRegistro('r1', deps({ intentos: [intento(0, { nota: 3, modelo: 1 }), intento(3, { nota: 3, modelo: 2 }), intento(6, { nota: 3 })] }));
  assert.deepEqual(r.pruebas.map(p => p.discrepancia), [true, false, false]);
  assert.equal(r.pruebas[0]!.notaModelo, 1);
  assert.equal(r.pruebas[2]!.notaModelo, null);
});

test('intentos sin registros no cuentan para el nodo', () => {
  const tareas = [task({ id: 't2' })];
  const intentos = [intento(0, { taskId: 't2' }), intento(INTERVALS[0], { taskId: 't2' })];
  assert.deepEqual(peldanoRegistro('r1', deps({ tareas, intentos })).pruebas, []);
  const u = evidenciaUnidad('u1', { ...deps({ tareas, intentos }), hechos: [] });
  assert.equal(u.pruebas.length, 2);
  assert.ok(u.pruebas.every(p => p.tipo === 'intento'), 'todas son intentos');
});

test('la unidad suma reconstrucciones y volcados, y su etapa sale del regulador', () => {
  const u = evidenciaUnidad('u1', {
    ...deps({ intentos: [intento(0), intento(INTERVALS[0])] }),
    hechos: [
      { tipo: 'volcado', fecha: at(-1), texto: 't', origen: 'pagina', chatId: null },
      { tipo: 'fuente-trabajada', fecha: at(0), documentoId: 'd', capturas: 2 },
      { tipo: 'cierre-bloque', fecha: at(3), chatId: null },
    ],
  });
  assert.deepEqual(u.pruebas.map(p => p.tipo), ['volcado', 'intento', 'intento', 'reconstruccion']);
  assert.ok(u.pruebas.filter(p => p.tipo !== 'intento').every(p => p.nota === null && p.exito === false && p.attemptId === undefined), 'sin nota');
  assert.equal(u.etapa.kind, 'intervalo');
});

test('un éxito con exposición dentro de la ventana de 24 h no cuenta', () => {
  const r = peldanoRegistro('r1', deps({ exposiciones: [at(INTERVALS[0], 8)], intentos: [intento(0), intento(INTERVALS[0])] }));
  assert.equal(r.peldano, 'producido');
  assert.deepEqual(r.pruebas.map(p => p.exito), [true, false]);
});

test('la etapa describe la unidad archivada tal cual, aunque su evidencia cuente', () => {
  const unidades = [unit({ createdAt: at(0), status: 'archivada' })];
  const intentos = [intento(0), intento(INTERVALS[0])];
  assert.equal(evidenciaUnidad('u1', { ...deps({ unidades, intentos }), hechos: [] }).etapa.kind, 'fuera');
  assert.deepEqual(peldanoRegistro('r1', deps({ unidades, intentos })).pruebas.map(p => p.exito), [true, true]);
});

test('los intentos de una unidad que ya no existe producen pero no consolidan', () => {
  const r = peldanoRegistro('r1', deps({ unidades: [], intentos: [intento(0), intento(INTERVALS[0])] }));
  assert.equal(r.peldano, 'producido');
  assert.deepEqual(r.pruebas.map(p => p.exito), [false, false]);
});

test('una tarea que declara el registro y su anterior cuenta como propia', () => {
  const r = peldanoRegistro('r1', deps({ anteriores: ['r0'], tareas: [task({ registros: ['r1', 'r0'] })], intentos: [intento(0)] }));
  assert.equal(r.pruebas[0]!.sobreAnterior, false);
  assert.equal(r.peldano, 'producido');
});

test('dos éxitos el mismo día no consolidan', () => {
  assert.equal(peldanoRegistro('r1', deps({ intentos: [intento(0), { ...intento(0), id: 'mismo-dia', frozenAt: at(0, 14) }] })).peldano, 'producido');
});

test('dos éxitos separados por un día no consolidan', () => {
  assert.equal(peldanoRegistro('r1', deps({ intentos: [intento(0), intento(1)] })).peldano, 'producido');
});

test('un fallo de acceso elegible reinicia la cuenta', () => {
  const r = peldanoRegistro('r1', deps({ intentos: [intento(0), intento(INTERVALS[0], { cue: 4, nota: 2 }), intento(INTERVALS[0] * 2)] }));
  assert.equal(r.peldano, 'producido');
});
