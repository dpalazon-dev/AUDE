/**
 * Recomendaciones del tutor, la Propuesta de capacidad y criterio de «Cambiar de enfoque» (ticket 23 de agente-proactivo): cuando el
 * problema es cómo está definida la unidad, el modelo económico redacta la sugerencia que la unidad ya sabe guardar, y la recomendación la
 * referencia. Estudio construido y sus operaciones llamadas por nombre, el almacén real en una carpeta temporal y solo el reloj y la
 * inferencia simulados.
 */
import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { crearEstudio } from '../src/estudio/estudio.ts';
import { answerHash } from '../src/estudio/practice/schema.ts';
import { TOPE_DE_LLAMADAS_POR_DIA } from '../src/estudio/recomendaciones/libro-recomendaciones.ts';
import { LIMITE_DE_CAPACIDAD, LIMITE_DE_CRITERIO } from '../src/estudio/recomendaciones/propuesta.ts';
import { marcaDeRecomendacion } from '../src/estudio/recomendaciones/registro.ts';
import { openStudyStore } from '../src/estudio/study/store.ts';

interface Recomendacion {
  id: string; tipo: string; ancla: { tipo: string; id: string }; elementoId: string | null; estado: string; cerradaEn: string | null;
  caducidad: string | null; conversacionId: string | null; propuestaId: string | null;
}
interface Unidad { id: string; revision: number; capability: string; criterion: string; status: string; sugerencia?: { capability: string; criterion: string; chatId: string; estado: string } }

const HORA = 3_600_000;
const DIA = 24 * HORA;
const AHORA = Date.parse('2026-11-30T09:00:00.000Z');

type Respuesta = string | Error;
interface Peticion { purpose: string; model: { provider: string; id: string }; user: string; system: string }

async function fixture(t: TestContext, { economico = true, antes }: { economico?: boolean; antes?: (dataDirectory: string) => void } = {}) {
  // Varias pruebas montan más de un Estudio seguido: el reloj simulado vuelve a empezar en cada uno.
  t.mock.timers.reset();
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: AHORA });
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'estudio-recomendaciones-capacidad-'));
  const dataDirectory = path.join(root, 'data');
  antes?.(dataDirectory);
  const peticiones: Peticion[] = [];
  const respuestas: (() => Respuesta | Promise<Respuesta>)[] = [];
  const ajustes = { recomendaciones: true };
  const estudio = crearEstudio({
    dataDirectory, signal: new AbortController().signal, avisar: () => {}, recomendacionesActivas: () => ajustes.recomendaciones,
    learning: { getSession: () => null, listSessions: () => [] },
    inference: {
      async catalog() { return { slots: economico ? { cheap: { model: { provider: 'test', id: 'barato' } } } : {} }; },
      async complete(request: { purpose: string; model: { provider: string; id: string }; context: { systemPrompt: string; messages: { content: string }[] } }) {
        peticiones.push({ purpose: request.purpose, model: request.model, user: request.context.messages[0]!.content, system: request.context.systemPrompt });
        const siguiente = respuestas.shift();
        if (!siguiente) throw new Error('sin respuesta preparada');
        const r = await siguiente();
        if (r instanceof Error) throw r;
        return { stopReason: 'stop', content: [{ type: 'text', text: r }], usage: { input: 120, output: 40, cacheRead: 0, cacheWrite: 0 } };
      },
    },
  } as unknown as Parameters<typeof crearEstudio>[0]);
  const store = openStudyStore(path.join(dataDirectory, 'study'));
  t.after(() => { estudio.detener(); fs.rmSync(root, { recursive: true, force: true }); });
  const call = async <T>(name: string, input?: unknown) => await estudio.operaciones[name]!(input) as T;
  const vigentes = () => call<Recomendacion[]>('recomendaciones');
  const vigente = async () => (await vigentes())[0] ?? null;
  /** Deja que termine la llamada simulada y vuelve a leer: la recomendación se hace vigente cuando la Propuesta está o falla. */
  const asentar = async () => { for (let i = 0; i < 8; i++) await new Promise(r => setImmediate(r)); return vigente(); };
  const libro = (): Record<string, unknown>[] => {
    try { return fs.readFileSync(path.join(dataDirectory, 'propuestas-del-tutor.jsonl'), 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l) as Record<string, unknown>); } catch { return []; }
  };
  return { ajustes, estudio, call, store, vigente, asentar, avanzar: (ms: number) => t.mock.timers.tick(ms), respuestas, peticiones, libro, dataDirectory, registro: () => store.listRecomendaciones() as unknown as Recomendacion[], unidad: (id: string) => store.getUnit(id) as unknown as Unidad };
}
type F = Awaited<ReturnType<typeof fixture>>;

type Fallo = 'acceso' | 'precision' | 'estructural' | 'discriminacion' | 'aplicacion' | 'transferencia';
let contador = 0;
/** Guarda intentos calificados (el más antiguo primero, a un día entre sí) y avisa con una escritura del dominio, que es como llegan al tutor. */
async function sembrar(f: F, unidadId: string, fallos: (Fallo | null)[]): Promise<void> {
  const taskId = `tarea-${unidadId}`;
  if (!f.store.getTask(taskId)) {
    f.store.saveTask({ id: taskId, revision: 1, unitId: unidadId, kind: 'libre', prompt: 'Explica', cues: ['1', '2', '3', '4', '5'], reference: 'r', rubric: ['r'], createdAt: new Date().toISOString(), model: { provider: 'p', id: 'm' } }, null);
  }
  fallos.forEach((fallo, orden) => {
    const abierto = new Date(Date.now() - (fallos.length - orden) * DIA);
    const congelado = new Date(abierto.getTime() + 10 * 60_000).toISOString();
    f.store.saveAttempt({
      id: `intento-${++contador}`, revision: 1, unitId: unidadId, taskId, taskKind: 'libre', openedAt: abierto.toISOString(), confidence: 50, cueLevel: 0, cueLevelAtFreeze: 0,
      answer: 'a', answerHash: answerHash('a'), frozenAt: congelado, status: 'graded', contextLabel: 'libre', judgments: [],
      grades: [{ fidelity: 3, use: null, failureType: fallo, gradedAt: congelado, correction: false }],
    } as never, null);
  });
  await f.call('crear-unidad', { title: `Evento ${++contador}` });
}

const respuesta = (capability = 'Distinguir un vector de un escalar en un enunciado.', criterion = 'Ante cinco enunciados, clasifica cada magnitud sin error y justifica cada una en una frase.') => JSON.stringify({ capability, criterion });

/** Una unidad con una definición difusa y tres intentos seguidos fallados en lo mismo. */
async function atascada(f: F, fallo: Fallo = 'discriminacion', titulo = 'Vectores') {
  const u = await f.call<Unidad>('crear-unidad', { title: titulo, capability: 'Entender los vectores', criterion: 'Sé qué son' });
  await sembrar(f, u.id, [fallo, fallo, fallo]);
  return u;
}

/** La recomendación vigente con su Propuesta redactada por el modelo simulado. */
async function conPropuesta(f: F, texto = respuesta()) {
  f.respuestas.push(() => texto);
  const u = await atascada(f);
  assert.equal(await f.vigente(), null, 'mientras el modelo redacta, la recomendación espera');
  const r = (await f.asentar())!;
  assert.ok(r, 'vigente cuando la Propuesta está');
  return { u, r };
}

test('si el problema es la definición, la recomendación espera a la capacidad y el criterio que redacta el modelo económico y los referencia: es la sugerencia de la unidad', async t => {
  const f = await fixture(t);
  const { u, r } = await conPropuesta(f);
  assert.equal(r.tipo, 'cambiar-enfoque');
  assert.deepEqual(r.ancla, { tipo: 'unidad', id: u.id });
  assert.equal(r.propuestaId, u.id, 'la Propuesta es la sugerencia de la unidad');
  const unidad = f.unidad(u.id);
  assert.deepEqual([unidad.sugerencia!.estado, unidad.sugerencia!.chatId], ['pendiente', marcaDeRecomendacion(r.id)]);
  assert.deepEqual([unidad.sugerencia!.capability, unidad.sugerencia!.criterion], ['Distinguir un vector de un escalar en un enunciado.', 'Ante cinco enunciados, clasifica cada magnitud sin error y justifica cada una en una frase.']);
  assert.deepEqual([unidad.capability, unidad.criterion], ['Entender los vectores', 'Sé qué son'], 'nada cambia hasta que quien estudia acepta');
  // Una sola llamada, con el modelo económico y propósito de fondo, con la definición y los intentos de la unidad.
  assert.equal(f.peticiones.length, 1);
  assert.deepEqual([f.peticiones[0]!.purpose, f.peticiones[0]!.model], ['background', { provider: 'test', id: 'barato' }]);
  assert.match(f.peticiones[0]!.user, /Entender los vectores/);
  assert.match(f.peticiones[0]!.user, /Sé qué son/);
  assert.match(f.peticiones[0]!.user, /could not tell similar ideas apart/);
  // Con Propuesta, la segunda frase es corta y apunta a ella.
  assert.equal((r as unknown as { motivo: { recomendado: string } }).motivo.recomendado, 'Te propongo precisar la capacidad y el criterio de la unidad; acéptalo si te encaja, o háblalo con el tutor.');
  // Más evaluaciones no repiten la llamada.
  f.avanzar(10_000);
  await f.vigente(); await f.vigente();
  assert.equal(f.peticiones.length, 1);
  // El libro: una línea con el tipo y la unidad como objeto.
  const [linea] = f.libro();
  assert.deepEqual([f.libro().length, linea!.tipo, linea!.objeto, linea!.resultado, linea!.model], [1, 'cambiar-enfoque', u.id, 'propuesta', 'test/barato']);
});

test('«estructural» también es de definición; los demás patrones y fallos no traen Propuesta de capacidad: la llamada solo pide el diagnóstico', async t => {
  const estructural = await fixture(t);
  estructural.respuestas.push(() => respuesta());
  await atascada(estructural, 'estructural');
  await estructural.vigente();
  assert.ok((await estructural.asentar())!.propuestaId);
  const precision = await fixture(t);
  precision.respuestas.push(() => JSON.stringify({ diagnosis: 'Fallas en los datos concretos.' }));
  await atascada(precision, 'precision');
  await precision.vigente();
  const r = (await precision.asentar())!;
  assert.equal(r.tipo, 'cambiar-enfoque');
  assert.equal(r.propuestaId, null);
  assert.equal(precision.peticiones.length, 1);
  assert.doesNotMatch(precision.peticiones[0]!.system, /"capability"/, 'sin definición que rehacer, no se pide capacidad ni criterio');
  assert.equal(precision.unidad(r.ancla.id).sugerencia, undefined);
});

test('la recomendación muestra la capacidad y el criterio con «Aceptar» (la función de la sugerencia, con la revisión de la unidad); «Por decidir» y la página de la unidad no la repiten', async t => {
  const f = await fixture(t);
  const { u, r } = await conPropuesta(f);
  const { surface } = (await f.call<{ surface: { createSurface: { components: Record<string, unknown>[] } } }>('superficie', { componente: 'RecomendacionDelTutor', id: r.id }))!;
  const raiz = surface.createSurface.components[0]!;
  assert.deepEqual(raiz.propuesta, ['Capacidad: Distinguir un vector de un escalar en un enunciado.', 'Criterio: Ante cinco enunciados, clasifica cada magnitud sin error y justifica cada una en una frase.']);
  assert.equal(raiz.propuestaDe, 'capacidad');
  assert.deepEqual(raiz.aplicar, { functionCall: { '@call': 'aceptarCapacidad', args: { id: u.id, revision: f.unidad(u.id).revision } } });
  assert.deepEqual((await f.call<{ sugerencias: unknown[] }>('por-decidir')).sugerencias, []);
  assert.equal((await f.call<{ sugerencia: unknown }>('unidad', { id: u.id })).sugerencia, null);
});

test('aceptar la sugerencia acepta la recomendación, aplica la definición y no vuelve a recomendar lo mismo hasta un intento nuevo', async t => {
  const f = await fixture(t);
  const { u, r } = await conPropuesta(f);
  await f.call('aceptar-sugerencia', { id: u.id, expectedRevision: f.unidad(u.id).revision });
  assert.equal(await f.vigente(), null);
  const cerrada = f.registro().find(x => x.id === r.id)!;
  assert.deepEqual([cerrada.estado, cerrada.conversacionId, cerrada.caducidad], ['aceptada', null, null]);
  assert.equal(f.unidad(u.id).capability, 'Distinguir un vector de un escalar en un enunciado.');
  // El patrón sigue en pie con los mismos intentos, pero ya está atendido: no vuelve a salir pasadas las horas.
  f.avanzar(2 * HORA);
  assert.equal(await f.vigente(), null);
  await f.asentar();
  assert.equal(f.registro().length, 1);
});

test('descartar la recomendación descarta su sugerencia, sin tocar la definición', async t => {
  const f = await fixture(t);
  const { u, r } = await conPropuesta(f);
  await f.call('descartar-recomendacion', { id: r.id });
  assert.equal(f.registro().find(x => x.id === r.id)!.estado, 'descartada');
  assert.equal(f.unidad(u.id).sugerencia!.estado, 'descartada');
  assert.equal(f.unidad(u.id).capability, 'Entender los vectores');
  assert.deepEqual((await f.call<{ sugerencias: unknown[] }>('por-decidir')).sugerencias, []);
});

test('descartar la sugerencia donde sea descarta la recomendación', async t => {
  const f = await fixture(t);
  const { u, r } = await conPropuesta(f);
  await f.call('descartar-sugerencia', { id: u.id, expectedRevision: f.unidad(u.id).revision });
  assert.equal(await f.vigente(), null);
  assert.equal(f.registro().find(x => x.id === r.id)!.estado, 'descartada');
});

test('si la recomendación caduca, su sugerencia deja de estar pendiente y la definición queda como estaba', async t => {
  const f = await fixture(t);
  const { u, r } = await conPropuesta(f);
  f.ajustes.recomendaciones = false;
  f.estudio.alCambiarAjustes();
  f.avanzar(300);
  assert.equal(await f.vigente(), null);
  assert.equal(f.registro().find(x => x.id === r.id)!.estado, 'caducada');
  assert.equal(f.unidad(u.id).sugerencia!.estado, 'descartada');
  assert.equal(f.unidad(u.id).capability, 'Entender los vectores');
  // La misma clave no vuelve a llamar en el día: si la candidata vuelve, reutiliza lo redactado con una sugerencia nueva.
  f.ajustes.recomendaciones = true;
  f.estudio.alCambiarAjustes();
  f.avanzar(300);
  const nueva = (await f.asentar())!;
  assert.notEqual(nueva.id, r.id);
  assert.equal(f.peticiones.length, 1, 'sin segunda llamada');
  assert.deepEqual([f.unidad(u.id).sugerencia!.estado, f.unidad(u.id).sugerencia!.chatId, f.unidad(u.id).sugerencia!.capability], ['pendiente', marcaDeRecomendacion(nueva.id), 'Distinguir un vector de un escalar en un enunciado.']);
});

test('si otra sugerencia sustituye a la suya, la recomendación caduca y no toca la ajena', async t => {
  const f = await fixture(t);
  const { u, r } = await conPropuesta(f);
  const actual = f.store.getUnit(u.id)!;
  f.store.saveUnit({ ...actual, revision: actual.revision + 1, sugerencia: { capability: 'Otra', criterion: 'Otra', chatId: 'chat-del-tutor', createdAt: new Date().toISOString(), estado: 'pendiente' } }, actual.revision);
  await f.call('crear-unidad', { title: 'Evento' });
  assert.equal(await f.vigente(), null);
  const cerrada = f.registro().find(x => x.id === r.id)!;
  assert.deepEqual([cerrada.estado, cerrada.caducidad], ['caducada', 'disparador']);
  assert.deepEqual([f.unidad(u.id).sugerencia!.estado, f.unidad(u.id).sugerencia!.chatId], ['pendiente', 'chat-del-tutor']);
});

test('«Hablarlo» acepta la recomendación y la sugerencia vuelve a «Por decidir» y a la página de la unidad, con sus líneas en el contexto', async t => {
  const f = await fixture(t);
  const { u, r } = await conPropuesta(f);
  const contexto = await f.call<{ content: string }>('contexto-conversacion', { chatId: 'chat-1', tipo: 'recomendacion', recomendacionId: r.id });
  assert.match(contexto.content, /Distinguir un vector de un escalar/);
  assert.match(contexto.content, /clasifica cada magnitud sin error/);
  const cerrada = f.registro().find(x => x.id === r.id)!;
  assert.deepEqual([cerrada.estado, cerrada.conversacionId], ['aceptada', 'chat-1']);
  assert.deepEqual((await f.call<{ sugerencias: { unitId: string }[] }>('por-decidir')).sugerencias.map(s => s.unitId), [u.id]);
  assert.ok((await f.call<{ sugerencia: unknown }>('unidad', { id: u.id })).sugerencia);
});

test('sin modelo económico la recomendación sale con la conversación, como siempre: sin llamadas, sin libro y sin sugerencia', async t => {
  const f = await fixture(t, { economico: false });
  const u = await atascada(f);
  await f.vigente();
  const r = (await f.asentar())!;
  assert.equal(r.tipo, 'cambiar-enfoque');
  assert.equal(r.propuestaId, null);
  assert.equal(f.peticiones.length, 0);
  assert.deepEqual(f.libro(), []);
  assert.equal(f.unidad(u.id).sugerencia, undefined);
});

test('un fallo del modelo deja la recomendación vigente sin Propuesta y queda en el libro; un solo intento', async t => {
  const f = await fixture(t);
  f.respuestas.push(() => new Error('429'));
  const u = await atascada(f);
  await f.vigente();
  const r = (await f.asentar())!;
  assert.equal(r.propuestaId, null);
  assert.deepEqual(f.libro().map(l => l.resultado), ['fallo']);
  assert.equal(f.peticiones.length, 1);
  assert.equal(f.unidad(u.id).sugerencia, undefined);
});

test('una respuesta que no pasa la validación (campos, tipos, longitudes) se descarta entera: fallo y sin Propuesta', async t => {
  const malas: [string, string][] = [
    ['no es JSON', 'Te propongo esto y lo otro'],
    ['falta el criterio', JSON.stringify({ capability: 'Distinguir vectores' })],
    ['campo que no es texto', JSON.stringify({ capability: 'Distinguir vectores', criterion: 5 })],
    ['solo una vacía', respuesta('Distinguir vectores', '')],
    ['capacidad demasiado larga', respuesta('x'.repeat(LIMITE_DE_CAPACIDAD + 1))],
    ['criterio demasiado largo', respuesta('Distinguir vectores', 'x'.repeat(LIMITE_DE_CRITERIO + 1))],
  ];
  for (const [caso, texto] of malas) {
    const f = await fixture(t);
    f.respuestas.push(() => texto);
    const u = await atascada(f);
    await f.vigente();
    const r = (await f.asentar())!;
    assert.equal(r.propuestaId, null, caso);
    assert.deepEqual(f.libro().map(l => l.resultado), ['fallo'], caso);
    assert.equal(f.unidad(u.id).sugerencia, undefined, caso);
  }
});

test('si el modelo ve la definición bien, o la deja igual, no hay Propuesta y la llamada queda como «sin-propuesta»', async t => {
  for (const texto of [respuesta('', ''), respuesta('Entender los vectores', 'Sé qué son')]) {
    const f = await fixture(t);
    f.respuestas.push(() => texto);
    await atascada(f);
    await f.vigente();
    assert.equal((await f.asentar())!.propuestaId, null);
    assert.deepEqual(f.libro().map(l => l.resultado), ['sin-propuesta']);
  }
});

test('comparte el libro, el tope diario y el corte por fallos con «Preparar un hito»: agotados, no se llama y todo sigue como sin Propuesta', async t => {
  const hoy = '2026-11-30';
  const base = { at: `${hoy}T08:00:00.000Z`, dia: hoy, tipo: 'preparar-hito', objeto: 'x', resultado: 'propuesta', model: 'test/barato', input: 1, output: 1, cacheRead: 0, cacheWrite: 0, ms: 1 };
  const tope = await fixture(t, { antes: d => { fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(d, 'propuestas-del-tutor.jsonl'), Array.from({ length: TOPE_DE_LLAMADAS_POR_DIA }, () => JSON.stringify(base)).join('\n') + '\n'); } });
  await atascada(tope);
  await tope.vigente();
  assert.equal((await tope.asentar())!.propuestaId, null);
  assert.equal(tope.peticiones.length, 0);
  assert.equal(tope.libro().length, TOPE_DE_LLAMADAS_POR_DIA);

  const corte = await fixture(t, { antes: d => { fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(d, 'propuestas-del-tutor-fallos.json'), JSON.stringify({ dia: hoy, n: 3 })); } });
  await atascada(corte);
  await corte.vigente();
  assert.equal((await corte.asentar())!.propuestaId, null);
  assert.equal(corte.peticiones.length, 0);

  // Y a la inversa: un fallo aquí cuenta para el corte de los dos tipos.
  const comun = await fixture(t);
  comun.respuestas.push(() => new Error('500'));
  await atascada(comun);
  await comun.vigente(); await comun.asentar();
  assert.equal(JSON.parse(fs.readFileSync(path.join(comun.dataDirectory, 'propuestas-del-tutor-fallos.json'), 'utf8')).n, 1);
});

test('si la unidad ya tiene una sugerencia pendiente, «Cambiar de enfoque» no se dispara y no se llama al modelo', async t => {
  const f = await fixture(t);
  const u = await f.call<Unidad>('crear-unidad', { title: 'Vectores', capability: 'Entender los vectores', criterion: 'Sé qué son' });
  const actual = f.store.getUnit(u.id)!;
  f.store.saveUnit({ ...actual, revision: actual.revision + 1, sugerencia: { capability: 'Otra', criterion: 'Otra', chatId: 'chat-del-tutor', createdAt: new Date().toISOString(), estado: 'pendiente' } }, actual.revision);
  await sembrar(f, u.id, ['discriminacion', 'discriminacion', 'discriminacion']);
  assert.equal(await f.vigente(), null);
  await f.asentar();
  assert.equal(await f.vigente(), null);
  assert.equal(f.peticiones.length, 0);
  assert.deepEqual(f.registro(), []);
  // Tampoco si el patrón no es de definición: esa decisión ya espera a quien estudia.
  const otra = await f.call<Unidad>('crear-unidad', { title: 'Matrices' });
  const o = f.store.getUnit(otra.id)!;
  f.store.saveUnit({ ...o, revision: o.revision + 1, sugerencia: { capability: 'Otra', criterion: 'Otra', chatId: 'chat-del-tutor', createdAt: new Date().toISOString(), estado: 'pendiente' } }, o.revision);
  await sembrar(f, otra.id, ['precision', 'precision', 'precision']);
  assert.equal(await f.vigente(), null);
  // Una vez decidida (descartada), la unidad vuelve a ser candidata.
  await f.call('descartar-sugerencia', { id: u.id, expectedRevision: f.unidad(u.id).revision });
  f.respuestas.push(() => respuesta());
  await f.vigente();
  assert.ok((await f.asentar())!.propuestaId);
});

test('la llamada no bloquea: mientras dura no hay recomendación y, al terminar, se hace vigente; una unidad archivada mientras tanto la deja sin Propuesta', async t => {
  const f = await fixture(t);
  let soltar: (texto: string) => void = () => {};
  f.respuestas.push(() => new Promise<string>(resolver => { soltar = resolver; }));
  const u = await atascada(f);
  assert.equal(await f.vigente(), null);
  await f.asentar();
  assert.equal(await f.call('hoy') !== undefined, true, 'el resto de Estudio responde mientras tanto');
  await f.call('archivar-unidad', { id: u.id, expectedRevision: f.unidad(u.id).revision });
  soltar(respuesta());
  assert.equal(await f.asentar(), null);
  assert.equal(f.unidad(u.id).sugerencia, undefined);
});

test('una sugerencia sobrescrita desde un chat no queda oculta: sale en «Por decidir» y en la unidad aunque la recomendación siga vigente', async t => {
  const f = await fixture(t);
  const { u } = await conPropuesta(f);
  const actual = f.store.getUnit(u.id)!;
  f.store.saveUnit({ ...actual, revision: actual.revision + 1, sugerencia: { capability: 'Del chat', criterion: 'Del chat', chatId: 'chat-del-tutor', createdAt: new Date().toISOString(), estado: 'pendiente' } }, actual.revision);
  assert.deepEqual((await f.call<{ sugerencias: { capacidad: string }[] }>('por-decidir')).sugerencias.map(x => x.capacidad), ['Del chat']);
  assert.equal((await f.call<{ sugerencia: { capacidad: string } | null }>('unidad', { id: u.id })).sugerencia!.capacidad, 'Del chat');
});

test('«Hablarlo» sin Propuesta también calla la unidad hasta un intento calificado nuevo', async t => {
  const f = await fixture(t, { economico: false });
  await atascada(f);
  await f.vigente();
  const r = (await f.asentar())!;
  assert.equal(r.propuestaId, null);
  await f.call('contexto-conversacion', { chatId: 'chat-1', tipo: 'recomendacion', recomendacionId: r.id });
  assert.equal(f.registro().find(x => x.id === r.id)!.estado, 'aceptada');
  f.avanzar(2 * HORA);
  assert.equal(await f.vigente(), null);
  await f.asentar();
  assert.equal(f.registro().length, 1);
});
