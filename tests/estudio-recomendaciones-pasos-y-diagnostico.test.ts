/**
 * Recomendaciones del tutor, pasos de «Planificar una tarea» y diagnóstico de «Cambiar de enfoque» redactados por el modelo económico (ticket 28 de
 * agente-proactivo). Estudio construido y sus operaciones llamadas por nombre, el almacén real en una carpeta temporal y solo el reloj y la
 * inferencia simulados.
 */
import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { crearEstudio } from '../src/estudio/estudio.ts';
import { answerHash } from '../src/estudio/practice/schema.ts';
import { RECOMENDADO_CON_PASOS, RECOMENDADO_CON_PROPUESTA_DE_CAPACIDAD } from '../src/estudio/recomendaciones/catalogo.ts';
import { TOPE_DE_LLAMADAS_POR_DIA } from '../src/estudio/recomendaciones/libro-recomendaciones.ts';
import { LIMITE_DE_DIAGNOSTICO } from '../src/estudio/recomendaciones/propuesta.ts';
import { LIMITE_DE_PASO, parseRecomendacion } from '../src/estudio/recomendaciones/registro.ts';
import { openStudyStore } from '../src/estudio/study/store.ts';

interface Recomendacion {
  id: string; tipo: string; ancla: { tipo: string; id: string }; elementoId: string | null; estado: string; propuestaId: string | null;
  motivo: { visto: string; recomendado: string; pasos?: string[] };
}
interface Unidad { id: string; revision: number; capability: string; criterion: string; sugerencia?: { estado: string; capability: string } }
interface Plan { id: string; revision: number; elementos: { id: string; titulo: string }[] }
interface Contexto { content: string; details: { lineas: string[] } }

const DIA = 24 * 3_600_000;
const AHORA = Date.parse('2026-11-30T09:00:00.000Z');

type Respuesta = string | Error;

async function fixture(t: TestContext, { economico = true, activas = true, antes }: { economico?: boolean; activas?: boolean; antes?: (dataDirectory: string) => void } = {}) {
  t.mock.timers.reset();
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: AHORA });
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'estudio-recomendaciones-pasos-'));
  const dataDirectory = path.join(root, 'data');
  antes?.(dataDirectory);
  const peticiones: { purpose: string; model: { provider: string; id: string }; user: string; system: string }[] = [];
  const respuestas: (() => Respuesta)[] = [];
  const estudio = crearEstudio({
    dataDirectory, signal: new AbortController().signal, avisar: () => {}, recomendacionesActivas: () => activas,
    learning: { getSession: () => null, listSessions: () => [] },
    inference: {
      async catalog() { return { slots: economico ? { cheap: { model: { provider: 'test', id: 'barato' } } } : {} }; },
      async complete(request: { purpose: string; model: { provider: string; id: string }; context: { systemPrompt: string; messages: { content: string }[] } }) {
        peticiones.push({ purpose: request.purpose, model: request.model, user: request.context.messages[0]!.content, system: request.context.systemPrompt });
        const siguiente = respuestas.shift();
        if (!siguiente) throw new Error('sin respuesta preparada');
        const r = siguiente();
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
  /** Deja que termine la llamada simulada y vuelve a leer: la recomendación se hace vigente cuando lo redactado está o falla. */
  const asentar = async () => { for (let i = 0; i < 8; i++) await new Promise(r => setImmediate(r)); return vigente(); };
  const libro = (): Record<string, unknown>[] => {
    try { return fs.readFileSync(path.join(dataDirectory, 'propuestas-del-tutor.jsonl'), 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l) as Record<string, unknown>); } catch { return []; }
  };
  return { estudio, call, store, vigente, asentar, respuestas, peticiones, libro, dataDirectory, unidad: (id: string) => store.getUnit(id) as unknown as Unidad };
}
type F = Awaited<ReturnType<typeof fixture>>;

const pasos = (...p: string[]) => JSON.stringify({ steps: p });
const TRES = ['Lee el enunciado y subraya qué se pide.', 'Divide la hoja en ejercicios y ordénalos de menos a más difíciles.', 'Comprueba cada resultado contra el criterio antes de seguir.'];

/** Un plan con un tema que tiene unidad y, después, la tarea: el plan que «Planificar una tarea» recomienda. */
async function conTarea(f: F) {
  const creado = await f.call<Plan>('crear-plan', { goal: 'Dominar álgebra lineal' });
  const hecho = await f.call<Plan>('cambiar-plan', {
    id: creado.id, expectedRevision: creado.revision,
    ops: [{ op: 'add', tipo: 'tema', titulo: 'Vectores' }, { op: 'add', tipo: 'tarea', titulo: 'Resolver la hoja 1' }, { op: 'add', tipo: 'tarea', titulo: 'Leer el capítulo 2' }],
  });
  return { plan: hecho, tarea: hecho.elementos.find(e => e.titulo === 'Resolver la hoja 1')!.id, tema: hecho.elementos.find(e => e.titulo === 'Vectores')!.id };
}

let contador = 0;
type Fallo = 'acceso' | 'precision' | 'estructural' | 'discriminacion' | 'aplicacion' | 'transferencia';

/** Intentos calificados con su juicio del tutor (y una respuesta de quien estudia que el modelo no debe recibir), el más antiguo primero. */
async function sembrar(f: F, unidadId: string, fallos: Fallo[]): Promise<void> {
  const taskId = `tarea-${unidadId}`;
  if (!f.store.getTask(taskId)) {
    f.store.saveTask({ id: taskId, revision: 1, unitId: unidadId, kind: 'libre', prompt: 'Explica', cues: ['1', '2', '3', '4', '5'], reference: 'r', rubric: ['r'], createdAt: new Date().toISOString(), model: { provider: 'p', id: 'm' } }, null);
  }
  fallos.forEach((fallo, orden) => {
    const abierto = new Date(Date.now() - (fallos.length - orden) * DIA);
    const congelado = new Date(abierto.getTime() + 10 * 60_000).toISOString();
    f.store.saveAttempt({
      id: `intento-${++contador}`, revision: 1, unitId: unidadId, taskId, taskKind: 'libre', openedAt: abierto.toISOString(), confidence: 50, cueLevel: 0, cueLevelAtFreeze: 0,
      answer: 'RESPUESTA-PRIVADA-DEL-ESTUDIANTE', answerHash: answerHash('RESPUESTA-PRIVADA-DEL-ESTUDIANTE'), frozenAt: congelado, status: 'graded', contextLabel: 'libre',
      judgments: [{ fidelity: 1, failureType: fallo, rationale: 'Mezcla vector y escalar', judgedAt: congelado, model: { provider: 'p', id: 'm' } }],
      grades: [{ fidelity: 3, use: null, failureType: fallo, gradedAt: congelado, correction: false }],
    } as never, null);
  });
  await f.call('crear-unidad', { title: `Evento ${++contador}` });
}

async function atascada(f: F, fallo: Fallo) {
  const u = await f.call<Unidad>('crear-unidad', { title: 'Vectores', capability: 'Entender los vectores', criterion: 'Sé qué son' });
  await sembrar(f, u.id, [fallo, fallo, fallo]);
  return u;
}

const DIAGNOSTICO = 'Confundes vector y escalar; compara dos ejemplos resueltos lado a lado.';
const conDefinicion = (diagnosis = DIAGNOSTICO, capability = 'Distinguir un vector de un escalar.', criterion = 'Clasifica cinco magnitudes sin error.') => JSON.stringify({ diagnosis, capability, criterion });

// Planificar una tarea

test('con modelo económico, «Planificar una tarea» trae tres pasos y el plan no cambia; una sola llamada, en el libro', async t => {
  const f = await fixture(t);
  f.respuestas.push(() => pasos(...TRES));
  const { plan, tarea } = await conTarea(f);
  await f.call('trabajar-tema', { planId: plan.id, elementoId: plan.elementos[0]!.id });
  const revisionAntes = f.store.getPlan(plan.id)!.revision;
  assert.equal(await f.vigente(), null, 'mientras el modelo redacta, la recomendación espera');
  const r = (await f.asentar())!;
  assert.deepEqual([r.tipo, r.elementoId], ['planificar-tarea', tarea]);
  assert.deepEqual(r.motivo.pasos, TRES);
  assert.equal(r.motivo.recomendado, RECOMENDADO_CON_PASOS);
  assert.match(r.motivo.visto, /«Resolver la hoja 1».*«Dominar álgebra lineal»/, 'la evidencia sigue siendo de plantilla');
  assert.equal(r.propuestaId, null);
  // El plan no se toca.
  const despues = f.store.getPlan(plan.id)!;
  assert.equal(despues.revision, revisionAntes, 'el plan no cambia');
  assert.deepEqual(despues.elementos.map(e => e.titulo), ['Vectores', 'Resolver la hoja 1', 'Leer el capítulo 2']);
  // Una llamada, con el modelo económico y propósito de fondo, con la tarea, el objetivo, los vecinos y la unidad del tema.
  assert.equal(f.peticiones.length, 1);
  assert.deepEqual([f.peticiones[0]!.purpose, f.peticiones[0]!.model], ['background', { provider: 'test', id: 'barato' }]);
  assert.match(f.peticiones[0]!.user, /Dominar álgebra lineal/);
  assert.match(f.peticiones[0]!.user, />> tarea: «Resolver la hoja 1»/);
  assert.match(f.peticiones[0]!.user, /tarea: «Leer el capítulo 2»/);
  assert.match(f.peticiones[0]!.user, /Linked unit: «Vectores»/);
  // Más evaluaciones no repiten la llamada.
  await f.vigente(); await f.asentar();
  assert.equal(f.peticiones.length, 1);
  const [linea] = f.libro();
  assert.deepEqual([f.libro().length, linea!.tipo, linea!.objeto, linea!.resultado, linea!.model], [1, 'planificar-tarea', plan.id, 'propuesta', 'test/barato']);
});

test('los pasos van en la superficie de la recomendación y en el contexto de «Hablarlo»', async t => {
  const f = await fixture(t);
  f.respuestas.push(() => pasos(...TRES, 'Anota qué te ha costado.'));
  await conTarea(f);
  await f.vigente();
  const r = (await f.asentar())!;
  assert.equal(r.motivo.pasos!.length, 4);
  const { surface } = (await f.call<{ surface: { createSurface: { components: Record<string, unknown>[] } } }>('superficie', { componente: 'RecomendacionDelTutor', id: r.id }))!;
  assert.deepEqual(surface.createSurface.components[0]!.pasos, r.motivo.pasos);
  const contexto = await f.call<Contexto>('contexto-conversacion', { chatId: 'chat-1', tipo: 'recomendacion', recomendacionId: r.id });
  assert.match(contexto.content, /Steps the tutor proposed:\n1\. Lee el enunciado/);
  assert.match(contexto.content, /4\. Anota qué te ha costado\./);
  assert.match(contexto.content, /Take the steps the tutor proposed as the starting point/);
  assert.deepEqual(contexto.details.lineas.slice(2), ['1. ' + TRES[0], '2. ' + TRES[1], '3. ' + TRES[2], '4. Anota qué te ha costado.']);
});

test('un paso numerado por el modelo se limpia; una respuesta con otro número de pasos, un paso largo o sin forma se descarta entera: plantilla y fallo en el libro', async t => {
  const limpia = await fixture(t);
  limpia.respuestas.push(() => pasos('1. Lee el enunciado', '2) Divide la hoja', '- Comprueba el resultado'));
  await conTarea(limpia);
  await limpia.vigente();
  assert.deepEqual((await limpia.asentar())!.motivo.pasos, ['Lee el enunciado', 'Divide la hoja', 'Comprueba el resultado']);

  // Un rango, una hora o un decimal al inicio son del paso, no numeración.
  const conNumeros = await fixture(t);
  conNumeros.respuestas.push(() => pasos('5-10 min: lee el enunciado', '10:30 h para la hoja', '1 - Comprueba el resultado'));
  await conTarea(conNumeros);
  await conNumeros.vigente();
  assert.deepEqual((await conNumeros.asentar())!.motivo.pasos, ['5-10 min: lee el enunciado', '10:30 h para la hoja', 'Comprueba el resultado']);
  const decimal = await fixture(t);
  decimal.respuestas.push(() => pasos('1.5 h para la hoja', '2) Divide la hoja', '3. Comprueba el resultado'));
  await conTarea(decimal);
  await decimal.vigente();
  assert.deepEqual((await decimal.asentar())!.motivo.pasos, ['1.5 h para la hoja', 'Divide la hoja', 'Comprueba el resultado']);

  const malas: [string, string][] = [
    ['dos pasos', pasos('Uno', 'Dos')],
    ['cinco pasos', pasos('Uno', 'Dos', 'Tres', 'Cuatro', 'Cinco')],
    ['un paso demasiado largo', pasos('Uno', 'Dos', 'x'.repeat(LIMITE_DE_PASO + 1))],
    ['un paso vacío', pasos('Uno', 'Dos', ' ')],
    ['un paso que no es texto', JSON.stringify({ steps: ['Uno', 'Dos', 3] })],
    ['no es JSON', 'Primero lee, luego resuelve'],
  ];
  for (const [caso, texto] of malas) {
    const f = await fixture(t);
    f.respuestas.push(() => texto);
    await conTarea(f);
    await f.vigente();
    const r = (await f.asentar())!;
    assert.equal(r.motivo.pasos, undefined, caso);
    assert.match(r.motivo.recomendado, /^Te recomiendo plantearla con el tutor/, caso);
    assert.deepEqual(f.libro().map(l => l.resultado), ['fallo'], caso);
  }
});

test('sin modelo económico, o si la llamada falla, «Planificar una tarea» sale con la frase de plantilla y sin aviso', async t => {
  const sin = await fixture(t, { economico: false });
  await conTarea(sin);
  await sin.vigente();
  const a = (await sin.asentar())!;
  assert.match(a.motivo.recomendado, /^Te recomiendo plantearla con el tutor antes de empezar/);
  assert.equal(a.motivo.pasos, undefined);
  assert.deepEqual([sin.peticiones.length, sin.libro()], [0, []]);

  const falla = await fixture(t);
  falla.respuestas.push(() => new Error('429'));
  await conTarea(falla);
  await falla.vigente();
  const b = (await falla.asentar())!;
  assert.match(b.motivo.recomendado, /^Te recomiendo plantearla con el tutor antes de empezar/);
  assert.equal(b.motivo.pasos, undefined);
  assert.deepEqual(falla.libro().map(l => l.resultado), ['fallo']);
  assert.equal(falla.peticiones.length, 1, 'un solo intento');
});

test('con el tope diario agotado no se llama: la frase de plantilla', async t => {
  const hoy = '2026-11-30';
  const base = { at: `${hoy}T08:00:00.000Z`, dia: hoy, tipo: 'preparar-hito', objeto: 'x', resultado: 'propuesta', model: 'test/barato', input: 1, output: 1, cacheRead: 0, cacheWrite: 0, ms: 1 };
  const f = await fixture(t, { antes: d => { fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(d, 'propuestas-del-tutor.jsonl'), Array.from({ length: TOPE_DE_LLAMADAS_POR_DIA }, () => JSON.stringify(base)).join('\n') + '\n'); } });
  await conTarea(f);
  await f.vigente();
  const r = (await f.asentar())!;
  assert.equal(r.motivo.pasos, undefined);
  assert.equal(f.peticiones.length, 0);
  assert.equal(f.libro().length, TOPE_DE_LLAMADAS_POR_DIA);
});

// Cambiar de enfoque

test('el diagnóstico sustituye a la frase de plantilla; la evidencia sigue siendo de plantilla y la llamada solo recibe registros de la unidad', async t => {
  const f = await fixture(t);
  f.respuestas.push(() => JSON.stringify({ diagnosis: DIAGNOSTICO }));
  const u = await atascada(f, 'precision');
  await f.vigente();
  const r = (await f.asentar())!;
  assert.deepEqual([r.tipo, r.ancla.id, r.propuestaId], ['cambiar-enfoque', u.id, null]);
  assert.equal(r.motivo.recomendado, DIAGNOSTICO);
  assert.match(r.motivo.visto, /fallaron en lo mismo: la precisión/);
  assert.equal(r.motivo.pasos, undefined);
  assert.equal(f.peticiones.length, 1);
  const { user, system } = f.peticiones[0]!;
  assert.match(user, /Entender los vectores/);
  assert.match(user, /Sé qué son/);
  assert.match(user, /Tutor's judgment: major errors, imprecise \(Mezcla vector y escalar\)/);
  assert.doesNotMatch(user, /RESPUESTA-PRIVADA-DEL-ESTUDIANTE/, 'la respuesta de quien estudia no se envía');
  assert.doesNotMatch(system, /"capability"/, 'sin problema de definición, la llamada no pide capacidad ni criterio');
  assert.deepEqual(f.libro().map(l => [l.tipo, l.objeto, l.resultado]), [['cambiar-enfoque', u.id, 'propuesta']]);
  // «Hablarlo» lo lleva en su contexto.
  const contexto = await f.call<Contexto>('contexto-conversacion', { chatId: 'chat-1', tipo: 'recomendacion', recomendacionId: r.id });
  assert.ok(contexto.content.includes(`What the tutor recommended: ${DIAGNOSTICO}`));
});

test('si el problema es la definición, el diagnóstico y la Propuesta de capacidad y criterio salen de la misma llamada', async t => {
  const f = await fixture(t);
  f.respuestas.push(() => conDefinicion());
  const u = await atascada(f, 'discriminacion');
  await f.vigente();
  const r = (await f.asentar())!;
  assert.equal(f.peticiones.length, 1, 'una sola llamada');
  assert.match(f.peticiones[0]!.system, /"capability"/);
  assert.equal(r.motivo.recomendado, DIAGNOSTICO);
  assert.equal(r.propuestaId, u.id);
  assert.deepEqual([f.unidad(u.id).sugerencia!.estado, f.unidad(u.id).sugerencia!.capability], ['pendiente', 'Distinguir un vector de un escalar.']);
  assert.equal(f.libro().length, 1);
});

test('un diagnóstico inválido junto a una capacidad válida solo pierde el diagnóstico: la frase corta que apunta a la Propuesta', async t => {
  for (const diagnosis of ['', 'x'.repeat(LIMITE_DE_DIAGNOSTICO + 1)]) {
    const f = await fixture(t);
    f.respuestas.push(() => conDefinicion(diagnosis));
    const u = await atascada(f, 'discriminacion');
    await f.vigente();
    const r = (await f.asentar())!;
    assert.equal(r.propuestaId, u.id);
    assert.equal(r.motivo.recomendado, RECOMENDADO_CON_PROPUESTA_DE_CAPACIDAD);
  }
});

test('si la definición está bien, el diagnóstico sale sin Propuesta; sin diagnóstico válido ni definición, es la frase de plantilla', async t => {
  const bien = await fixture(t);
  bien.respuestas.push(() => conDefinicion(DIAGNOSTICO, '', ''));
  await atascada(bien, 'discriminacion');
  await bien.vigente();
  const a = (await bien.asentar())!;
  assert.deepEqual([a.motivo.recomendado, a.propuestaId], [DIAGNOSTICO, null]);
  assert.deepEqual(bien.libro().map(l => l.resultado), ['propuesta']);

  const mal = await fixture(t);
  mal.respuestas.push(() => JSON.stringify({ diagnosis: '' }));
  await atascada(mal, 'precision');
  await mal.vigente();
  const b = (await mal.asentar())!;
  assert.match(b.motivo.recomendado, /^Te recomiendo cambiar de enfoque fuera de la práctica/);
  assert.deepEqual(mal.libro().map(l => l.resultado), ['fallo']);
});

test('un diagnóstico válido sin capacidad ni criterio en modo definición se muestra, sin Propuesta de capacidad y criterio', async t => {
  const f = await fixture(t);
  f.respuestas.push(() => JSON.stringify({ diagnosis: DIAGNOSTICO }));
  await atascada(f, 'discriminacion');
  await f.vigente();
  const r = (await f.asentar())!;
  assert.deepEqual([r.motivo.recomendado, r.propuestaId], [DIAGNOSTICO, null]);
  assert.deepEqual(f.libro().map(l => l.resultado), ['propuesta']);
});

test('con modelo económico y las recomendaciones apagadas no se llama al modelo, ni para pasos ni para diagnóstico', async t => {
  const f = await fixture(t, { activas: false });
  f.respuestas.push(() => pasos(...TRES), () => conDefinicion());
  await conTarea(f);
  await atascada(f, 'discriminacion');
  assert.equal(await f.vigente(), null);
  assert.equal(await f.asentar(), null);
  assert.equal(f.peticiones.length, 0);
  assert.equal(f.libro().length, 0);
});

test('sin modelo económico, o si la llamada falla, «Cambiar de enfoque» sale con la frase de plantilla y sin aviso', async t => {
  const sin = await fixture(t, { economico: false });
  await atascada(sin, 'precision');
  await sin.vigente();
  const a = (await sin.asentar())!;
  assert.match(a.motivo.recomendado, /^Te recomiendo cambiar de enfoque fuera de la práctica/);
  assert.deepEqual([sin.peticiones.length, sin.libro()], [0, []]);

  const falla = await fixture(t);
  falla.respuestas.push(() => new Error('500'));
  await atascada(falla, 'precision');
  await falla.vigente();
  const b = (await falla.asentar())!;
  assert.match(b.motivo.recomendado, /^Te recomiendo cambiar de enfoque fuera de la práctica/);
  assert.deepEqual(falla.libro().map(l => l.resultado), ['fallo']);
  assert.equal(falla.peticiones.length, 1);
});

test('el registro guarda los pasos (como mucho cuatro) y los anteriores a ellos siguen leyéndose', () => {
  const base = {
    id: 'r1', revision: 1, tipo: 'planificar-tarea', ancla: { tipo: 'plan', id: 'p1' }, elementoId: 'e1', filas: [], areaId: null,
    motivo: { visto: 'Visto', recomendado: 'Recomendado' }, estado: 'vigente', creadaEn: '2026-11-30T09:00:00.000Z', cerradaEn: null, aplazadaEn: null,
    mostradaEn: null, caducidad: null, conversacionId: null, propuestaId: null,
  };
  assert.equal(parseRecomendacion(base).motivo.pasos, undefined);
  assert.deepEqual(parseRecomendacion({ ...base, motivo: { ...base.motivo, pasos: TRES } }).motivo.pasos, TRES);
  assert.throws(() => parseRecomendacion({ ...base, motivo: { ...base.motivo, pasos: ['1', '2', '3', '4', '5'] } }), /at most 4 steps/);
  assert.throws(() => parseRecomendacion({ ...base, motivo: { ...base.motivo, pasos: 'uno' } }), /must be an array/);
});
