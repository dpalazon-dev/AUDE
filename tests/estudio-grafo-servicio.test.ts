import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { crearEstudio } from '../src/estudio/estudio.ts';
import type { Inferencia } from '../src/estudio/entorno.ts';
import type { StudyDocument } from '../src/estudio/documents/types.ts';
import type { Nacimiento } from '../src/estudio/grafo/nacimiento.ts';
import { openKbRepo } from '../src/estudio/kb/repo.ts';
import { INTERVALS } from '../src/estudio/practice/policy.ts';
import type { PracticeAttempt, PracticeTask } from '../src/estudio/practice/types.ts';
import { openStudyStore } from '../src/estudio/study/store.ts';
import type { StudyUnit } from '../src/estudio/study/types.ts';
import { attempt, frozen, MODEL, task } from './estudio-practice-fixtures.ts';
import { unit } from './estudio-study-fixtures.ts';
import { renderRecord } from '../src/estudio/kb/records.ts';
import type { KbEntity } from '../src/estudio/kb/types.ts';
import { createGrafoService } from '../src/estudio/grafo/servicio.ts';
import type { StoredRecord } from '../src/estudio/kb/repo.ts';
import { UV_FALSO, fakeKbol, tempKb } from './estudio-kb-fixtures.ts';

const TZ = 'Europe/Madrid';
const at = (days: number, hour = 10) => new Date(Date.UTC(2026, 10, 1 + days, hour)).toISOString();
const NOW = at(40);

/** Sin unidades, documentos ni nacimientos: lo que ve la base antes de que quien estudia estudie nada. */
const store = { listUnits: () => [], listDocuments: () => [], listNacimientos: () => [], listTasks: () => [], listAttempts: () => [], getExposures: () => null, getHechos: () => null };
const reloj = { now: () => NOW, timeZone: TZ, sustituciones: () => new Map<string, string>() };

const entidad = (id: string, nombre: string): KbEntity => ({
  id, type: 'entity', class: 'record', title: nombre, description: `${nombre}.`, scope: 'estudio', author: 'human:ana',
  events: [], sources: [], state: 'proposed', name: nombre, aliases: [], entity_class: 'dataset',
});
const hecho = (id: string, texto: string) => ({
  id, type: 'fact', class: 'record', title: texto, description: texto, scope: 'estudio', author: 'human:ana',
  events: [], sources: [], state: 'proposed', claim: texto,
});
const rec = (id: string, type: string): StoredRecord => ({ path: `kb/${id}.md`, header: { id, type, title: id, description: id }, body: '' });

test('lectura de la base: cada nodo es capturado y las áreas suman todos los nodos', async t => {
  fakeKbol(t);
  const repo = await tempKb(t);
  await repo.commit([
    { path: 'kb/entidades/ENT-1.md', text: renderRecord(entidad('ENT-1', 'AlphaSet'), '# AlphaSet') },
    { path: 'kb/hechos/HE-1.md', text: renderRecord(hecho('HE-1', 'Uno') as never, '# Uno') },
    { path: 'kb/hechos/HE-2.md', text: renderRecord(hecho('HE-2', 'Dos') as never, '# Dos') },
    { path: 'kb/hechos/HE-3.md', text: renderRecord(hecho('HE-3', 'Tres') as never, '# Tres') },
  ], 'Añade registros');
  const lectura = createGrafoService({ registros: () => repo.list(), store, ...reloj }).lectura();
  assert.equal(lectura.nodos.length, 4);
  assert.ok(lectura.nodos.every(n => n.peldano === 'capturado'), 'todo nodo es capturado en la fase 1');
  assert.equal(lectura.areas.reduce((suma, a) => suma + a.recuento.capturado, 0), 4);
  assert.ok(lectura.areas.every(a => a.recuento.producido === 0 && a.recuento.consolidado === 0 && a.unidades.length === 0), 'sin evidencia, solo capturado');
});

test('una base vacía da una lectura vacía', () => {
  assert.deepEqual(createGrafoService({ registros: () => [], store, ...reloj }).lectura(), { nodos: [], aristas: [], areas: [] });
});

test('el recuento de un área incluye a los miembros de sus hijas', () => {
  const registros = Array.from({ length: 12 }, (_, i) => rec(`HE-${i + 1}`, 'fact'));
  const { areas } = createGrafoService({ registros: () => registros, store, ...reloj }).lectura();
  const total = (a: (typeof areas)[number]): number => a.recuento.capturado;
  assert.equal(areas.reduce((s, a) => s + total(a), 0), 12);
  const revisar = (a: (typeof areas)[number]): void => {
    assert.equal(a.recuento.capturado, a.miembros.length);
    a.hijas.forEach(revisar);
  };
  areas.forEach(revisar);
});

test('la lectura se cachea y se recalcula tras invalidar', () => {
  let llamadas = 0;
  const servicio = createGrafoService({ registros: () => { llamadas++; return [rec('ENT-1', 'entity')]; }, store, ...reloj });
  const a = servicio.lectura();
  const b = servicio.lectura();
  assert.equal(llamadas, 1);
  assert.ok(a === b, 'misma lectura mientras no se invalide');
  servicio.invalidate();
  servicio.lectura();
  assert.equal(llamadas, 2);
});

// --- Evidencia en la lectura y detalle de un nodo ---

let seq = 0;
function intento(day: number, o: { taskId?: string; unitId?: string; nota?: 0 | 1 | 2 | 3 } = {}): PracticeAttempt {
  return attempt({
    id: `a${++seq}`, unitId: o.unitId ?? 'U1', taskId: o.taskId ?? 't1', openedAt: at(day), frozenAt: at(day, 11), cueLevel: 0, cueLevelAtFreeze: 0,
    answer: 'x', status: 'graded', judgments: [{ fidelity: o.nota ?? 3, failureType: null, rationale: '', judgedAt: at(day, 11), model: MODEL }],
    grades: [{ fidelity: o.nota ?? 3, use: null, failureType: null, gradedAt: at(day, 11), correction: false }],
  });
}
const nacido = (id: string, unidadId: string): Nacimiento => ({ id, revision: 1, creadoEn: at(0), contexto: { unidadId } });
const registro = (id: string, extra: Record<string, unknown> = {}): StoredRecord => ({ path: `kb/${id}.md`, header: { id, type: 'fact', title: id, description: id, ...extra }, body: '' });
function almacen(o: { units?: StudyUnit[]; tasks?: PracticeTask[]; attempts?: PracticeAttempt[]; documents?: StudyDocument[]; nacimientos?: Nacimiento[]; hechosPedidos?: string[] }) {
  return {
    listUnits: () => o.units ?? [], listDocuments: () => o.documents ?? [], listNacimientos: () => o.nacimientos ?? [],
    listTasks: () => o.tasks ?? [], listAttempts: () => o.attempts ?? [], getExposures: () => null, getHechos: (unidadId: string) => { o.hechosPedidos?.push(unidadId); return null; },
  };
}
const aplanar = <T extends { hijas: T[] }>(areas: T[]): T[] => areas.flatMap(a => [a, ...aplanar(a.hijas)]);

test('una unidad aparece en cada área con sus registros', () => {
  const A = ['A1', 'A2', 'A3', 'A4'];
  const B = ['B1', 'B2', 'B3', 'B4'];
  const enlazados = (ids: string[]) => ids.map((id, i) => registro(id, { title: `Bomba ${id}`, affects: ids.slice(i + 1) }));
  const servicio = createGrafoService({
    registros: () => [...enlazados(A), ...enlazados(B)], ...reloj,
    store: almacen({ units: [unit({ id: 'U1', title: 'Bombas', createdAt: at(0) })], nacimientos: [nacido('A1', 'U1'), nacido('A2', 'U1'), nacido('B1', 'U1')] }),
  });
  const areas = aplanar(servicio.lectura().areas);
  const deA = areas.find(a => [...a.miembros].sort().join() === A.join());
  const deB = areas.find(a => [...a.miembros].sort().join() === B.join());
  assert.ok(deA && deB, 'cada grupo enlazado es un área');
  assert.deepEqual(deA.unidades.map(u => [u.unidadId, u.titulo, u.registrosAqui]), [['U1', 'Bombas', 2]]);
  assert.deepEqual(deB.unidades.map(u => [u.unidadId, u.registrosAqui]), [['U1', 1]]);
  assert.equal(deA.unidades[0]!.etapa.kind, 'nueva');
});

test('registros sin unidad no reciben evidencia de unidad', () => {
  const registros = ['HE-1', 'HE-2', 'HE-3'].map(id => registro(id));
  const lectura = createGrafoService({
    registros: () => registros, ...reloj,
    store: almacen({ units: [unit({ id: 'U1', createdAt: at(0) })], tasks: [task({ registros: ['HE-1'] })], attempts: [intento(0)] }),
  }).lectura();
  assert.equal(lectura.nodos.find(n => n.id === 'HE-1')!.peldano, 'producido', 'su práctica cuenta para el peldaño');
  assert.ok(aplanar(lectura.areas).every(a => a.unidades.length === 0), 'pero ninguna unidad se relaciona con él');
  assert.equal(aplanar(lectura.areas).find(a => a.miembros.includes('HE-1'))!.recuento.producido, 1);
});

test('kb-nodo devuelve las pruebas con fecha, la cita, la unidad y el siguiente repaso', () => {
  const doc = { id: 'D1', original: { sha256: 'abc', bytes: 1 } } as StudyDocument;
  const servicio = createGrafoService({
    registros: () => [registro('HE-1', { sources: [{ resource: 'SRC-1', hash: 'otro', anchor: 'pdf-v1:p=9' }, { resource: 'SRC-2', hash: 'abc', anchor: 'pdf-v1:p=3' }] }), registro('HE-2')],
    ...reloj,
    store: almacen({
      units: [unit({ id: 'U1', title: 'Bombas', createdAt: at(0) })], documents: [doc], nacimientos: [nacido('HE-1', 'U1')],
      tasks: [task({ registros: ['HE-1'] })], attempts: [intento(0), intento(INTERVALS[0])],
    }),
  });
  const d = servicio.nodo('HE-1')!;
  assert.equal(d.peldano, 'consolidado');
  assert.deepEqual(d.pruebas.map(p => [p.fecha, p.tipo, p.nota, p.exito]), [[at(0, 11), 'intento', 3, true], [at(INTERVALS[0], 11), 'intento', 3, true]]);
  assert.deepEqual(d.unidades, [{ id: 'U1', titulo: 'Bombas' }]);
  assert.deepEqual(d.nacimiento, { unidadId: 'U1' });
  assert.deepEqual(d.cita, { documentoId: 'D1', pagina: 3 }, 'la primera cita a un documento de la app');
  assert.ok(d.siguiente !== null && d.siguiente > at(INTERVALS[0]).slice(0, 10), `repaso tras el último éxito: ${d.siguiente}`);
  const sin = servicio.nodo('HE-2')!;
  assert.deepEqual([sin.peldano, sin.pruebas, sin.cita, sin.siguiente, sin.unidades], ['capturado', [], null, null, []]);
  assert.equal(servicio.nodo('nada'), null);
});

test('sustituir un hecho: el sucesor empieza en capturado, la práctica sobre el anterior se enseña sin contar y la etapa de la unidad no cambia', () => {
  const datos = almacen({
    units: [unit({ id: 'U1', title: 'Bombas', createdAt: at(0) })], nacimientos: [nacido('HE-1', 'U1'), nacido('HE-2', 'U1')],
    tasks: [task({ registros: ['HE-1'] })], attempts: [intento(0), intento(INTERVALS[0])],
  });
  const lee = (registros: StoredRecord[]) => createGrafoService({ registros: () => registros, store: datos, ...reloj });
  const antes = lee([registro('HE-1')]);
  assert.equal(antes.nodo('HE-1')!.peldano, 'consolidado');
  const etapas = (s: ReturnType<typeof lee>) => aplanar(s.lectura().areas).flatMap(a => a.unidades.map(u => [u.unidadId, u.etapa, u.pruebasSinRegistro]));
  assert.ok(etapas(antes).length > 0);

  const despues = lee([registro('HE-1'), registro('HE-2', { supersedes: ['HE-1'] })]);
  const nuevo = despues.nodo('HE-2')!;
  assert.equal(nuevo.peldano, 'capturado');
  assert.equal(nuevo.pruebas.length, 2);
  assert.ok(nuevo.pruebas.every(p => p.sobreAnterior && !p.exito), 'se enseñan, pero no cuentan');
  assert.equal(nuevo.siguiente, null, 'sin práctica propia, el sucesor no trae repaso');
  assert.equal(despues.nodo('HE-1'), null, 'el anterior ya no es un nodo');
  assert.deepEqual(etapas(despues), etapas(antes), 'la etapa de la unidad sale de sus Intentos, no de los registros');
});

test('kb-nodo dice cuándo se sustituyó lo que un registro cita y cuándo lo que un hecho reemplaza, con la fecha de la Sustitución', () => {
  const registros = [
    registro('HE-1', { title: 'Umbral fijo de 0,5' }),
    registro('HE-2', { supersedes: ['HE-1'] }),
    registro('SYN-1', { type: 'synthesis', dependencies: ['HE-1'] }),
    registro('HE-3', { based_on: ['HE-2'] }),
  ];
  const lee = (sustituciones: Map<string, string>) => createGrafoService({ registros: () => registros, store: almacen({}), ...reloj, sustituciones: () => sustituciones });
  const servicio = lee(new Map([['HE-1', at(3)]]));
  const viejo = { id: 'HE-1', titulo: 'Umbral fijo de 0,5', sustituidoEl: at(3) };
  assert.deepEqual(servicio.nodo('SYN-1')!.apoyaEn, [viejo]);
  assert.deepEqual(servicio.nodo('HE-2')!.anteriores, [viejo]);
  assert.deepEqual(servicio.nodo('HE-2')!.apoyaEn, []);
  assert.deepEqual(servicio.nodo('HE-3')!.apoyaEn, [], 'citar al sucesor no es apoyarse en lo sustituido');
  assert.deepEqual(servicio.lectura().nodos.find(n => n.id === 'SYN-1')!.apoyaEn, ['HE-1']);
  // Sin commit que lo diga (una Sustitución escrita a mano) se señala igual, sin fecha.
  assert.equal(lee(new Map()).nodo('SYN-1')!.apoyaEn[0]!.sustituidoEl, null);
});

test('kb-nodo dice qué preguntas de discrepancia discuten un registro y cuáles discutían al hecho que sustituye, con su título', () => {
  const pregunta = (id: string, title: string, extra: Record<string, unknown>) => registro(id, { type: 'question', title, state: 'open', subtype: 'discrepancy', ...extra });
  const registros = [
    registro('HE-1'), registro('HE-2', { supersedes: ['HE-1'] }), registro('HE-3'),
    pregunta('Q-1', '¿Qué cifra vale?', { affects: ['HE-1', 'HE-3'] }),
  ];
  const servicio = createGrafoService({ registros: () => registros, store: almacen({}), ...reloj });
  const q = { id: 'Q-1', titulo: '¿Qué cifra vale?' };
  const dice = (id: string) => { const n = servicio.nodo(id)!; return [n.discutidoPor, n.discutidoAntes]; };
  assert.deepEqual(dice('HE-3'), [[q], []]);
  assert.deepEqual(dice('HE-2'), [[], [q]]);
  assert.deepEqual(dice('Q-1'), [[], []]);
  assert.deepEqual(servicio.lectura().nodos.find(n => n.id === 'HE-3')!.discutidoPor, ['Q-1']);
});

test('una unidad archivada no tiene siguiente repaso', () => {
  const servicio = createGrafoService({
    registros: () => [registro('HE-1')], ...reloj,
    store: almacen({ units: [unit({ id: 'U1', createdAt: at(0), status: 'archivada' })], tasks: [task({ registros: ['HE-1'] })], attempts: [intento(0)] }),
  });
  assert.equal(servicio.nodo('HE-1')!.siguiente, null);
  assert.equal(servicio.nodo('HE-1')!.peldano, 'producido', 'la evidencia archivada sigue contando');
});

test('corregir un intento invalida la lectura', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'estudio-grafo-op-'));
  const kbDir = fs.mkdtempSync(path.join(os.tmpdir(), 'estudio-grafo-kb-'));
  const almacenDir = fs.mkdtempSync(path.join(os.tmpdir(), 'estudio-grafo-almacen-'));
  const previo = { kb: process.env.ESTUDIO_KB_DIR, kbol: process.env.ESTUDIO_KBOL_DIR, almacen: process.env.KBOL_ALMACEN };
  process.env.ESTUDIO_KB_DIR = kbDir;
  process.env.ESTUDIO_KBOL_DIR = kbDir;
  process.env.KBOL_ALMACEN = almacenDir;
  fakeKbol(t);
  const repo = openKbRepo({ kbDir, kbolDir: kbDir, uv: UV_FALSO }, () => at(0));
  await repo.ensureInitialized();
  await repo.commit([
    { path: 'kb/hechos/HE-1.md', text: renderRecord(hecho('HE-1', 'Uno') as never, '# Uno') },
  ], 'Añade un hecho');
  const estudio = crearEstudio({
    dataDirectory: path.join(root, 'data'), signal: new AbortController().signal, avisar() {}, recomendacionesActivas: () => true,
    learning: { getSession: () => null, listSessions: () => [] },
    inference: { async catalog() { return { slots: {} }; }, async complete() { throw new Error('sin modelo'); } } as unknown as Inferencia,
  } as unknown as Parameters<typeof crearEstudio>[0]);
  t.after(() => {
    estudio.detener();
    for (const [clave, valor] of [['ESTUDIO_KB_DIR', previo.kb], ['ESTUDIO_KBOL_DIR', previo.kbol], ['KBOL_ALMACEN', previo.almacen]] as const) {
      if (valor === undefined) delete process.env[clave]; else process.env[clave] = valor;
    }
    for (const dir of [root, kbDir, almacenDir]) fs.rmSync(dir, { recursive: true, force: true });
  });
  const call = async <T>(name: string, input?: unknown) => await estudio.operaciones[name]!(input) as T;
  const u = await call<{ id: string }>('crear-unidad', { title: 'Bombas' });
  const store = openStudyStore(path.join(root, 'data', 'study'));
  store.saveTask(task({ id: 'tx', unitId: u.id, registros: ['HE-1'] }), null);
  store.saveAttempt(frozen('x', { id: 'ax', unitId: u.id, taskId: 'tx', openedAt: at(0), frozenAt: at(0, 11) }), null);

  const antes = await call<{ nodos: { id: string; peldano: string }[] }>('kb-grafo');
  assert.equal(antes.nodos.find(n => n.id === 'HE-1')!.peldano, 'capturado');
  await call('autoevaluar', { attemptId: 'ax', fidelity: 2 });
  const despues = await call<{ nodos: { id: string; peldano: string }[] }>('kb-grafo');
  assert.equal(despues.nodos.find(n => n.id === 'HE-1')!.peldano, 'producido');
  const detalle = await call<{ pruebas: { attemptId: string; nota: number }[] }>('kb-nodo', { id: 'HE-1' });
  assert.deepEqual(detalle.pruebas.map(p => [p.attemptId, p.nota]), [['ax', 2]]);
  assert.equal(await call('kb-nodo', { id: 'nada' }), null);
  await assert.rejects(call('kb-nodo', { id: 'HE-1', extra: 1 }), /not allowed/);
});

test('la etapa de una unidad practicada no es nueva, y a evidenciaUnidad solo llegan los hechos de su unidad', () => {
  const pedidos: string[] = [];
  const lectura = createGrafoService({
    registros: () => ['HE-1', 'HE-2', 'HE-3'].map(id => registro(id)), ...reloj,
    store: almacen({
      units: [unit({ id: 'U1', title: 'Bombas', createdAt: at(0) }), unit({ id: 'U2', title: 'Otra', createdAt: at(0) })],
      nacimientos: [nacido('HE-1', 'U1'), nacido('HE-2', 'U1'), nacido('HE-3', 'U1')],
      tasks: [task({ registros: ['HE-1'] })], attempts: [intento(0), intento(INTERVALS[0])], hechosPedidos: pedidos,
    }),
  }).lectura();
  const unidades = aplanar(lectura.areas).flatMap(a => a.unidades);
  assert.ok(unidades.length > 0 && unidades.every(u => u.unidadId === 'U1' && u.etapa.kind !== 'nueva'), 'la unidad practicada sale con su etapa');
  assert.ok(pedidos.length > 0 && pedidos.every(id => id === 'U1'), `solo se piden los hechos de la unidad relacionada: ${pedidos}`);
});

test('una unidad localizar no tiene siguiente repaso', () => {
  const servicio = createGrafoService({
    registros: () => [registro('HE-1')], ...reloj,
    store: almacen({ units: [unit({ id: 'U1', createdAt: at(0), policy: 'localizar' })], tasks: [task({ registros: ['HE-1'] })], attempts: [intento(0)] }),
  });
  assert.equal(servicio.nodo('HE-1')!.siguiente, null);
});

test('pruebasSinRegistro cuenta solo las pruebas de la unidad que no declaran registros', () => {
  const lectura = (tasks: PracticeTask[]) => aplanar(createGrafoService({
    registros: () => ['HE-1', 'HE-2'].map(id => registro(id)), ...reloj,
    store: almacen({
      units: [unit({ id: 'U1', title: 'Bombas', createdAt: at(0) })], nacimientos: [nacido('HE-1', 'U1'), nacido('HE-2', 'U1')],
      tasks, attempts: [intento(0, { taskId: 't1' }), intento(1, { taskId: 't2' })],
    }),
  }).lectura().areas).flatMap(a => a.unidades);
  assert.ok(lectura([task({ id: 't1', registros: ['HE-1'] }), task({ id: 't2', registros: ['HE-2'] })]).every(u => u.pruebasSinRegistro === 0), 'todo declara registros');
  assert.ok(lectura([task({ id: 't1', registros: ['HE-1'] }), task({ id: 't2' })]).every(u => u.pruebasSinRegistro === 1), 'un intento sin registros');
  assert.ok(lectura([task({ id: 't1', registros: [] }), task({ id: 't2' })]).every(u => u.pruebasSinRegistro === 2), 'registros vacíos cuentan como sin registros');
});
