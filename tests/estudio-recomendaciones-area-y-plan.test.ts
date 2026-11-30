/**
 * Recomendaciones del tutor, «Plan en riesgo ante un hito» (lo que queda antes del hito no cabe al ritmo de las últimas cuatro semanas, con un
 * cambio del plan que redacta el modelo económico), «Tema abandonado» (una unidad empezada, sin práctica con éxito y sin actividad en dos semanas mientras se
 * avanza en otras) y «Priorizar un área» (el tema con peor dominio mientras la práctica va sobre todo a otro, con un cambio del plan que
 * lo sube, sin modelo). Estudio construido y sus operaciones llamadas por nombre, el almacén real en una carpeta temporal y solo el reloj y la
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
  motivo: { visto: string; recomendado: string }; conversacionId: string | null; propuestaId: string | null;
}
interface Contexto { content: string; details: { tipo: string; titulo: string; lineas: string[]; unidadId: string | null } }
interface Chat { id: string; title: string; updatedAt: string; messages: number }

const HORA = 3_600_000;
const DIA = 24 * HORA;
const AHORA = Date.parse('2026-11-30T09:00:00.000Z');
const fechaEn = (dias: number) => new Date(AHORA + dias * DIA).toISOString().slice(0, 10);

async function fixture(t: TestContext, { economico = true }: { economico?: boolean } = {}) {
  t.mock.timers.reset();
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: AHORA });
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'estudio-recomendaciones-area-y-plan-'));
  const dataDirectory = path.join(root, 'data');
  const chats = new Map<string, Chat>();
  let modelo = 0;
  /** Lo que el modelo económico simulado responde, en orden, y lo que se le pidió. */
  const respuestas: (() => string)[] = [];
  const peticiones: { user: string }[] = [];
  const estudio = crearEstudio({
    dataDirectory, signal: new AbortController().signal, avisar: () => {}, recomendacionesActivas: () => true,
    learning: {
      getSession: (id: string) => { const c = chats.get(id); return c ? { id: c.id, title: c.title, createdAt: c.updatedAt, updatedAt: c.updatedAt, messages: [] } : null; },
      listSessions: () => [...chats.values()].map(c => ({ id: c.id, title: c.title, createdAt: c.updatedAt, updatedAt: c.updatedAt, kind: 'teach', messageCount: c.messages, busy: false })),
    },
    inference: {
      async catalog() { return { slots: economico ? { cheap: { model: { provider: 'test', id: 'barato' } } } : {} }; },
      async complete(request: { context: { messages: { content: string }[] } }) {
        modelo++;
        peticiones.push({ user: request.context.messages[0]!.content });
        const siguiente = respuestas.shift();
        if (!siguiente) throw new Error('sin respuesta preparada');
        return { stopReason: 'stop', content: [{ type: 'text', text: siguiente() }], usage: { input: 120, output: 40, cacheRead: 0, cacheWrite: 0 } };
      },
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
  const asentarLista = vigentes;
  const hablarlo = async (chatId: string, recomendacionId: string) => {
    const contexto = await call<Contexto>('contexto-conversacion', { chatId, tipo: 'recomendacion', recomendacionId });
    chats.set(chatId, { id: chatId, title: contexto.details.titulo, updatedAt: new Date().toISOString(), messages: 1 });
    return contexto;
  };
  const libro = (): unknown[] => {
    try { return fs.readFileSync(path.join(dataDirectory, 'propuestas-del-tutor.jsonl'), 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l) as unknown); } catch { return []; }
  };
  const cambios = () => store.listProposals() as unknown as { id: string; ops: unknown[]; rationale: string; status: string }[];
  return { call, store, vigentes, asentarLista, hablarlo, usosDelModelo: () => modelo, respuestas, peticiones, libro, cambios };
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

interface Plan { id: string; ids: Record<string, string> }
/** Un plan activo con los elementos dados («tema:A», «tarea:Leer»), en ese orden y ninguno hecho; cada tema tiene ya su unidad. */
async function planCon(f: F, objetivo: string, elementos: string[]): Promise<Plan> {
  // «hito:Final@2026-12-20» lleva la fecha tras la arroba.
  const partes = elementos.map(e => { const [tipo, resto] = e.split(':') as [string, string]; const [titulo, fecha] = resto.split('@') as [string, string | undefined]; return { tipo, titulo, fecha }; });
  const creado = await f.call<{ id: string; revision: number }>('crear-plan', { goal: objetivo });
  const hecho = await f.call<{ id: string; elementos: { id: string; titulo: string }[] }>('cambiar-plan', {
    id: creado.id, expectedRevision: creado.revision,
    ops: partes.map(e => ({ op: 'add', tipo: e.tipo, titulo: e.titulo, ...(e.fecha ? { fecha: e.fecha } : {}) })),
  });
  const ids = Object.fromEntries(hecho.elementos.map(e => [e.titulo, e.id]));
  for (const e of partes.filter(x => x.tipo === 'tema')) await f.call('trabajar-tema', { planId: hecho.id, elementoId: ids[e.titulo] });
  return { id: hecho.id, ids };
}
/** Intentos calificados en la unidad del tema; salvo que se diga otra cosa, con éxito (fidelidad 3). */
async function trabajar(f: F, plan: Plan, tema: string, intentos: Sembrado[]): Promise<void> {
  const unidad = f.store.getPlan(plan.id)!.elementos.find(e => e.id === plan.ids[tema])!.unitId!;
  await sembrar(f, unidad, intentos.map(i => ({ fidelidad: 3, ...i })));
}
const priorizar = async (f: F, plan: Plan) => (await f.vigentes()).find(v => v.ancla.id === plan.id && v.tipo === 'priorizar-area') ?? null;
const malo = (haceDias: number): Sembrado => ({ fidelidad: 1, haceDias });
const casiTodoAA: Sembrado[] = [{ haceDias: 5 }, { haceDias: 4 }, { haceDias: 3 }, { haceDias: 2 }, { haceDias: 1 }];

test('si casi toda la práctica va a un tema y otro tiene el peor dominio, propone subirlo al principio de lo pendiente, sin modelo', async t => {
  const f = await fixture(t);
  const p = await planCon(f, 'Álgebra', ['tarea:Leer', 'tema:A', 'tema:B']);
  await trabajar(f, p, 'A', casiTodoAA);
  await trabajar(f, p, 'B', [malo(12), malo(10)]);
  const r = (await priorizar(f, p))!;
  assert.ok(r, 'hay recomendación de priorizar un área');
  assert.deepEqual(r.ancla, { tipo: 'plan', id: p.id });
  assert.equal(r.elementoId, p.ids['B']);
  assert.match(r.motivo.visto, /5 de tus 7 intentos en «Álgebra» fueron de «A», mientras «B» es el tema con menos práctica con éxito: 0 de sus 2 últimos intentos/);
  assert.match(r.motivo.recomendado, /subir «B» al principio de lo pendiente/);
  assert.deepEqual(f.cambios().find(c => c.id === r.propuestaId)!.ops, [{ op: 'move', elementoId: p.ids['B'], index: 0 }]);
  assert.equal(f.usosDelModelo(), 0);
  assert.deepEqual(f.libro(), []);
});

test('fronteras: la mitad exacta no basta; con tres intentos en la ventana no, con cuatro sí; si el peor ya es el primer pendiente no', async t => {
  const mitad = await fixture(t);
  const pm = await planCon(mitad, 'Álgebra', ['tema:A', 'tema:B']);
  await trabajar(mitad, pm, 'A', [{ haceDias: 3 }, { haceDias: 2 }, { haceDias: 1 }]);
  await trabajar(mitad, pm, 'B', [malo(6), malo(5), malo(4)]);
  assert.equal(await priorizar(mitad, pm), null, 'con la mitad exacta no hay tema dominante');

  const tres = await fixture(t);
  const pt = await planCon(tres, 'Álgebra', ['tarea:Leer', 'tema:A', 'tema:B']);
  await trabajar(tres, pt, 'A', [{ haceDias: 2 }, { haceDias: 1 }]);
  await trabajar(tres, pt, 'B', [malo(3)]);
  assert.equal(await priorizar(tres, pt), null, 'con tres intentos no basta');

  const fuera = await fixture(t);
  const pf = await planCon(fuera, 'Álgebra', ['tarea:Leer', 'tema:A', 'tema:B']);
  await trabajar(fuera, pf, 'A', [{ haceDias: 3 }, { haceDias: 2 }, { haceDias: 1 }]);
  await trabajar(fuera, pf, 'B', [malo(40)]);
  assert.equal(await priorizar(fuera, pf), null, 'un intento fuera de la ventana no cuenta');

  const cuatro = await fixture(t);
  const pc = await planCon(cuatro, 'Álgebra', ['tarea:Leer', 'tema:A', 'tema:B']);
  await trabajar(cuatro, pc, 'A', [{ haceDias: 3 }, { haceDias: 2 }, { haceDias: 1 }]);
  await trabajar(cuatro, pc, 'B', [malo(3)]);
  assert.ok(await priorizar(cuatro, pc), 'con cuatro intentos sí');

  const primero = await fixture(t);
  const pp = await planCon(primero, 'Álgebra', ['tema:B', 'tema:A']);
  await trabajar(primero, pp, 'A', casiTodoAA);
  await trabajar(primero, pp, 'B', [malo(12), malo(10)]);
  assert.equal(await priorizar(primero, pp), null, 'el peor ya es el primer pendiente');
});

test('aplicar su Propuesta acepta la recomendación y no toca la vigente de otro plan', async t => {
  const f = await fixture(t, { economico: false });
  const otro = await planCon(f, 'Geometría', ['tarea:Dibujar']);
  const p = await planCon(f, 'Álgebra', ['tarea:Leer', 'tema:A', 'tema:B']);
  await trabajar(f, p, 'A', casiTodoAA);
  await trabajar(f, p, 'B', [malo(12), malo(10)]);
  const vigentes = await f.vigentes();
  const r = vigentes.find(v => v.tipo === 'priorizar-area')!;
  const ajena = vigentes.find(v => v.ancla.id === otro.id)!;
  assert.ok(r && ajena, 'cada plan tiene la suya');
  await f.call('aplicar-propuesta', { id: r.propuestaId });
  const despues = await f.call<Recomendacion[]>('recomendaciones');
  assert.equal(despues.some(v => v.id === r.id), false, 'ya no está vigente');
  assert.equal(f.store.getRecomendacion(r.id)!.estado, 'aceptada');
  assert.equal(despues.some(v => v.id === ajena.id), true, 'la del otro plan sigue vigente');
  assert.deepEqual(f.store.getPlan(p.id)!.elementos.map(e => e.titulo), ['B', 'Leer', 'A']);
});

test('«Hablarlo» habla del tema y del cambio pendiente', async t => {
  const f = await fixture(t);
  const p = await planCon(f, 'Álgebra', ['tarea:Leer', 'tema:A', 'tema:B']);
  await trabajar(f, p, 'A', casiTodoAA);
  await trabajar(f, p, 'B', [malo(12), malo(10)]);
  const r = (await priorizar(f, p))!;
  const contexto = await f.hablarlo('chat-2', r.id);
  assert.equal(contexto.details.titulo, 'Priorizar «B»');
  assert.equal(contexto.details.tipo, 'recomendacion');
  assert.equal(contexto.details.unidadId, null);
  assert.match(contexto.content, /«Álgebra»/);
  assert.match(contexto.content, /still pending his decision/);
  assert.equal(f.store.getRecomendacion(r.id)!.estado, 'aceptada');
});

const enRiesgo = async (f: F, plan: Plan) => (await f.asentarLista()).find(v => v.ancla.id === plan.id && v.tipo === 'plan-en-riesgo') ?? null;
const movimientoDeC = (p: Plan) => () => JSON.stringify({ ops: [{ op: 'move', elementoId: p.ids['C'], index: 3 }], rationale: 'C puede ir después.' });
/** Una unidad aparte con intentos en los días dados: cada uno es un día estudiado. */
async function estudiando(f: F, haceDias: number[]): Promise<void> {
  const otra = await f.call<{ id: string }>('crear-unidad', { title: 'Ritmo' });
  await sembrar(f, otra.id, haceDias.map(d => ({ haceDias: d })));
}
const conTresPendientes = (dias: number) => ['tema:A', 'tema:B', 'tarea:C', `hito:Final@${fechaEn(dias)}`];

test('lo que queda antes del hito no cabe al ritmo de cuatro semanas: recomendación con el cambio que redacta el modelo', async t => {
  const f = await fixture(t);
  await estudiando(f, [9, 2]);
  const p = await planCon(f, 'Álgebra', conTresPendientes(41));
  f.respuestas.push(movimientoDeC(p));
  const r = (await enRiesgo(f, p))!;
  assert.ok(r, 'hay recomendación de plan en riesgo');
  assert.equal(r.tipo, 'plan-en-riesgo');
  assert.deepEqual(r.ancla, { tipo: 'plan', id: p.id });
  assert.equal(r.elementoId, p.ids['Final']);
  assert.match(r.motivo.visto, /Antes del hito «Final» de «Álgebra» \(\d{4}-\d\d-\d\d, dentro de 41 días\) quedan 3 elementos sin hacer, y en las últimas cuatro semanas estudiaste 2 días: a ese ritmo serían unos 2 días de estudio hasta entonces\./);
  assert.match(r.motivo.recomendado, /^Te propongo ajustar el plan/);
  assert.ok(r.propuestaId, 'trae el cambio del modelo');
  assert.deepEqual(f.cambios().find(c => c.id === r.propuestaId)!.ops, [{ op: 'move', elementoId: p.ids['C'], index: 3 }]);
  assert.equal(f.peticiones.length, 1);
  assert.match(f.peticiones[0]!.user, /Milestone: id=/);
  assert.doesNotMatch(f.peticiones[0]!.user, /Weak topics before it/);
});

test('en singular: «1 día», «1 elemento» y, con menos de un día de ritmo, «menos de un día de estudio»', async t => {
  const f = await fixture(t);
  await estudiando(f, [2]);
  const p = await planCon(f, 'Álgebra', ['tema:A', `hito:Final@${fechaEn(1)}`]);
  const r = (await enRiesgo(f, p))!;
  assert.ok(r, 'hay recomendación de plan en riesgo');
  assert.match(r.motivo.visto, /Antes del hito «Final» de «Álgebra» \(\d{4}-\d\d-\d\d, dentro de 1 día\) queda 1 elemento sin hacer, y en las últimas cuatro semanas estudiaste 1 día: a ese ritmo serían menos de un día de estudio hasta entonces\./);
});

test('una unidad abandonada que también sería el tema rezagado de un plan solo tiene una tarjeta', async t => {
  const f = await fixture(t);
  const p = await planCon(f, 'Álgebra', ['tarea:Leer', 'tema:A', 'tema:B']);
  await trabajar(f, p, 'A', casiTodoAA);
  await trabajar(f, p, 'B', [malo(20), malo(18)]);
  const vigentes = await f.vigentes();
  const unidadB = f.store.getPlan(p.id)!.elementos.find(e => e.id === p.ids['B'])!.unitId!;
  assert.equal(vigentes.filter(v => v.ancla.id === unidadB || v.elementoId === p.ids['B']).length, 1, 'una sola tarjeta sobre B');
  assert.ok(vigentes.some(v => v.tipo === 'tema-abandonado' && v.ancla.id === unidadB), 'la de B es la de tema abandonado');
  assert.equal(vigentes.some(v => v.tipo === 'priorizar-area'), false);
});

test('frontera: con 42 días (3·28 = 2·42) no hay riesgo; con 41 sí', async t => {
  const cabe = await fixture(t);
  await estudiando(cabe, [9, 2]);
  const pc = await planCon(cabe, 'Álgebra', conTresPendientes(42));
  assert.equal(await enRiesgo(cabe, pc), null, 'a 42 días cabe');

  const justo = await fixture(t);
  await estudiando(justo, [9, 2]);
  const pj = await planCon(justo, 'Álgebra', conTresPendientes(41));
  justo.respuestas.push(movimientoDeC(pj));
  assert.ok(await enRiesgo(justo, pj), 'a 41 días no cabe');
});

test('sin días estudiados en cuatro semanas, o con el hito hoy, no hay riesgo', async t => {
  const sin = await fixture(t);
  const ps = await planCon(sin, 'Álgebra', conTresPendientes(41));
  assert.equal(await enRiesgo(sin, ps), null, 'sin ritmo no hay cálculo');

  const antiguo = await fixture(t);
  await estudiando(antiguo, [40]);
  const pa = await planCon(antiguo, 'Álgebra', conTresPendientes(41));
  assert.equal(await enRiesgo(antiguo, pa), null, 'un día fuera de las cuatro semanas no cuenta');

  const hoy = await fixture(t);
  await estudiando(hoy, [9, 2]);
  const ph = await planCon(hoy, 'Álgebra', conTresPendientes(0));
  assert.equal(await enRiesgo(hoy, ph), null, 'con el hito hoy no hay plazo que medir');
});

test('una respuesta que añade elementos es un fallo: vigente sin Propuesta y fallo en el libro', async t => {
  const f = await fixture(t);
  await estudiando(f, [9, 2]);
  const p = await planCon(f, 'Álgebra', conTresPendientes(41));
  f.respuestas.push(() => JSON.stringify({ ops: [{ op: 'add', tipo: 'tarea', titulo: 'Repaso', index: 1 }], rationale: 'Más repaso.' }));
  const r = (await enRiesgo(f, p))!;
  assert.ok(r, 'sigue vigente');
  assert.equal(r.propuestaId, null);
  assert.deepEqual(f.cambios(), []);
  assert.deepEqual(f.libro().map(l => (l as { resultado: string }).resultado), ['fallo']);
});

test('«Hablarlo» habla del hito en riesgo', async t => {
  const f = await fixture(t);
  await estudiando(f, [9, 2]);
  const p = await planCon(f, 'Álgebra', conTresPendientes(41));
  f.respuestas.push(movimientoDeC(p));
  const r = (await enRiesgo(f, p))!;
  const contexto = await f.hablarlo('chat-3', r.id);
  assert.equal(contexto.details.titulo, 'Plan en riesgo antes de «Final»');
  assert.equal(contexto.details.tipo, 'recomendacion');
  assert.equal(contexto.details.unidadId, null);
  assert.match(contexto.content, /«Álgebra»/);
  assert.match(contexto.content, /milestone/);
  assert.match(contexto.content, /still pending his decision/);
  assert.equal(f.store.getRecomendacion(r.id)!.estado, 'aceptada');
});
