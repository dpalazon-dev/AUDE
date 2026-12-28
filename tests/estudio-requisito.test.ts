/**
 * El Requisito entre Unidades (ticket 27, ADR 0011 y 0012): quien estudia deja anotado qué conviene trabajar antes. Es
 * un campo opcional `requiere` de la Unidad; el tutor puede proponerlo y solo se aplica al confirmarlo; los ciclos se
 * rechazan al guardar. Informa solo como motivo del Paso propuesto (sin Intentos o tras un fallo) y como contexto del tutor: nunca bloquea una
 * operación ni reordena nada. Se prueba en la fachada de Estudio, con el modelo simulado.
 */
import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { crearEstudio } from '../src/estudio/estudio.ts';

const TAREA = { prompt: 'Explica por qué Dijkstra no admite pesos negativos.', cues: ['c1', 'c2', 'c3', 'c4', 'c5'], reference: 'Porque fija distancias definitivas.', rubric: ['Distancias definitivas'] };

async function fixture(t: TestContext) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'estudio-requisito-'));
  const controller = new AbortController();
  const estudio = crearEstudio({
    dataDirectory: path.join(root, 'data'), signal: controller.signal, avisar() {}, recomendacionesActivas: () => true,
    learning: { getSession: () => null, listSessions: () => [] },
    inference: {
      async catalog() { return { slots: { strong: { model: { provider: 'test', id: 'strong' } } } }; },
      async complete(request: { context: { systemPrompt: string } }) {
        const json = request.context.systemPrompt.includes('generador de tareas') ? TAREA : { fidelity: 2, failureType: 'precision', rationale: 'Le falta el porqué.' };
        return { stopReason: 'stop', content: [{ type: 'text', text: JSON.stringify(json) }] };
      },
    },
  } as unknown as Parameters<typeof crearEstudio>[0]);
  t.after(() => { estudio.detener(); fs.rmSync(root, { recursive: true, force: true }); });
  const call = async <T>(name: string, input?: unknown) => await estudio.operaciones[name]!(input) as T;
  const tool = (name: string, chatId = 'chat-1') => estudio.herramientas({ chatId, agent: 'teacher' }).find(x => x.name === name)!;
  return { call, tool };
}
type F = Awaited<ReturnType<typeof fixture>>;

interface Lectura {
  revision: number;
  estado: string;
  requiere: { id: string; titulo: string; estado: string }[];
  propuestaRequisito: { requiere: { id: string; titulo: string }[]; motivo: string } | null;
  paso: { tipo: string; accion: string; boton: string; motivo: string } | null;
}

/** Una unidad activa y definida, para que su paso propuesto sea el del volcado y no el de definir. */
async function unidad(f: F, title: string) {
  const u = await f.call<{ id: string; revision: number }>('crear-unidad', { title, capability: `Poder explicar ${title}`, criterion: 'Lo explico sin mirar' });
  return u.id;
}
const leer = (f: F, id: string) => f.call<Lectura>('unidad', { id });
const requiere = async (f: F, id: string, ids: string[]) =>
  f.call('editar-unidad', { id, expectedRevision: (await leer(f, id)).revision, requiere: ids });

test('quien estudia declara, edita y quita el Requisito de una Unidad', async t => {
  const f = await fixture(t);
  const [grafos, recorridos, caminos] = [await unidad(f, 'Grafos'), await unidad(f, 'Recorridos'), await unidad(f, 'Caminos mínimos')];
  assert.deepEqual((await leer(f, caminos)).requiere, [], 'sin declarar, no hay Requisito');

  await requiere(f, caminos, [grafos]);
  assert.deepEqual((await leer(f, caminos)).requiere.map(r => [r.id, r.titulo]), [[grafos, 'Grafos']]);

  await requiere(f, caminos, [grafos, recorridos]);
  assert.deepEqual((await leer(f, caminos)).requiere.map(r => r.titulo), ['Grafos', 'Recorridos']);

  await requiere(f, caminos, [recorridos]);
  assert.deepEqual((await leer(f, caminos)).requiere.map(r => r.titulo), ['Recorridos'], 'se edita');

  await requiere(f, caminos, []);
  assert.deepEqual((await leer(f, caminos)).requiere, [], 'se quita');
});

test('un ciclo se rechaza al guardar, incluida una Unidad requiriéndose a sí misma, y no deja nada guardado', async t => {
  const f = await fixture(t);
  const [a, b, c] = [await unidad(f, 'A'), await unidad(f, 'B'), await unidad(f, 'C')];
  const guardar = async (id: string, ids: string[]) => f.call('editar-unidad', { id, expectedRevision: (await leer(f, id)).revision, requiere: ids });

  await assert.rejects(guardar(a, [a]), /no puede ser requisito de sí misma/);
  await guardar(b, [a]);
  await assert.rejects(guardar(a, [b]), /cerraría un ciclo: «A» requiere «B» requiere «A»/, 'un ciclo de dos');
  await guardar(c, [b]);
  await assert.rejects(guardar(a, [c]), /cerraría un ciclo: «A» requiere «C» requiere «B» requiere «A»/, 'un ciclo de tres');
  await assert.rejects(guardar(a, [c, b]), /ciclo/, 'basta con que una de las unidades lo cierre');
  assert.deepEqual((await leer(f, a)).requiere, [], 'lo rechazado no se guarda');
  assert.deepEqual((await leer(f, c)).requiere.map(r => r.titulo), ['B'], 'lo anterior sigue como estaba');

  await assert.rejects(guardar(c, ['no-existe']), /no existe/);
  await assert.rejects(guardar(c, [a, a]), /no se repite/);
  // Sin ciclo, dos caminos hasta la misma unidad (un rombo) son un Requisito válido.
  await guardar(c, [a, b]);
  assert.deepEqual((await leer(f, c)).requiere.map(r => r.titulo), ['A', 'B']);
});

test('el tutor propone un Requisito como cualquier Propuesta: no se aplica sin confirmar, se acepta sumándolo o se descarta', async t => {
  const f = await fixture(t);
  const [grafos, recorridos, caminos] = [await unidad(f, 'Grafos'), await unidad(f, 'Recorridos'), await unidad(f, 'Caminos mínimos')];
  await requiere(f, caminos, [recorridos]);
  const proponer = (input: Record<string, unknown>) => f.tool('estudio_proponer_requisito').execute('t1', input) as Promise<{ isError?: boolean }>;

  assert.equal((await proponer({ requiere: [grafos] })).isError, true, 'una conversación libre no tiene unidad: hay que darla');
  assert.equal((await proponer({ unitId: caminos, requiere: [caminos] })).isError, true, 'una unidad no se requiere a sí misma');
  await requiere(f, grafos, [caminos]);
  assert.equal((await proponer({ unitId: caminos, requiere: [grafos] })).isError, true, 'tampoco una propuesta puede cerrar un ciclo');
  await requiere(f, grafos, []);

  assert.equal((await proponer({ unitId: caminos, requiere: [grafos], motivo: 'Los caminos usan su vocabulario' })).isError, undefined);
  let leida = await leer(f, caminos);
  assert.deepEqual(leida.requiere.map(r => r.titulo), ['Recorridos'], 'la propuesta no cambia el Requisito por sí sola');
  assert.deepEqual([leida.propuestaRequisito?.requiere.map(r => r.titulo), leida.propuestaRequisito?.motivo], [['Grafos'], 'Los caminos usan su vocabulario']);

  await f.call('aceptar-requisito', { id: caminos, expectedRevision: leida.revision });
  leida = await leer(f, caminos);
  assert.deepEqual(leida.requiere.map(r => r.titulo), ['Recorridos', 'Grafos'], 'aceptarla suma lo propuesto a lo que ya estaba declarado');
  assert.equal(leida.propuestaRequisito, null);
  await assert.rejects(f.call('aceptar-requisito', { id: caminos, expectedRevision: leida.revision }), /ninguna propuesta de requisito pendiente/);

  // Descartarla no deja nada; otra propuesta reemplaza a la anterior.
  const otra = await unidad(f, 'Árboles');
  await proponer({ unitId: caminos, requiere: [otra] });
  await f.call('descartar-requisito', { id: caminos, expectedRevision: (await leer(f, caminos)).revision });
  leida = await leer(f, caminos);
  assert.deepEqual([leida.requiere.length, leida.propuestaRequisito], [2, null]);

  // Si entre tanto el Requisito pasó a cerrar un ciclo, confirmar la propuesta se rechaza como cualquier guardado.
  await proponer({ unitId: otra, requiere: [caminos] });
  await requiere(f, caminos, [otra]);
  await assert.rejects(f.call('aceptar-requisito', { id: otra, expectedRevision: (await leer(f, otra)).revision }), /ciclo/);
});

test('el Paso propuesto de una Unidad con Requisito y sin Intentos lo menciona como motivo, sin cambiar la acción', async t => {
  const f = await fixture(t);
  const [grafos, recorridos, caminos] = [await unidad(f, 'Grafos'), await unidad(f, 'Recorridos'), await unidad(f, 'Caminos mínimos')];
  const sin = (await leer(f, caminos)).paso!;
  assert.equal(sin.tipo, 'volcado');

  await requiere(f, caminos, [grafos, recorridos]);
  const con = (await leer(f, caminos)).paso!;
  assert.deepEqual([con.tipo, con.accion, con.boton], [sin.tipo, sin.accion, sin.boton], 'la acción que se sugiere es la misma');
  assert.equal(con.motivo, `${sin.motivo} Conviene antes: «Grafos», «Recorridos».`);
  const inicio = await f.call<{ paso: { unitId: string; motivo: string } | null; pasos: { unitId: string; motivo: string }[] }>('inicio');
  // Units created within the same millisecond have no fixed order, so the Unit can be the main step or one of the others.
  assert.equal([inicio.paso, ...inicio.pasos].find(p => p?.unitId === caminos)?.motivo, con.motivo, 'también el del inicio');

  // Una unidad archivada ya no es algo que convenga trabajar antes.
  await f.call('archivar-unidad', { id: recorridos, expectedRevision: (await leer(f, recorridos)).revision });
  assert.equal((await leer(f, caminos)).paso!.motivo, `${sin.motivo} Conviene antes: «Grafos».`);

  // Con Intentos y sin un fallo ya no se menciona.
  await f.call('empezar', { unitId: caminos, confidence: 50 });
  const practicada = await leer(f, caminos);
  assert.deepEqual(practicada.requiere.map(r => r.titulo), ['Grafos', 'Recorridos'], 'el Requisito sigue declarado');
  assert.doesNotMatch(practicada.paso?.motivo ?? '', /Conviene antes/);
});

interface Practicado { id: string; taskKind: string }
/** Quien estudia valora un intento; un caso aplicado pide además valorar el uso. */
const valorar = (f: F, a: Practicado, failureType: string | null) =>
  f.call('autoevaluar', { attemptId: a.id, fidelity: failureType === null ? 3 : 2, failureType, ...(a.taskKind === 'aplicada' ? { use: 1 } : {}) });
/** Un intento valorado de principio a fin. Con `failureType`, quien estudia declara que falló; sin él, un éxito sin pistas. */
async function practicar(f: F, unitId: string, failureType: string | null): Promise<Practicado> {
  const abierto = await f.call<{ attempt: Practicado }>('empezar', { unitId, confidence: 50 });
  await f.call('guardar-respuesta', { attemptId: abierto.attempt.id, answer: 'Porque fija distancias.' });
  await f.call('congelar', { attemptId: abierto.attempt.id });
  await valorar(f, abierto.attempt, failureType);
  return abierto.attempt;
}

test('tras un fallo, el Paso propuesto nombra solo los requisitos flojos y dice por qué, sin cambiar la acción', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-01T10:00:00Z') });
  const f = await fixture(t);
  const [grafos, recorridos, arboles, caminos] = [await unidad(f, 'Grafos'), await unidad(f, 'Recorridos'), await unidad(f, 'Árboles'), await unidad(f, 'Caminos mínimos')];
  await requiere(f, caminos, [grafos, recorridos, arboles]);
  await practicar(f, grafos, 'precision');
  await practicar(f, recorridos, null);

  // Un intento sin fallo no lo dispara, aunque haya requisitos flojos.
  await practicar(f, caminos, null);
  const sin = (await leer(f, caminos)).paso!;
  assert.doesNotMatch(sin.motivo, /Conviene antes/);

  t.mock.timers.setTime(Date.parse('2026-12-01T11:00:00Z'));
  const fallado = await practicar(f, caminos, 'precision');
  const con = (await leer(f, caminos)).paso!;
  assert.deepEqual([con.tipo, con.accion, con.boton], [sin.tipo, sin.accion, sin.boton], 'la acción que se sugiere es la misma');
  assert.equal(con.motivo, `${sin.motivo} Conviene antes: «Grafos» (su último intento falló), «Árboles» (aún sin intentos).`, 'Recorridos está al día y no se nombra');

  // El repaso de Recorridos vence dos días después de su éxito.
  t.mock.timers.setTime(Date.parse('2026-12-03T11:00:00Z'));
  assert.match((await leer(f, caminos)).paso!.motivo, /«Recorridos» \(le toca repaso\)/);

  // Una unidad archivada o que no se practica (localizar) no se recomienda.
  await f.call('archivar-unidad', { id: grafos, expectedRevision: (await leer(f, grafos)).revision });
  await f.call('editar-unidad', { id: arboles, expectedRevision: (await leer(f, arboles)).revision, policy: 'localizar' });
  await practicar(f, recorridos, null);
  assert.equal((await leer(f, caminos)).paso!.motivo, sin.motivo, 'sin requisitos flojos no se dice nada');

  // Corregir la autoevaluación retira el fallo y, con él, el aviso.
  t.mock.timers.setTime(Date.parse('2026-12-03T12:00:00Z'));
  await practicar(f, recorridos, 'acceso');
  assert.match((await leer(f, caminos)).paso!.motivo, /«Recorridos» \(su último intento falló\)/);
  await valorar(f, fallado, null);
  assert.equal((await leer(f, caminos)).paso!.motivo, sin.motivo);
});

test('un Requisito nunca bloquea una operación de la Unidad ni reordena la cola diaria', async t => {
  const f = await fixture(t);
  const [grafos, caminos, arboles] = [await unidad(f, 'Grafos'), await unidad(f, 'Caminos mínimos'), await unidad(f, 'Árboles')];
  // Dos unidades con un intento valorado cada una, para que la cola de hoy y la ruta tengan contenido.
  for (const id of [caminos, arboles]) {
    const abierto = await f.call<{ attempt: { id: string } }>('empezar', { unitId: id, confidence: 50 });
    await f.call('guardar-respuesta', { attemptId: abierto.attempt.id, answer: 'Porque fija distancias.' });
    await f.call('congelar', { attemptId: abierto.attempt.id });
    await f.call('autoevaluar', { attemptId: abierto.attempt.id, fidelity: 2, failureType: 'precision' });
  }
  // Las dos fallaron, así que el Requisito sí se nombra en el motivo de su paso: es lo único que puede cambiar.
  const sinRequisito = <P extends { motivo: string } | null>(p: P) => p && { ...p, motivo: p.motivo.replace(/ Conviene antes: .*$/, '') };
  const cola = async () => {
    const inicio = await f.call<{ paso: { motivo: string } | null; pasos: { motivo: string }[] }>('inicio');
    return {
      hoy: await f.call('hoy'), ruta: await f.call('ruta'), planes: await f.call('planes'),
      inicio: { ...inicio, paso: sinRequisito(inicio.paso), pasos: inicio.pasos.map(sinRequisito) },
    };
  };
  const antes = await cola();

  await requiere(f, caminos, [grafos]);
  await requiere(f, arboles, [caminos]);
  assert.deepEqual(await cola(), antes, 'ni la cola de hoy, ni la ruta, ni los repasos del inicio cambian');

  // Con el Requisito sin cumplir (Grafos sin un solo intento), todo sigue funcionando sobre la unidad que lo tiene.
  const nueva = await unidad(f, 'Flujo');
  await requiere(f, nueva, [grafos]);
  await f.call('guardar-volcado', { unitId: nueva, texto: 'Sé algo de redes.' });
  const abierto = await f.call<{ attempt: { id: string } }>('empezar', { unitId: nueva, confidence: 40 });
  await f.call('guardar-respuesta', { attemptId: abierto.attempt.id, answer: 'Respuesta.' });
  await f.call('congelar', { attemptId: abierto.attempt.id });
  await f.call('editar-unidad', { id: nueva, expectedRevision: (await leer(f, nueva)).revision, capability: 'Otra capacidad' });
  await f.call('archivar-unidad', { id: nueva, expectedRevision: (await leer(f, nueva)).revision });
  assert.equal((await leer(f, nueva)).estado, 'archivada');
});

test('el tutor sabe el Requisito de la Unidad y el de las que ve al proponer un plan', async t => {
  const f = await fixture(t);
  const [grafos, caminos] = [await unidad(f, 'Grafos'), await unidad(f, 'Caminos mínimos')];
  await requiere(f, caminos, [grafos]);
  type Contexto = { content: string; details: { lineas: string[] } };
  const contexto = await f.call<Contexto>('contexto-conversacion', { chatId: 'chat-c', tipo: 'unidad', unitId: caminos });
  assert.match(contexto.content, /He declared that it is worth working on these first \(it never blocks anything\): «Grafos»\./);
  assert.ok(contexto.details.lineas.includes('Conviene antes: «Grafos»'));
  const sinRequisito = await f.call<Contexto>('contexto-conversacion', { chatId: 'chat-d', tipo: 'unidad', unitId: grafos });
  assert.doesNotMatch(sinRequisito.content, /worth working on these first/);

  await f.tool('estudio_proponer_requisito').execute('t1', { unitId: caminos, requiere: [grafos], motivo: 'x' });
  const pendiente = await f.call<Contexto>('contexto-conversacion', { chatId: 'chat-e', tipo: 'unidad', unitId: caminos });
  assert.match(pendiente.content, /The tutor also suggested, still pending his decision, working on these first: «Grafos»/);

  // El plan que lee el tutor al proponer otro lo trae con cada unidad.
  const plan = await f.call<{ id: string }>('crear-plan', { goal: 'Dominar grafos' });
  await f.call('cambiar-plan', { id: plan.id, expectedRevision: 1, ops: [{ op: 'add', tipo: 'tema', titulo: 'Caminos mínimos' }] });
  const tema = (await f.call<{ plans: { elementos: { id: string }[] }[] }>('estado')).plans[0]!.elementos[0]!;
  const nacida = await f.call<{ id: string }>('trabajar-tema', { planId: plan.id, elementoId: tema.id });
  await requiere(f, nacida.id, [grafos]);
  const estado = (await f.tool('estudio_estado').execute('t2', {})).content[0] as { text: string };
  assert.match(estado.text, new RegExp(`unit \\[${nacida.id}\\][^\\n]*requires first: \\[${grafos}\\] Grafos`));
  assert.match(estado.text, new RegExp(`Units not in any plan:[\\s\\S]*\\[${caminos}\\] Caminos mínimos[^\\n]*requires first: \\[${grafos}\\] Grafos`));
});
