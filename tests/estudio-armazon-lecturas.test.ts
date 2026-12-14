/**
 * Lecturas del armazón de estudio (ticket 02): el plan del espacio activo para
 * la barra lateral y la lectura completa de una unidad para su página, ambas
 * llamadas por nombre como las vistas, con Estudio activado. Las reglas del
 * ciclo sobre hechos están en `hechos-ciclo.test.ts`.
 */
import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { addDays, localDate } from '../src/estudio/calendar.ts';
import { crearEstudio } from '../src/estudio/estudio.ts';
import { openStudyStore, type StudyStore } from '../src/estudio/study/store.ts';
import { answerHash } from '../src/estudio/practice/schema.ts';

interface Chat { id: string; title: string; updatedAt: string; messages: number }

async function fixture(t: TestContext) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'estudio-armazon-'));
  const controller = new AbortController();
  const chats = new Map<string, Chat>();
  const dataDirectory = path.join(root, 'data');
  const estudio = crearEstudio({
    dataDirectory, signal: controller.signal, avisar() {}, recomendacionesActivas: () => true,
    learning: {
      getSession: (id: string) => {
        const c = chats.get(id);
        return c ? { id: c.id, title: c.title, createdAt: c.updatedAt, updatedAt: c.updatedAt, messages: [] } : null;
      },
      listSessions: () => [...chats.values()].map(c => ({ id: c.id, title: c.title, createdAt: c.updatedAt, updatedAt: c.updatedAt, kind: 'teach', messageCount: c.messages, busy: false })),
    },
    inference: { async catalog() { return { slots: {} }; }, async complete() { throw new Error('sin modelo en estas pruebas'); } },
  } as unknown as Parameters<typeof crearEstudio>[0]);
  // El mismo directorio que abre Estudio: sirve para sembrar documentos, cuadernos e intentos.
  const store = openStudyStore(path.join(dataDirectory, 'study'));
  t.after(() => { estudio.detener(); fs.rmSync(root, { recursive: true, force: true }); });
  const call = async <T>(name: string, input?: unknown) => await estudio.operaciones[name]!(input) as T;
  const tool = (name: string) => estudio.herramientas({ chatId: 'chat-t', agent: 'teacher' }).find(x => x.name === name)!;
  return { call, store, chats, tool };
}

type Unit = { id: string; revision: number; title: string };
type Grupo = 'hecho' | 'pendiente' | 'vacio';
interface Lectura {
  id: string; revision: number; titulo: string; estado: string; capacidad: string; criterio: string; plan: { id: string; objetivo: string } | null;
  sugerencia: { capacidad: string; criterio: string } | null;
  tipo: string | null; practica: string | null; practicaEfectiva: string;
  etapa: { kind: string; label: string };
  ciclo: { orientar: Grupo; exponer: Grupo; reconstruir: Grupo; mantener: Grupo };
  volcado: { texto: string; fecha: string; origen: string } | null;
  fuentes: { documentoId: string | null; titulo: string; localizador: string | null; capturas: number; ultimaCaptura: string | null; reconstruida: boolean }[];
  notas: { texto: string; simbolo: string | null; localizador: string; cuaderno: string }[];
  cuadernos: { id: string; titulo: string; tipo: string; notas: number; preguntas: number; actualizado: string }[];
  preguntas: { pregunta: string; cuaderno: string }[];
  intentos: { id: string; fecha: string; tarea: string; estado: string; fidelidad: number | null }[];
  proximoRepaso: string | null;
  traza: { attemptId: string; effect: string; days: number | null; eligible: boolean; success: boolean; horizon: { date: string; title: string; from: number; fraction: number } | null }[];
  conversaciones: { id: string; title: string }[];
}
interface ElementoLeido { id: string; tipo: string; titulo: string; hecho: boolean; fecha: string | null; unidad: { id: string; titulo: string; estado: string; ciclo: Lectura['ciclo'] } | null }
interface LecturaPlanes {
  planes: { id: string; revision: number; objetivo: string; estado: string; origen: string; hechos: number; total: number; elementos: ElementoLeido[]; cambios: { id: string; descripcion: string[]; motivo: string; caducado: string | null }[] }[];
  sinPlan: { id: string; titulo: string; propuesta: boolean; ciclo: Lectura['ciclo'] }[];
}

const hace = (minutos: number) => new Date(Date.now() - minutos * 60_000).toISOString();
/** Un instante unos segundos en el futuro: posterior a cualquier hecho registrado ahora. */
const despues = (segundos: number) => new Date(Date.now() + segundos * 1000).toISOString();

function documento(store: StudyStore, id: string, title: string, areaId: string | null) {
  store.saveDocument({
    id, revision: 1, title, path: `C:/${id}.pdf`, status: 'listo', error: null, startedAt: hace(600), finishedAt: hace(590),
    original: { sha256: 'a'.repeat(64), bytes: 10 }, doclingSha256: null, estructuraSha256: 'b'.repeat(64), paginas: 12, contraste: null, revisar: [], areaId,
  }, null);
}

function notaDeFuente(store: StudyStore, documentId: string, notas: number, updatedAt: string, areaId: string | null) {
  store.saveNotebook({
    id: `nb-${documentId}`, revision: 1, title: 'Notas de la fuente', kind: 'fuente', unitId: null, documentId,
    blocks: Array.from({ length: notas }, (_, i) => ({ id: `b${i}`, kind: 'nota' as const, symbol: null, text: `nota ${i}`, locator: `p. ${i + 1}`, quote: '' })),
    createdAt: updatedAt, updatedAt, areaId,
  }, null);
}

function intento(store: StudyStore, unitId: string, id: string, frozenAt: string, graded: boolean, sourceOpened = false) {
  store.saveTask({ id: `t-${id}`, revision: 1, unitId, kind: 'libre', prompt: 'Explica', cues: ['1', '2', '3', '4', '5'], reference: 'r', rubric: ['r'], createdAt: frozenAt, model: { provider: 'p', id: 'm' } }, null);
  store.saveAttempt({
    id, revision: 1, unitId, taskId: `t-${id}`, taskKind: 'libre', openedAt: frozenAt, confidence: 50,
    cueLevel: sourceOpened ? 6 : 0, cueLevelAtFreeze: sourceOpened ? 6 : 0, answer: 'a', answerHash: answerHash('a'), frozenAt,
    status: graded ? 'graded' : 'frozen', contextLabel: 'libre', judgments: [],
    grades: graded ? [{ fidelity: 3, use: null, failureType: null, gradedAt: frozenAt, correction: false }] : [],
  }, null);
}

async function espacio(f: Awaited<ReturnType<typeof fixture>>, name: string): Promise<string> {
  const area = await f.call<{ id: string }>('crear-espacio', { name });
  await f.call('activar-espacio', { areaId: area.id });
  return area.id;
}

type F = Awaited<ReturnType<typeof fixture>>;

async function planCon(f: F, titulos: string[], criterio = true): Promise<Unit[]> {
  const plan = await f.call<{ id: string }>('crear-plan', { goal: 'Dominar grafos' });
  if (titulos.length) await f.call('cambiar-plan', { id: plan.id, expectedRevision: 1, ops: titulos.map(titulo => ({ op: 'add', tipo: 'tema', titulo })) });
  const units: Unit[] = [];
  for (const e of f.store.getPlan(plan.id)!.elementos) {
    const u = await f.call<Unit>('trabajar-tema', { planId: plan.id, elementoId: e.id });
    units.push(await f.call<Unit>('editar-unidad', { id: u.id, expectedRevision: u.revision, capability: `Explicar ${e.titulo}`, ...(criterio ? { criterion: 'Lo explico sin mirar' } : {}) }));
  }
  return units;
}

test('la lectura de una unidad trae capacidad, criterio, tipo, etapa, ciclo, fuentes, notas, preguntas, intentos, repaso y conversaciones', async t => {
  const f = await fixture(t);
  const area = await espacio(f, 'Grafos');
  let [unit] = await planCon(f, ['Caminos mínimos']);
  unit = await f.call<Unit>('editar-unidad', { id: unit!.id, expectedRevision: unit!.revision, kind: 'procedimiento' });
  documento(f.store, 'doc-1', 'Cormen', area);
  unit = await f.call<Unit>('vincular-documento', { unitId: unit!.id, expectedRevision: unit!.revision, documentId: 'doc-1', locator: 'cap. 24' });
  await f.call('registrar-fuente-trabajada', { unitId: unit!.id, documentId: 'doc-1', capturas: 3 });
  const cuaderno = await f.call<{ id: string; revision: number }>('crear-cuaderno', { title: 'Mis notas de Dijkstra', kind: 'libre', unitId: unit!.id });
  await f.call('guardar-cuaderno', {
    id: cuaderno.id, expectedRevision: cuaderno.revision, unitId: unit!.id, title: 'Mis notas de Dijkstra', kind: 'libre',
    blocks: [
      { id: 'n1', kind: 'nota', symbol: '→', text: 'Relaja aristas en orden de distancia', locator: 'p. 3', quote: '' },
      { id: 'q1', kind: 'recuperacion', question: '¿Por qué falla con pesos negativos?', answer: 'Porque…' },
    ],
  });
  intento(f.store, unit!.id, 'a1', new Date(Date.now() + 1000).toISOString(), true);
  f.chats.set('chat-u', { id: 'chat-u', title: 'Dudas de Dijkstra', updatedAt: hace(30), messages: 2 });
  f.store.saveConversation({ id: 'chat-u', revision: 1, briefing: null, briefedAt: null, summary: null, summaryOf: null, summarizedAt: null, summaryError: null, areaId: area, unitId: null, origen: null }, null);
  // Un vínculo por el tráfico de herramientas no se puede sembrar sin transcripción: basta con la unidad nacida en la conversación.
  const actual = f.store.getUnit(unit!.id)!;
  f.store.saveUnit({ ...actual, revision: actual.revision + 1, origin: { kind: 'tutor', chatId: 'chat-u' } }, actual.revision);

  const u = await f.call<Lectura>('unidad', { id: unit!.id });
  assert.equal(u.titulo, 'Caminos mínimos');
  assert.equal(u.capacidad, 'Explicar Caminos mínimos');
  assert.equal(u.criterio, 'Lo explico sin mirar');
  assert.equal(u.estado, 'activa');
  assert.equal(u.tipo, 'procedimiento');
  assert.equal(u.practica, null);
  assert.equal(u.practicaEfectiva, 'ejecutar');
  assert.equal(u.etapa.kind, 'intervalo');
  assert.equal(u.fuentes.length, 1);
  assert.match(u.fuentes[0]!.ultimaCaptura ?? '', /^\d{4}-\d{2}-\d{2}T/);
  assert.deepEqual({ ...u.fuentes[0], ultimaCaptura: null }, { path: 'documento:doc-1', documentoId: 'doc-1', titulo: 'Cormen', paginas: 12, localizador: 'cap. 24', capturas: 3, ultimaCaptura: null, reconstruida: true });
  assert.equal(u.volcado, null);
  assert.deepEqual(u.notas.map(n => [n.simbolo, n.texto, n.localizador, n.cuaderno]), [['→', 'Relaja aristas en orden de distancia', 'p. 3', 'Mis notas de Dijkstra']]);
  assert.deepEqual(u.preguntas.map(q => [q.pregunta, q.cuaderno]), [['¿Por qué falla con pesos negativos?', 'Mis notas de Dijkstra']]);
  assert.deepEqual(u.cuadernos.map(c => [c.id, c.titulo, c.tipo, c.notas, c.preguntas]), [[cuaderno.id, 'Mis notas de Dijkstra', 'libre', 1, 1]]);
  assert.deepEqual(u.intentos.map(i => [i.id, i.tarea, i.estado, i.fidelidad]), [['a1', 'libre', 'graded', 3]]);
  assert.match(u.proximoRepaso ?? '', /^\d{4}-\d{2}-\d{2}$/);
  assert.deepEqual(u.conversaciones.map(c => [c.id, c.title]), [['chat-u', 'Dudas de Dijkstra']]);
  assert.deepEqual(u.ciclo, { orientar: 'pendiente', exponer: 'hecho', reconstruir: 'hecho', mantener: 'hecho' });
});

test('la lectura de una unidad trae la traza del regulador, del intento más reciente al más antiguo, con el efecto de cada uno', async t => {
  const f = await fixture(t);
  await espacio(f, 'Grafos');
  const [unit] = await planCon(f, ['Caminos mínimos']);
  assert.deepEqual((await f.call<Lectura>('unidad', { id: unit!.id })).traza, [], 'sin intentos no hay traza');
  intento(f.store, unit!.id, 'a1', hace(3000), true);
  intento(f.store, unit!.id, 'a2', hace(1000), true);
  const u = await f.call<Lectura>('unidad', { id: unit!.id });
  assert.deepEqual(u.traza.map(e => [e.attemptId, e.effect, e.days, e.eligible, e.success]), [['a2', 'intervalo', 7, true, true], ['a1', 'intervalo', 2, true, true]]);
});

/** Añade un hito al plan de la unidad, antes o después de su tema, y devuelve la fecha local de hoy desplazada. */
function hitoEnElPlan(f: F, planId: string, hito: { fecha?: string; hecho?: boolean; antes?: boolean }) {
  const plan = f.store.getPlan(planId)!;
  const elemento = { id: 'hito-1', tipo: 'hito' as const, titulo: 'Examen parcial', hecho: hito.hecho ?? false, ...(hito.fecha ? { fecha: hito.fecha } : {}) };
  f.store.savePlan({ ...plan, revision: plan.revision + 1, elementos: hito.antes ? [elemento, ...plan.elementos] : [...plan.elementos, elemento] }, plan.revision);
}
const enDias = (n: number) => addDays(localDate(new Date().toISOString(), 'Europe/Madrid'), n);

async function repasoConHito(t: TestContext, hito: { fecha?: string; hecho?: boolean; antes?: boolean } | null) {
  const f = await fixture(t);
  await espacio(f, 'Grafos');
  const [unit] = await planCon(f, ['Caminos mínimos']);
  if (hito) hitoEnElPlan(f, f.store.listPlans()[0]!.id, hito);
  intento(f.store, unit!.id, 'a1', hace(3000), true);
  intento(f.store, unit!.id, 'a2', hace(1000), true);
  const u = await f.call<Lectura>('unidad', { id: unit!.id });
  const ruta = await f.call<{ unitId: string; dueDate: string | null }[]>('ruta');
  return { u, ruta: ruta.find(r => r.unitId === unit!.id)! };
}

test('un hito con fecha a continuación del tema acorta el repaso, que aparece en la lectura, en la ruta y en la traza', async t => {
  const sin = await repasoConHito(t, null);
  const { u, ruta } = await repasoConHito(t, { fecha: enDias(5) });
  assert.deepEqual(sin.u.traza.map(e => e.days), [7, 2], 'sin hito, la escalera de siempre');
  assert.ok(u.proximoRepaso! < sin.u.proximoRepaso!, 'el repaso cae antes');
  assert.deepEqual(u.traza.map(e => [e.attemptId, e.days]), [['a2', 1], ['a1', 2]], 'el primer repaso cae antes del hito y no se toca');
  assert.deepEqual(u.traza.map(e => e.horizon && [e.horizon.title, e.horizon.date, e.horizon.from, e.horizon.fraction]), [['Examen parcial', enDias(5), 7, 0.2], null]);
  assert.equal(ruta.dueDate, u.proximoRepaso, 'la ruta y la lectura dicen lo mismo');
});

test('sin hito, con el hito antes del tema, sin fecha, hecho o ya vencido, el calendario es el de siempre', async t => {
  const sin = await repasoConHito(t, null);
  assert.equal(sin.u.traza.every(e => e.horizon === null), true);
  for (const hito of [{ fecha: enDias(5), antes: true }, {}, { fecha: enDias(5), hecho: true }, { fecha: enDias(-5) }]) {
    const con = await repasoConHito(t, hito);
    assert.equal(con.u.proximoRepaso, sin.u.proximoRepaso, JSON.stringify(hito));
    assert.deepEqual(con.u.traza.map(e => [e.days, e.horizon]), sin.u.traza.map(e => [e.days, null]), JSON.stringify(hito));
  }
});

test('una unidad que no nació de un tema no tiene hito, aunque haya hitos con fecha en otro plan', async t => {
  const f = await fixture(t);
  await espacio(f, 'Grafos');
  const [enPlan] = await planCon(f, ['Caminos mínimos']);
  hitoEnElPlan(f, f.store.listPlans()[0]!.id, { fecha: enDias(5) });
  const suelta = await f.call<Unit>('crear-unidad', { title: 'Suelta', capability: 'Explicar algo', criterion: 'Lo explico sin mirar' });
  intento(f.store, suelta.id, 'b1', hace(3000), true);
  intento(f.store, suelta.id, 'b2', hace(1000), true);
  assert.deepEqual((await f.call<Lectura>('unidad', { id: suelta.id })).traza.map(e => [e.days, e.horizon]), [[7, null], [2, null]]);
  assert.ok(enPlan);
});

test('una unidad de otro espacio no se lee mientras ese espacio no está activo; con «Todos», sí', async t => {
  const f = await fixture(t);
  await espacio(f, 'Grafos');
  const [unit] = await planCon(f, ['Caminos mínimos']);
  const otro = await espacio(f, 'Física');
  await assert.rejects(async () => f.call('unidad', { id: unit!.id }), /no existe/);
  await f.call('activar-espacio', { areaId: null });
  assert.equal((await f.call<Lectura>('unidad', { id: unit!.id })).titulo, 'Caminos mínimos');
  assert.ok(otro);
  await assert.rejects(async () => f.call('unidad', { id: 'nada' }), /no existe/);
});

test('el ciclo de una unidad sin nada empieza con orientar pendiente y el resto sin empezar', async t => {
  const f = await fixture(t);
  await espacio(f, 'Grafos');
  const [unit] = await planCon(f, ['Caminos mínimos']);
  const u = await f.call<Lectura>('unidad', { id: unit!.id });
  assert.deepEqual(u.ciclo, { orientar: 'pendiente', exponer: 'vacio', reconstruir: 'vacio', mantener: 'vacio' });
  assert.deepEqual([u.fuentes, u.notas, u.preguntas, u.cuadernos, u.intentos, u.conversaciones], [[], [], [], [], [], []]);
  assert.equal(u.etapa.kind, 'nueva');
  assert.equal(u.proximoRepaso, null);
});

test('una fuente trabajada deja la reconstrucción pendiente hasta un intento posterior sin abrir la fuente', async t => {
  const f = await fixture(t);
  const area = await espacio(f, 'Grafos');
  let [unit] = await planCon(f, ['Caminos mínimos']);
  documento(f.store, 'doc-1', 'Cormen', area);
  documento(f.store, 'doc-2', 'Sedgewick', area);
  unit = await f.call<Unit>('vincular-documento', { unitId: unit!.id, expectedRevision: unit!.revision, documentId: 'doc-1' });
  unit = await f.call<Unit>('vincular-documento', { unitId: unit!.id, expectedRevision: unit!.revision, documentId: 'doc-2' });
  intento(f.store, unit!.id, 'antes', hace(300), false);
  await f.call('registrar-fuente-trabajada', { unitId: unit!.id, documentId: 'doc-1', capturas: 2 });

  let u = await f.call<Lectura>('unidad', { id: unit!.id });
  assert.deepEqual(u.fuentes.map(s => [s.titulo, s.capturas, s.reconstruida]), [['Cormen', 2, false], ['Sedgewick', 0, false]]);
  assert.equal(u.ciclo.exponer, 'hecho');
  assert.equal(u.ciclo.reconstruir, 'pendiente', 'un intento anterior a la captura no la reconstruye');

  intento(f.store, unit!.id, 'mirando', despues(1), false, true);
  u = await f.call<Lectura>('unidad', { id: unit!.id });
  assert.equal(u.ciclo.reconstruir, 'pendiente', 'abrir la fuente durante el intento no es reconstruir sin mirar');

  intento(f.store, unit!.id, 'sin-mirar', despues(2), false);
  u = await f.call<Lectura>('unidad', { id: unit!.id });
  assert.deepEqual(u.fuentes.map(s => s.reconstruida), [true, false]);
  assert.equal(u.ciclo.reconstruir, 'hecho');
  assert.equal(u.ciclo.mantener, 'vacio', 'sin intentos valorados aún no hay repaso que mantener');
  assert.deepEqual(u.intentos.map(i => i.id), ['sin-mirar', 'mirando', 'antes']);
});

test('un intento sin fuentes ni capturas ya cuenta como reconstruir y contrastar', async t => {
  const f = await fixture(t);
  await espacio(f, 'Grafos');
  const [unit] = await planCon(f, ['Caminos mínimos']);
  intento(f.store, unit!.id, 'a1', hace(10), false);
  assert.equal((await f.call<Lectura>('unidad', { id: unit!.id })).ciclo.reconstruir, 'hecho');
});

test('mantener y usar queda pendiente si la unidad está reaprendiendo', async t => {
  const f = await fixture(t);
  await espacio(f, 'Grafos');
  const [unit] = await planCon(f, ['Caminos mínimos']);
  f.store.saveTask({ id: 't1', revision: 1, unitId: unit!.id, kind: 'libre', prompt: 'p', cues: ['1', '2', '3', '4', '5'], reference: 'r', rubric: ['r'], createdAt: hace(60), model: { provider: 'p', id: 'm' } }, null);
  f.store.saveAttempt({
    id: 'a1', revision: 1, unitId: unit!.id, taskId: 't1', taskKind: 'libre', openedAt: hace(60), confidence: 90, cueLevel: 0, cueLevelAtFreeze: 0,
    answer: 'a', answerHash: answerHash('a'), frozenAt: hace(59), status: 'graded', contextLabel: 'libre', judgments: [],
    grades: [{ fidelity: 0, use: null, failureType: 'acceso', gradedAt: hace(58), correction: false }],
  }, null);
  const u = await f.call<Lectura>('unidad', { id: unit!.id });
  assert.equal(u.etapa.kind, 'reaprendiendo');
  assert.equal(u.ciclo.mantener, 'pendiente');
});

test('los planes del espacio activo traen sus elementos en orden, el ciclo de cada tema con unidad, el progreso y los cambios pendientes', async t => {
  const f = await fixture(t);
  const area = await espacio(f, 'Grafos');
  const [a, b] = await planCon(f, ['Recorridos', 'Caminos mínimos']);
  const grafos = f.store.listPlans()[0]!;
  const temaB = grafos.elementos.find(e => e.unitId === b!.id)!;
  await f.call('cambiar-plan', { id: grafos.id, expectedRevision: grafos.revision, ops: [
    { op: 'move', elementoId: temaB.id, index: 0 }, { op: 'add', tipo: 'tarea', titulo: 'Leer el Cormen' }, { op: 'add', tipo: 'hito', titulo: 'Parcial', fecha: '2027-01-20' },
  ] });
  const actual = f.store.getPlan(grafos.id)!;
  await f.call('cambiar-plan', { id: grafos.id, expectedRevision: actual.revision, ops: [{ op: 'edit', elementoId: actual.elementos[2]!.id, hecho: true }] });
  f.store.saveProposal({ id: 'c-1', revision: 1, planId: grafos.id, baseRevision: actual.revision + 1, ops: [{ op: 'remove', elementoId: temaB.id }], rationale: 'Ya lo dominas', author: 'tutor', status: 'pendiente', createdAt: hace(1) }, null);
  f.store.savePlan({ id: 'otro', revision: 1, createdAt: hace(9), updatedAt: hace(9), goal: 'Planaridad', estado: 'propuesto', elementos: [{ id: 'k', tipo: 'tema', titulo: 'Kuratowski', hecho: false }], origen: 'tutor', areaId: area }, null);

  const { planes } = await f.call<LecturaPlanes>('planes');
  assert.deepEqual(planes.map(p => [p.objetivo, p.estado, p.hechos, p.total]), [['Dominar grafos', 'activo', 1, 4], ['Planaridad', 'propuesto', 0, 1]]);
  assert.deepEqual(planes[0]!.elementos.map(e => [e.tipo, e.titulo, e.hecho, e.fecha, e.unidad?.id ?? null]), [
    ['tema', 'Caminos mínimos', false, null, b!.id], ['tema', 'Recorridos', false, null, a!.id], ['tarea', 'Leer el Cormen', true, null, null], ['hito', 'Parcial', false, '2027-01-20', null],
  ]);
  assert.deepEqual(planes[0]!.elementos[0]!.unidad!.ciclo, { orientar: 'pendiente', exponer: 'vacio', reconstruir: 'vacio', mantener: 'vacio' });
  assert.deepEqual(planes[0]!.cambios, [{ id: 'c-1', descripcion: ['Quitar el tema «Caminos mínimos»'], motivo: 'Ya lo dominas', caducado: null }]);

  await espacio(f, 'Física');
  assert.deepEqual(await f.call<LecturaPlanes>('planes'), { planes: [], sinPlan: [] });
});

test('las unidades activas que no están en ningún plan se listan aparte; las archivadas, no', async t => {
  const f = await fixture(t);
  await espacio(f, 'Grafos');
  await planCon(f, ['Recorridos']);
  await f.call('crear-unidad', { title: 'Suelta' });
  const vieja = await f.call<Unit>('crear-unidad', { title: 'Vieja' });
  await f.call('archivar-unidad', { id: vieja.id, expectedRevision: vieja.revision });
  const p = await f.call<LecturaPlanes>('planes');
  assert.deepEqual(p.sinPlan.map(u => [u.titulo, u.propuesta]), [['Suelta', false]]);
  // Archivar el plan deja su unidad sin plan.
  const plan = f.store.listPlans()[0]!;
  await f.call('editar-plan', { id: plan.id, expectedRevision: plan.revision, estado: 'archivado' });
  assert.deepEqual((await f.call<LecturaPlanes>('planes')).sinPlan.map(u => u.titulo), ['Recorridos', 'Suelta']);
});

test('la lectura de una unidad lleva el plan de su tema, también con «Todos» activo, y la sugerencia pendiente del tutor', async t => {
  const f = await fixture(t);
  await espacio(f, 'Grafos');
  const [unit] = await planCon(f, ['Recorridos']);
  const planGrafos = f.store.listPlans()[0]!.id;
  await espacio(f, 'Física');
  const suelta = await f.call<Unit>('crear-unidad', { title: 'Suelta' });
  await f.call('activar-espacio', { areaId: null });
  assert.deepEqual((await f.call<Lectura>('unidad', { id: unit!.id })).plan, { id: planGrafos, objetivo: 'Dominar grafos' });
  assert.equal((await f.call<Lectura>('unidad', { id: suelta.id })).plan, null);
  const u = f.store.getUnit(unit!.id)!;
  f.store.saveUnit({ ...u, revision: u.revision + 1, sugerencia: { capability: 'Recorrer en anchura', criterion: 'Sin mirar', chatId: 'c', createdAt: hace(1), estado: 'pendiente' } }, u.revision);
  assert.deepEqual((await f.call<Lectura>('unidad', { id: unit!.id })).sugerencia, { capacidad: 'Recorrer en anchura', criterio: 'Sin mirar' });
});

test('un registro antiguo sin hechos se lee como «sin hechos»: las notas de cuadernos no cuentan como capturas', async t => {
  const f = await fixture(t);
  const area = await espacio(f, 'Grafos');
  let [unit] = await planCon(f, ['Caminos mínimos']);
  documento(f.store, 'doc-1', 'Cormen', area);
  unit = await f.call<Unit>('vincular-documento', { unitId: unit!.id, expectedRevision: unit!.revision, documentId: 'doc-1' });
  notaDeFuente(f.store, 'doc-1', 2, hace(100), area);
  const u = await f.call<Lectura>('unidad', { id: unit!.id });
  assert.deepEqual(u.fuentes.map(s => [s.capturas, s.ultimaCaptura, s.reconstruida]), [[0, null, false]]);
  assert.deepEqual(u.ciclo, { orientar: 'pendiente', exponer: 'vacio', reconstruir: 'vacio', mantener: 'vacio' });
  assert.equal(u.volcado, null);
});

test('un cuaderno vinculado a la unidad sale en su lectura aunque aún no tenga bloques (ticket 09)', async t => {
  const f = await fixture(t);
  await espacio(f, 'Grafos');
  const [unit, otra] = await planCon(f, ['Caminos mínimos', 'Recorridos']);
  const vacio = await f.call<{ id: string }>('crear-cuaderno', { title: 'Sin título', kind: 'libre', unitId: unit!.id });
  await f.call('crear-cuaderno', { title: 'De otra unidad', kind: 'libre', unitId: otra!.id });
  await f.call('crear-cuaderno', { title: 'Suelto', kind: 'libre' });
  const u = await f.call<Lectura>('unidad', { id: unit!.id });
  assert.deepEqual(u.cuadernos.map(c => [c.id, c.titulo, c.notas, c.preguntas]), [[vacio.id, 'Sin título', 0, 0]]);
  assert.match(u.cuadernos[0]!.actualizado, /^\d{4}-\d{2}-\d{2}T/);
});

test('«abiertas»: las notas ? y ⚠ sin resolver de los cuadernos de la unidad, notas de fuente incluidas, por cuaderno más antiguo y por página', async t => {
  const f = await fixture(t);
  const area = await espacio(f, 'Grafos');
  const [unit, otra] = await planCon(f, ['Caminos mínimos', 'Recorridos']);
  documento(f.store, 'doc-1', 'Cormen', area);
  const nota = (id: string, symbol: string | null, text: string, extra: Record<string, unknown> = {}) => ({ id, kind: 'nota' as const, symbol, text, locator: '', quote: '', ...extra });
  const cuaderno = (id: string, title: string, kind: 'libre' | 'fuente', unitId: string, createdAt: string, blocks: unknown[], documentId: string | null = null) =>
    f.store.saveNotebook({ id, revision: 1, title, kind, unitId, documentId, blocks, createdAt, updatedAt: createdAt, areaId: area } as Parameters<typeof f.store.saveNotebook>[0], null);
  // El más reciente se guarda primero: el orden de la lista no es el de creación.
  cuaderno('nb-nuevo', 'Libre', 'libre', unit!.id, '2026-11-20T10:00:00.000Z', [
    nota('l1', '⚠', 'Cuidado con los empates'), nota('l2', '→', 'no es una duda'),
    nota('l3', '?', 'ya resuelta', { estado: 'resuelta', resolucion: 'sí' }), nota('l4', '?', 'sin estado guardado'),
  ]);
  cuaderno('nb-fuente', 'Notas de la fuente', 'fuente', unit!.id, '2026-11-10T10:00:00.000Z', [
    nota('f1', '?', '¿Y si hay pesos negativos?', { quote: 'Relaja cada arista una vez.', locator: 'p. 4' }),
    nota('f2', '?', '', { quote: 'Sin página', locator: 'cap. 2' }),
  ], 'doc-1');
  cuaderno('nb-otra', 'De otra unidad', 'libre', otra!.id, '2026-11-01T10:00:00.000Z', [nota('o1', '?', 'no es de esta unidad')]);

  const u = await f.call<Lectura & { abiertas: Record<string, unknown>[] }>('unidad', { id: unit!.id });
  assert.deepEqual(u.abiertas, [
    { notebookId: 'nb-fuente', blockId: 'f1', symbol: '?', texto: '¿Y si hay pesos negativos?', cita: 'Relaja cada arista una vez.', fuente: 'Cormen', documentId: 'doc-1', pagina: 4 },
    { notebookId: 'nb-fuente', blockId: 'f2', symbol: '?', texto: '', cita: 'Sin página', fuente: 'Cormen', documentId: 'doc-1', pagina: null },
    { notebookId: 'nb-nuevo', blockId: 'l1', symbol: '⚠', texto: 'Cuidado con los empates', cita: '', fuente: null, documentId: null, pagina: null },
    { notebookId: 'nb-nuevo', blockId: 'l4', symbol: '?', texto: 'sin estado guardado', cita: '', fuente: null, documentId: null, pagina: null },
  ]);
  // Resolver una nota la quita de la lectura siguiente.
  await f.call('resolver-nota', { notebookId: 'nb-nuevo', blockId: 'l1', expectedRevision: 1, resolucion: 'Lo tuve en cuenta' });
  assert.deepEqual((await f.call<{ abiertas: { blockId: string }[] }>('unidad', { id: unit!.id })).abiertas.map(a => a.blockId), ['f1', 'f2', 'l4']);
  assert.deepEqual((await f.call<{ abiertas: unknown[] }>('unidad', { id: otra!.id })).abiertas.length, 1);
});

test('exportar todas las preguntas a Anki solo lleva las del espacio activo (ticket 09)', async t => {
  const f = await fixture(t);
  const pregunta = async (title: string) => {
    const nb = await f.call<{ id: string; revision: number }>('crear-cuaderno', { title, kind: 'libre' });
    await f.call('guardar-cuaderno', { id: nb.id, expectedRevision: nb.revision, title, kind: 'libre', unitId: null, documentId: null,
      blocks: [{ id: `q-${title}`, kind: 'recuperacion', question: `¿${title}?`, answer: 'Sí' }] });
  };
  await espacio(f, 'Grafos');
  await pregunta('Dijkstra');
  await espacio(f, 'Física');
  await pregunta('Newton');
  const fisica = await f.call<{ text: string; count: number }>('exportar-anki', {});
  assert.equal(fisica.count, 1);
  assert.match(fisica.text, /¿Newton\?/);
  assert.doesNotMatch(fisica.text, /Dijkstra/);
  await f.call('activar-espacio', { areaId: null });
  assert.equal((await f.call<{ count: number }>('exportar-anki', {})).count, 2);
});

test('un cuaderno nacido de una unidad es del espacio de la unidad, aunque esté activo «Todos» (ticket 09)', async t => {
  const f = await fixture(t);
  const area = await espacio(f, 'Grafos');
  const [unit] = await planCon(f, ['Flujo máximo']);
  await f.call('activar-espacio', { areaId: null });
  const nb = await f.call<{ areaId: string | null }>('crear-cuaderno', { title: 'Ford-Fulkerson', kind: 'libre', unitId: unit!.id });
  assert.equal(nb.areaId, area);
  const suelto = await f.call<{ areaId: string | null }>('crear-cuaderno', { title: 'Suelto', kind: 'libre' });
  assert.equal(suelto.areaId, null, 'sin unidad, el del espacio activo: ninguno con «Todos»');
  await f.call('activar-espacio', { areaId: area });
  assert.deepEqual((await f.call<{ title: string }[]>('cuadernos')).map(n => n.title), ['Ford-Fulkerson']);
});

test('la lectura de una unidad dice su espacio (ticket 11)', async t => {
  const f = await fixture(t);
  const grafos = await espacio(f, 'Grafos');
  const [a] = await planCon(f, ['A']);
  assert.equal((await f.call<Lectura & { areaId: string | null }>('unidad', { id: a!.id })).areaId, grafos);
});

test('cada conversación de la unidad trae su resumen (tema, quedó abierto, siguiente) y si es anterior a los últimos mensajes (ticket 11)', async t => {
  const f = await fixture(t);
  const area = await espacio(f, 'Grafos');
  const [unit] = await planCon(f, ['Caminos mínimos']);
  const resumen = { tema: 'Dijkstra con pesos negativos', trabajado: ['relajación'], claro: [], abierto: ['¿Y Bellman-Ford?'], siguiente: 'Reconstruir sin mirar' };
  const registro = (id: string, summary: typeof resumen | null, summaryOf: string | null, summaryError: string | null = null) =>
    f.store.saveConversation({ id, revision: 1, briefing: null, briefedAt: null, summary, summaryOf, summarizedAt: summaryOf, summaryError, areaId: area, unitId: unit!.id, origen: null }, null);
  const al = hace(30);
  f.chats.set('chat-al-dia', { id: 'chat-al-dia', title: 'Al día', updatedAt: al, messages: 4 });
  registro('chat-al-dia', resumen, al);
  f.chats.set('chat-viejo', { id: 'chat-viejo', title: 'Viejo', updatedAt: hace(5), messages: 6 });
  registro('chat-viejo', resumen, hace(60));
  f.chats.set('chat-sin', { id: 'chat-sin', title: 'Sin resumen', updatedAt: hace(2), messages: 1 });
  registro('chat-sin', null, null, 'El modelo no respondió');

  type Conv = { id: string; resumen: { tema: string; abierto: string[]; siguiente: string } | null; resumenAntiguo: boolean; resumenError: string | null };
  const u = await f.call<{ conversaciones: Conv[] }>('unidad', { id: unit!.id });
  const por = new Map(u.conversaciones.map(c => [c.id, c]));
  assert.deepEqual(por.get('chat-al-dia'), { ...por.get('chat-al-dia'), resumen: { tema: resumen.tema, abierto: resumen.abierto, siguiente: resumen.siguiente }, resumenAntiguo: false, resumenError: null });
  assert.equal(por.get('chat-viejo')!.resumenAntiguo, true);
  assert.deepEqual([por.get('chat-sin')!.resumen, por.get('chat-sin')!.resumenError], [null, 'El modelo no respondió']);
});

test('estudio_estado da por cada unidad, en un plan o suelta, sus intentos valorados y el próximo repaso, o que aún no hay ninguno', async t => {
  const f = await fixture(t);
  await espacio(f, 'Grafos');
  const [practicada, virgen] = await planCon(f, ['Caminos mínimos', 'Recorridos']);
  const suelta = await f.call<Unit>('crear-unidad', { title: 'Flujos', capability: 'Explicar flujos', criterion: 'Lo explico sin mirar' });
  intento(f.store, practicada!.id, 'a1', hace(60), true);
  intento(f.store, practicada!.id, 'a2', hace(30), false);
  const estado = ((await f.tool('estudio_estado').execute('t1', {})).content[0] as { text: string }).text;
  const dia = hace(60).slice(0, 10);
  assert.match(estado, new RegExp(`unit \\[${practicada!.id}\\][^\\n]*; graded attempts: 1 \\(last ${dia}, fidelity 3/3\\); next review: \\d{4}-\\d{2}-\\d{2} \\((?:today: it is due now|overdue by \\d+ days?|in \\d+ days?)\\)\\n`));
  assert.match(estado, new RegExp(`unit \\[${virgen!.id}\\][^\\n]*; no graded attempts yet`));
  assert.match(estado, new RegExp(`Units not in any plan:[\\s\\S]*\\[${suelta.id}\\] Flujos[^\\n]*; no graded attempts yet`));
});
