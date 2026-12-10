/**
 * Recomendaciones del tutor, «Planificar una tarea» (ticket 15 de agente-proactivo): el registro de dominio, su ciclo de
 * vida y la evaluación por eventos, con Estudio construido y sus operaciones llamadas por nombre, el almacén real en una
 * carpeta temporal y solo el reloj y la inferencia simulados.
 */
import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { crearEstudio } from '../src/estudio/estudio.ts';
import { answerHash } from '../src/estudio/practice/schema.ts';
import { parseRecomendacion } from '../src/estudio/recomendaciones/registro.ts';
import { openStudyStore } from '../src/estudio/study/store.ts';

interface Chat { id: string; title: string; updatedAt: string; messages: number }
interface Recomendacion {
  id: string; tipo: string; ancla: { tipo: string; id: string }; elementoId: string | null; areaId: string | null;
  motivo: { visto: string; recomendado: string }; estado: string; creadaEn: string; cerradaEn: string | null;
  aplazadaEn: string | null; caducidad: string | null; conversacionId: string | null;
}
interface Contexto { content: string; details: { tipo: string; titulo: string; lineas: string[]; unidadId: string | null } }
interface Plan { id: string; revision: number }

const HORA = 3_600_000;
const DIA = 24 * HORA;
const AHORA = Date.parse('2026-11-30T09:00:00.000Z');

async function fixture(t: TestContext) {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: AHORA });
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'estudio-recomendaciones-'));
  const chats = new Map<string, Chat>();
  const ocupados = new Set<string>();
  const avisos: string[] = [];
  let modelo = 0;
  const ajustes = { recomendaciones: true };
  const dataDirectory = path.join(root, 'data');
  const estudio = crearEstudio({
    dataDirectory, signal: new AbortController().signal, avisar: (topic: string) => { avisos.push(topic); },
    recomendacionesActivas: () => ajustes.recomendaciones,
    learning: {
      getSession: (id: string) => {
        const c = chats.get(id);
        return c ? { id: c.id, title: c.title, createdAt: c.updatedAt, updatedAt: c.updatedAt, messages: [] } : null;
      },
      listSessions: () => [...chats.values()].map(c => ({ id: c.id, title: c.title, createdAt: c.updatedAt, updatedAt: c.updatedAt, kind: 'teach', messageCount: c.messages, busy: ocupados.has(c.id) })),
    },
    // Consultar el catálogo no es usar un modelo: «Preparar un hito» lo mira para saber si puede pedir su Propuesta.
    inference: { async catalog() { return { slots: {} }; }, async complete() { modelo++; throw new Error('sin modelo en estas pruebas'); } },
  } as unknown as Parameters<typeof crearEstudio>[0]);
  const store = openStudyStore(path.join(dataDirectory, 'study'));
  t.after(() => { estudio.detener(); fs.rmSync(root, { recursive: true, force: true }); });
  const call = async <T>(name: string, input?: unknown) => await estudio.operaciones[name]!(input) as T;
  // «Preparar un hito» consulta si hay modelo económico antes de hacerse vigente (ticket 22): sin él, lo averigua en un instante y sigue sin Propuesta.
  const vigentes = async () => {
    const r = await call<Recomendacion[]>('recomendaciones');
    if (r.length) return r;
    for (let i = 0; i < 8; i++) await new Promise(resolve => setImmediate(resolve));
    return call<Recomendacion[]>('recomendaciones');
  };
  const vigente = async () => (await vigentes())[0] ?? null;
  const avanzar = (ms: number) => t.mock.timers.tick(ms);
  /** Avanza el reloj y deja que termine lo asíncrono de cada evaluación (averiguar si hay modelo económico) y su agrupado de 250 ms, para lo que ocurre sin que nadie lea. */
  const avanzarYAsentar = async (ms: number) => {
    t.mock.timers.tick(ms);
    for (let i = 0; i < 3; i++) {
      for (let j = 0; j < 8; j++) await new Promise(resolve => setImmediate(resolve));
      t.mock.timers.tick(300);
    }
    for (let j = 0; j < 8; j++) await new Promise(resolve => setImmediate(resolve));
  };
  /** Lo que hace el núcleo al abrir «Hablarlo»: crea la conversación con su mensaje de contexto y pide el contexto. */
  const hablarlo = async (chatId: string, recomendacionId: string) => {
    const contexto = await call<Contexto>('contexto-conversacion', { chatId, tipo: 'recomendacion', recomendacionId });
    chats.set(chatId, { id: chatId, title: contexto.details.titulo, updatedAt: new Date().toISOString(), messages: 1 });
    return contexto;
  };
  const registro = () => store.listRecomendaciones();
  const ocupar = (id: string, ocupado: boolean) => { if (ocupado) ocupados.add(id); else ocupados.delete(id); };
  return { ajustes, ocupar, call, store, vigentes, vigente, avanzar, avanzarYAsentar, hablarlo, registro, avisos, chats, estudio, usosDelModelo: () => modelo };
}
type F = Awaited<ReturnType<typeof fixture>>;

/** Un plan activo con los elementos dados, en ese orden: `tema:Vectores`, `tarea:Resolver la hoja 1`… */
async function plan(f: F, goal: string, elementos: string[]): Promise<Plan & { ids: Record<string, string> }> {
  const creado = await f.call<Plan>('crear-plan', { goal });
  const hecho = await f.call<{ id: string; revision: number; elementos: { id: string; titulo: string }[] }>('cambiar-plan', {
    id: creado.id, expectedRevision: creado.revision,
    ops: elementos.map(e => ({ op: 'add', tipo: e.slice(0, e.indexOf(':')), titulo: e.slice(e.indexOf(':') + 1) })),
  });
  return { id: hecho.id, revision: hecho.revision, ids: Object.fromEntries(hecho.elementos.map(e => [e.titulo, e.id])) };
}

const marcarHecho = (f: F, p: Plan, elementoId: string) =>
  f.call<Plan>('cambiar-plan', { id: p.id, expectedRevision: p.revision, ops: [{ op: 'edit', elementoId, hecho: true }] });

test('la primera tarea pendiente del plan activo recibe una recomendación vigente, anclada al plan, con su evidencia y sin usar ningún modelo', async t => {
  const f = await fixture(t);
  const p = await plan(f, 'Dominar álgebra lineal', ['tema:Vectores', 'tarea:Resolver la hoja 1', 'tarea:Leer el capítulo 2']);
  const r = (await f.vigente())!;
  assert.equal(r.tipo, 'planificar-tarea');
  assert.deepEqual(r.ancla, { tipo: 'plan', id: p.id });
  assert.equal(r.elementoId, p.ids['Resolver la hoja 1']);
  assert.equal(r.estado, 'vigente');
  assert.equal(r.creadaEn, new Date(AHORA).toISOString());
  assert.equal(r.cerradaEn, null);
  assert.equal(r.aplazadaEn, null);
  assert.match(r.motivo.visto, /«Resolver la hoja 1».*«Dominar álgebra lineal»/);
  assert.match(r.motivo.visto, /sigue pendiente.*no tiene una conversación abierta desde aquí.*cuatro semanas/);
  assert.doesNotMatch(r.motivo.visto, /has hablado/);
  // La lectura trae de qué habla (la tarea) y el objeto al que se ancla (el plan): la línea de la barra lateral los muestra.
  assert.deepEqual([(r as unknown as { titulo: string }).titulo, (r as unknown as { objeto: string }).objeto], ['Resolver la hoja 1', 'Dominar álgebra lineal']);
  assert.equal(f.usosDelModelo(), 0);
  // El registro es de dominio: queda en el almacén, no solo en lo que se lee.
  assert.deepEqual(f.registro().map(x => x.id), [r.id]);
});

test('el motivo dice cómo abordar la tarea: nunca «ponte con X» ni repite el paso propuesto', async t => {
  const f = await fixture(t);
  // Un paso propuesto en el mismo espacio: una unidad propuesta que quien estudia aún no ha decidido.
  await f.call('crear-unidad', { title: 'Producto escalar' });
  const inicio = await f.call<{ paso: { accion: string; motivo: string; titulo: string } | null }>('inicio');
  assert.ok(inicio.paso, 'hay un paso propuesto que la recomendación no debe repetir');
  await plan(f, 'Dominar álgebra lineal', ['tarea:Resolver la hoja 1']);
  const { motivo } = (await f.vigente())!;
  for (const frase of [motivo.visto, motivo.recomendado]) {
    assert.doesNotMatch(frase, /ponte con|empieza por|ahora toca|te toca|toca hacer/i);
    assert.ok(!frase.includes(inicio.paso!.accion) && !frase.includes(inicio.paso!.motivo), 'no repite el paso propuesto');
  }
  assert.match(motivo.recomendado, /^Te recomiendo/);
});

test('sin plan activo, sin tareas pendientes o con el plan propuesto o archivado no hay recomendación', async t => {
  const f = await fixture(t);
  assert.equal(await f.vigente(), null, 'sin planes');
  await plan(f, 'Solo temas', ['tema:Vectores', 'hito:Examen']);
  assert.equal(await f.vigente(), null, 'sin tareas');
  // Un plan que el tutor propuso y quien estudia aún no aceptó.
  const ahora = new Date().toISOString();
  f.store.savePlan({
    id: 'plan-propuesto', revision: 1, createdAt: ahora, updatedAt: ahora, goal: 'Lo propone el tutor', estado: 'propuesto',
    elementos: [{ id: 'e1', tipo: 'tarea', titulo: 'Tarea del tutor', hecho: false }], origen: 'tutor', areaId: null,
  }, null);
  await f.call('crear-espacio', { name: 'Otro' }); // cualquier escritura: un evento
  assert.equal(await f.vigente(), null, 'un plan que quien estudia aún no aceptó no recomienda');
  const conTarea = await plan(f, 'Con tarea', ['tarea:Hoja 1']);
  assert.ok(await f.vigente());
  await f.call('editar-plan', { id: conTarea.id, expectedRevision: conTarea.revision, estado: 'archivado' });
  assert.equal(await f.vigente(), null, 'un plan archivado no recomienda');
});

test('varias vigentes a la vez: una por plan', async t => {
  const f = await fixture(t);
  const a = await plan(f, 'Plan A', ['tarea:Hoja A']);
  const b = await plan(f, 'Plan B', ['tarea:Hoja B']);
  assert.deepEqual((await f.vigentes()).map(r => r.ancla.id).sort(), [a.id, b.id].sort());
  assert.equal(f.registro().filter(r => r.estado === 'vigente').length, 2);
});

test('en un mismo objeto solo nace la primera del orden; la otra espera a que se cierre', async t => {
  const f = await fixture(t);
  const p = await planConFechas(f, 'Plan', ['tema:Vectores', 'tarea:Hoja 1', `hito:Parcial@${fechaEn(10)}`]);
  const [r] = await f.vigentes();
  assert.equal((await f.vigentes()).length, 1);
  assert.equal(r!.tipo, 'preparar-hito');
  assert.equal(f.registro().length, 1, 'la que espera no se guarda');
  await f.call('descartar-recomendacion', { id: r!.id });
  await f.avanzarYAsentar(HORA);
  assert.deepEqual((await f.vigentes()).map(x => [x.tipo, x.ancla.id]), [['planificar-tarea', p.id]]);
});

test('la lista sale en el orden de los tipos', async t => {
  const f = await fixture(t);
  // El plan se crea antes que la unidad: por creación iría primero, pero «Cambiar de enfoque» va antes por su tipo.
  await plan(f, 'Plan', ['tarea:Hoja 1']);
  f.avanzar(100);
  const u = await unidad(f, 'Vectores');
  await sembrar(f, u.id, [{ fallo: 'precision' }, { fallo: 'precision' }, { fallo: 'precision' }]);
  assert.deepEqual((await f.vigentes()).map(r => r.tipo), ['cambiar-enfoque', 'planificar-tarea']);
});

test('descartar cierra la recomendación y calla ese tipo sobre ese plan hasta que el plan se edite', async t => {
  const f = await fixture(t);
  const p = await plan(f, 'Dominar álgebra lineal', ['tarea:Resolver la hoja 1', 'tarea:Leer el capítulo 2']);
  const r = (await f.vigente())!;
  t.mock.timers.tick(HORA);
  const cerrada = await f.call<Recomendacion>('descartar-recomendacion', { id: r.id });
  assert.equal(cerrada.estado, 'descartada');
  assert.equal(cerrada.cerradaEn, new Date(AHORA + HORA).toISOString());
  assert.equal(await f.vigente(), null);
  // Otros eventos no la devuelven: la evidencia no cambió.
  await f.call('crear-espacio', { name: 'Física' });
  await f.call('activar-espacio', { areaId: null });
  f.avanzar(2 * DIA);
  assert.equal(await f.vigente(), null);
  // Editar el plan es evidencia nueva: vuelve a ser candidato (la primera tarea sigue pendiente).
  await f.call('cambiar-plan', { id: p.id, expectedRevision: p.revision, ops: [{ op: 'add', tipo: 'tarea', titulo: 'Entregar la hoja' }] });
  const nueva = (await f.vigente())!;
  assert.notEqual(nueva.id, r.id);
  assert.equal(nueva.ancla.id, p.id);
  assert.equal(f.registro().find(x => x.id === r.id)!.estado, 'descartada', 'lo descartado se recuerda');
});

test('una recomendación que ya no es vigente no admite descartarse ni abrirse', async t => {
  const f = await fixture(t);
  await plan(f, 'Plan', ['tarea:Hoja 1']);
  const r = (await f.vigente())!;
  await f.call('descartar-recomendacion', { id: r.id });
  await assert.rejects(() => f.call('descartar-recomendacion', { id: r.id }), /ya no está vigente/);
  await assert.rejects(() => f.hablarlo('chat-1', r.id), /ya no está vigente/);
  await assert.rejects(() => f.call('descartar-recomendacion', { id: 'no-existe' }), /no existe/);
  assert.equal(f.chats.size, 0);
});

test('caduca en silencio cuando su disparador deja de cumplirse, y la siguiente tarea toma su sitio', async t => {
  const f = await fixture(t);
  const p = await plan(f, 'Plan', ['tarea:Hoja 1', 'tarea:Hoja 2']);
  const r = (await f.vigente())!;
  f.avanzar(HORA);
  const p2 = await marcarHecho(f, p, p.ids['Hoja 1']!);
  assert.equal(await f.vigente(), null, 'la siguiente espera la hora de separación');
  f.avanzar(HORA);
  const siguiente = (await f.vigente())!;
  assert.equal(siguiente.elementoId, p.ids['Hoja 2']);
  const caducada = f.registro().find(x => x.id === r.id)!;
  assert.deepEqual([caducada.estado, caducada.caducidad, caducada.cerradaEn], ['caducada', 'disparador', new Date(AHORA + HORA).toISOString()]);
  await marcarHecho(f, p2, p.ids['Hoja 2']!);
  assert.equal(await f.vigente(), null);
  assert.equal(f.registro().find(x => x.id === siguiente.id)!.estado, 'caducada');
  // Marcarla otra vez como pendiente cambia la situación: ya no hay nada que silenciar y vuelve a ser candidata.
  assert.equal(f.registro().filter(x => x.estado === 'descartada').length, 0, 'caducar no es descartar');
});

test('caduca a los siete días con el cambio de día como único evento, sin volver a nacer hasta que el plan cambie', async t => {
  const f = await fixture(t);
  const p = await plan(f, 'Plan', ['tarea:Hoja 1']);
  const r = (await f.vigente())!;
  const antes = f.avisos.length;
  f.avanzar(6 * DIA);
  assert.equal(f.registro()[0]!.estado, 'vigente', 'a los seis días sigue vigente');
  f.avanzar(2 * DIA);
  const caducada = f.registro().find(x => x.id === r.id)!;
  assert.deepEqual([caducada.estado, caducada.caducidad], ['caducada', 'tiempo']);
  assert.ok(f.avisos.length > antes, 'avisa a las pantallas sin que nadie la lea');
  assert.equal(f.registro().length, 1, 'una ignorada no se repone mientras nada cambie');
  assert.equal(await f.vigente(), null);
  f.avanzar(1000);
  await f.call('cambiar-plan', { id: p.id, expectedRevision: p.revision, ops: [{ op: 'add', tipo: 'tarea', titulo: 'Hoja 2' }] });
  assert.equal(await f.vigente(), null, 'con el plan editado vuelve a ser candidata, pero respeta la hora desde el cierre');
  f.avanzar(HORA);
  f.avanzar(300);
  assert.ok(await f.vigente());
});

test('«Hablarlo» abre una conversación con el contexto de la recomendación y la marca aceptada', async t => {
  const f = await fixture(t);
  const area = await f.call<{ id: string }>('crear-espacio', { name: 'Matemáticas' });
  await f.call('activar-espacio', { areaId: area.id });
  await plan(f, 'Dominar álgebra lineal', ['tema:Vectores', 'tarea:Resolver la hoja 1', 'tarea:Leer el capítulo 2']);
  const r = (await f.vigente())!;
  f.avanzar(HORA);
  const contexto = await f.hablarlo('chat-hablarlo', r.id);
  assert.match(contexto.content, /^\[Study context\] — the learner opened this conversation from a tutor recommendation about how to approach a task of his plan «Dominar álgebra lineal»/);
  assert.match(contexto.content, /Task: Resolver la hoja 1\nWhat the tutor saw: «Resolver la hoja 1»/);
  assert.match(contexto.content, /- tarea: Leer el capítulo 2/);
  assert.deepEqual([contexto.details.tipo, contexto.details.titulo, contexto.details.unidadId], ['recomendacion', 'Planificar «Resolver la hoja 1»', null]);
  assert.deepEqual(contexto.details.lineas, [r.motivo.visto, r.motivo.recomendado]);
  const aceptada = f.registro().find(x => x.id === r.id)!;
  assert.deepEqual([aceptada.estado, aceptada.conversacionId, aceptada.cerradaEn], ['aceptada', 'chat-hablarlo', new Date(AHORA + HORA).toISOString()]);
  // La conversación queda en el espacio del plan, y ya hay conversación sobre la tarea: no se repite, pero la siguiente tarea no la tiene.
  assert.equal(f.store.getConversation('chat-hablarlo')!.areaId, area.id);
  assert.equal(f.store.getConversation('chat-hablarlo')!.unitId, null);
  assert.equal(await f.vigente(), null, 'la tarea sigue siendo la primera, pero ya se habló de ella');
});

test('tras cuatro semanas sin tocar la conversación, la tarea vuelve a ser candidata', async t => {
  const f = await fixture(t);
  await plan(f, 'Plan', ['tarea:Hoja 1']);
  const r = (await f.vigente())!;
  await f.hablarlo('chat-viejo', r.id);
  f.avanzar(27 * DIA);
  assert.equal(await f.vigente(), null, 'a los 27 días aún cuenta');
  f.avanzar(2 * DIA);
  const nueva = (await f.vigente())!;
  assert.notEqual(nueva.id, r.id);
  assert.equal(nueva.elementoId, r.elementoId);
  // Hablar de nuevo de la tarea la mantiene callada: cuenta la última actividad de la conversación.
  await f.hablarlo('chat-reciente', nueva.id);
  f.avanzar(10 * DIA);
  assert.equal(await f.vigente(), null);
});

test('borrar la conversación de la tarea la devuelve a ser candidata', async t => {
  const f = await fixture(t);
  await plan(f, 'Plan', ['tarea:Hoja 1']);
  const r = (await f.vigente())!;
  await f.hablarlo('chat-borrada', r.id);
  assert.equal(await f.vigente(), null);
  f.chats.delete('chat-borrada');
  f.estudio.alCambiarChats();
  f.avanzar(HORA);
  assert.ok(await f.vigente());
});

test('al cambiar de espacio caducan todas las del anterior y se leen solo las del activo', async t => {
  const f = await fixture(t);
  const a = await f.call<{ id: string }>('crear-espacio', { name: 'A' });
  const b = await f.call<{ id: string }>('crear-espacio', { name: 'B' });
  await f.call('activar-espacio', { areaId: a.id });
  await plan(f, 'Plan de A1', ['tarea:Tarea de A1']);
  await plan(f, 'Plan de A2', ['tarea:Tarea de A2']);
  const deA = await f.vigentes();
  assert.equal(deA.length, 2);
  await f.call('activar-espacio', { areaId: b.id });
  assert.deepEqual(await f.vigentes(), []);
  for (const r of deA) {
    const cerrada = f.registro().find(x => x.id === r.id)!;
    assert.deepEqual([cerrada.estado, cerrada.caducidad], ['caducada', 'espacio']);
  }
  await plan(f, 'Plan de B', ['tarea:Tarea de B']);
  assert.deepEqual((await f.vigentes()).map(r => r.areaId), [b.id]);
});

test('solo mira el espacio activo: al cambiar de espacio la recomendación de otro caduca y se lee la del activo', async t => {
  const f = await fixture(t);
  const a = await f.call<{ id: string }>('crear-espacio', { name: 'A' });
  const b = await f.call<{ id: string }>('crear-espacio', { name: 'B' });
  await f.call('activar-espacio', { areaId: a.id });
  await plan(f, 'Plan de A', ['tarea:Tarea de A']);
  const deA = (await f.vigente())!;
  assert.equal(deA.areaId, a.id);
  await f.call('activar-espacio', { areaId: b.id });
  assert.equal(await f.vigente(), null);
  const cerrada = f.registro().find(x => x.id === deA.id)!;
  assert.deepEqual([cerrada.estado, cerrada.caducidad], ['caducada', 'espacio']);
  await plan(f, 'Plan de B', ['tarea:Tarea de B']);
  assert.equal((await f.vigente())!.areaId, b.id);
});

test('se evalúa por eventos y agrupadas: varias escrituras seguidas, una sola evaluación, que avisa sin esperar a una lectura', async t => {
  const f = await fixture(t);
  f.avanzar(1000);
  const p = await plan(f, 'Plan', ['tarea:Hoja 1']);
  await f.call('editar-plan', { id: p.id, expectedRevision: p.revision, goal: 'Plan con otro nombre' });
  assert.equal(f.registro().length, 0, 'aún no se ha evaluado: las escrituras seguidas esperan');
  const antes = f.avisos.length;
  await f.avanzarYAsentar(1000);
  assert.equal(f.registro().length, 1, 'tras la espera se evalúa sin que nadie lea');
  assert.equal(f.avisos.length, antes + 1, 'y avisa una sola vez de que nació');
  assert.match(f.registro()[0]!.motivo.visto, /«Plan con otro nombre»/, 'con el estado de después de todas las escrituras');
  f.avanzar(1000);
  assert.equal(f.avisos.length, antes + 1, 'sin eventos no se vuelve a evaluar ni a avisar');
});

test('un turno asentado es un evento: la conversación que vuelve a tener actividad le quita la recomendación a su tarea', async t => {
  const f = await fixture(t);
  await plan(f, 'Plan', ['tarea:Hoja 1']);
  const primera = (await f.vigente())!;
  await f.hablarlo('chat-tarea', primera.id);
  f.avanzar(29 * DIA);
  const nueva = (await f.vigente())!;
  assert.notEqual(nueva.id, primera.id, 'pasadas las cuatro semanas, la tarea vuelve a ser candidata');
  // Quien estudia retoma la conversación y el núcleo anuncia el fin del turno.
  f.chats.get('chat-tarea')!.updatedAt = new Date().toISOString();
  f.estudio.alTerminarTurno('chat-tarea');
  f.avanzar(1000);
  const caducada = f.registro().find(x => x.id === nueva.id)!;
  assert.deepEqual([caducada.estado, caducada.caducidad], ['caducada', 'disparador']);
  assert.equal(await f.vigente(), null);
});

test('como mucho tres nuevas por día local, aunque sean de objetos distintos: la cuarta espera al día siguiente', async t => {
  const f = await fixture(t);
  for (const n of ['A', 'B', 'C', 'D']) { f.avanzar(100); await plan(f, `Plan ${n}`, [`tarea:Tarea ${n}`]); }
  await f.avanzarYAsentar(0);
  assert.equal((await f.vigentes()).length, 3);
  for (const r of await f.vigentes()) await f.call('descartar-recomendacion', { id: r.id });
  f.avanzar(3 * HORA);
  assert.deepEqual(await f.vigentes(), [], 'la cuarta, el mismo día, calla');
  assert.equal(f.registro().length, 3);
  // El cambio de día local (en Madrid son las 10:00 del 30; la medianoche, en 14 h) es el único evento: la cuarta aparece sin que nadie la pida.
  await f.avanzarYAsentar(14 * HORA);
  assert.equal(f.registro().length, 4);
  assert.equal(f.registro().filter(r => r.estado === 'vigente').length, 1);
});

test('al menos una hora entre el cierre de una y la vigencia de la siguiente del mismo plan, sin que nadie la pida al pasar la hora', async t => {
  const f = await fixture(t);
  await planConFechas(f, 'Plan', ['tema:Vectores', 'tarea:Hoja 1', `hito:Parcial@${fechaEn(10)}`]);
  const primera = (await f.vigente())!;
  assert.equal(primera.tipo, 'preparar-hito');
  f.avanzar(HORA);
  await f.call('descartar-recomendacion', { id: primera.id });
  f.avanzar(HORA - 2000);
  assert.equal(await f.vigente(), null, 'a falta de dos segundos sigue callada');
  assert.equal(f.registro().length, 1);
  const antes = f.avisos.length;
  await f.avanzarYAsentar(3000);
  assert.equal(f.registro().length, 2, 'al cumplirse la hora aparece por sí sola');
  assert.ok(f.avisos.length > antes);
  assert.equal(f.registro().filter(r => r.estado === 'vigente').length, 1);
});

test('el cierre por cambio de espacio no impone la hora de separación', async t => {
  const f = await fixture(t);
  const a = await f.call<{ id: string }>('crear-espacio', { name: 'A' });
  const b = await f.call<{ id: string }>('crear-espacio', { name: 'B' });
  await f.call('activar-espacio', { areaId: a.id });
  await plan(f, 'Plan de A', ['tarea:Tarea de A']);
  f.avanzar(100);
  assert.ok(await f.vigente());
  await f.call('activar-espacio', { areaId: b.id });
  assert.equal(await f.vigente(), null);
  await plan(f, 'Plan de B', ['tarea:Tarea de B']);
  f.avanzar(100);
  assert.equal((await f.vigente())!.areaId, b.id, 'aparece enseguida, sin esperar una hora');
});

test('descartar sigue callando pase lo que pase con el tiempo mientras no cambie la evidencia', async t => {
  const f = await fixture(t);
  await plan(f, 'Plan', ['tarea:Hoja 1']);
  const r = (await f.vigente())!;
  f.avanzar(HORA);
  await f.call('descartar-recomendacion', { id: r.id });
  f.avanzar(3 * DIA);
  assert.equal(await f.vigente(), null);
  assert.equal(f.registro().length, 1);
});

test('no se hace vigente con un intento abierto: la candidata aparece al cerrarlo', async t => {
  const f = await fixture(t);
  const unidad = await f.call<{ id: string }>('crear-unidad', { title: 'Producto escalar' });
  const ahora = new Date().toISOString();
  f.store.saveTask({ id: 't-1', revision: 1, unitId: unidad.id, kind: 'libre', prompt: 'Explica', cues: ['1', '2', '3', '4', '5'], reference: 'r', rubric: ['r'], createdAt: ahora, model: { provider: 'p', id: 'm' } }, null);
  const base = {
    id: 'i-1', unitId: unidad.id, taskId: 't-1', taskKind: 'libre', openedAt: ahora, confidence: 50, cueLevel: 0, cueLevelAtFreeze: 0,
    answer: 'a', answerHash: answerHash('a'), frozenAt: ahora, contextLabel: 'libre', judgments: [],
  } as const;
  const abierto = f.store.saveAttempt({ ...base, revision: 1, status: 'frozen', grades: [] } as never, null);
  await plan(f, 'Plan', ['tarea:Hoja 1']);
  f.avanzar(1000);
  assert.equal(await f.vigente(), null, 'con el intento abierto calla');
  f.avanzar(HORA);
  assert.equal(await f.vigente(), null, 'por más que pase el tiempo');
  assert.equal(f.registro().length, 0);
  f.store.saveAttempt({ ...base, revision: 2, status: 'graded', grades: [{ fidelity: 3, use: null, failureType: null, gradedAt: new Date().toISOString(), correction: false }] } as never, abierto.revision);
  await f.call('crear-unidad', { title: 'Otra' }); // el cierre del intento llega como una escritura del dominio
  f.avanzar(1000);
  assert.ok(await f.vigente(), 'al cerrarse el intento, aparece');
});

test('no se hace vigente con un turno en curso: la candidata aparece cuando el turno termina', async t => {
  const f = await fixture(t);
  f.chats.set('chat-ocupado', { id: 'chat-ocupado', title: 'Hablando', updatedAt: new Date().toISOString(), messages: 2 });
  f.ocupar('chat-ocupado', true);
  await plan(f, 'Plan', ['tarea:Hoja 1']);
  f.avanzar(1000);
  assert.equal(await f.vigente(), null, 'con el turno en curso calla');
  f.avanzar(HORA);
  assert.equal(await f.vigente(), null);
  f.ocupar('chat-ocupado', false);
  f.estudio.alTerminarTurno('chat-ocupado');
  f.avanzar(1000);
  assert.ok(await f.vigente(), 'al terminar el turno aparece');
});

test('no se hace vigente en los ocho segundos siguientes a la última edición de un cuaderno', async t => {
  const f = await fixture(t);
  const cuaderno = await f.call<{ id: string; revision: number }>('crear-cuaderno', { title: 'Apuntes', kind: 'libre' });
  await plan(f, 'Plan', ['tarea:Hoja 1']);
  f.avanzar(1000);
  await f.call('guardar-cuaderno', { id: cuaderno.id, expectedRevision: cuaderno.revision, title: 'Apuntes', kind: 'libre', blocks: [] });
  f.avanzar(5000);
  assert.equal(await f.vigente(), null, 'a los cinco segundos de editar calla');
  assert.equal(f.registro().length, 0);
  f.avanzar(4000);
  assert.ok(await f.vigente(), 'pasados los ocho segundos aparece sin más eventos');
});

test('descartar sigue callando aunque haya actividad en una conversación sobre otra tarea del mismo plan', async t => {
  const f = await fixture(t);
  const p = await plan(f, 'Plan', ['tarea:Hoja 1', 'tarea:Hoja 2']);
  const primera = (await f.vigente())!;
  await f.hablarlo('chat-hoja-1', primera.id);
  await marcarHecho(f, p, p.ids['Hoja 1']!);
  f.avanzar(HORA);
  const segunda = (await f.vigente())!;
  assert.equal(segunda.elementoId, p.ids['Hoja 2']);
  f.avanzar(HORA);
  await f.call('descartar-recomendacion', { id: segunda.id });
  // La conversación de la Hoja 1 vuelve a tener actividad después del descarte: no es evidencia sobre la Hoja 2.
  f.avanzar(HORA);
  f.chats.get('chat-hoja-1')!.updatedAt = new Date().toISOString();
  f.estudio.alTerminarTurno('chat-hoja-1');
  f.avanzar(3 * HORA);
  assert.equal(await f.vigente(), null);
  assert.equal(f.registro().filter(r => r.estado === 'vigente').length, 0);
});

test('apagar «Recomendaciones del tutor» retira la vigente como caducada, sin callar nada, y apagado no nace ninguna', async t => {
  const f = await fixture(t);
  const p = await plan(f, 'Plan', ['tarea:Hoja 1']);
  const r = (await f.vigente())!;
  f.avanzar(100);
  f.ajustes.recomendaciones = false;
  f.estudio.alCambiarAjustes();
  const antes = f.avisos.length;
  f.avanzar(300);
  assert.equal(await f.vigente(), null);
  const cerrada = f.registro().find(x => x.id === r.id)!;
  assert.deepEqual([cerrada.estado, cerrada.caducidad, cerrada.cerradaEn], ['caducada', 'ajuste', new Date(AHORA + 100 + 300).toISOString()]);
  assert.ok(f.avisos.length > antes, 'avisa a las pantallas de que se retiró');
  // Apagado, ni un cambio del plan ni el paso del tiempo hacen nacer otra.
  await plan(f, 'Otro plan', ['tarea:Hoja 2']);
  await marcarHecho(f, p, p.ids['Hoja 1']!);
  f.avanzar(2 * HORA);
  assert.equal(await f.vigente(), null);
  assert.equal(f.registro().length, 1);
});

test('con el interruptor apagado y una vigente guardada, la lectura devuelve null sin esperar a evaluar', async t => {
  const f = await fixture(t);
  await plan(f, 'Plan', ['tarea:Hoja 1']);
  const r = (await f.vigente())!;
  // Se apaga sin avisar del cambio de ajustes: nada reevalúa, y la vigente guardada no debe servirse.
  f.ajustes.recomendaciones = false;
  assert.equal(await f.vigente(), null);
  assert.equal(f.registro().find(x => x.id === r.id)!.estado, 'vigente');
});

test('encender de nuevo reevalúa desde cero: la retirada por el interruptor no calla ni impone la hora de separación', async t => {
  const f = await fixture(t);
  await plan(f, 'Plan', ['tarea:Hoja 1']);
  const primera = (await f.vigente())!;
  f.ajustes.recomendaciones = false;
  f.estudio.alCambiarAjustes();
  f.avanzar(300);
  assert.equal(await f.vigente(), null);
  f.ajustes.recomendaciones = true;
  f.estudio.alCambiarAjustes();
  f.avanzar(300);
  const nueva = (await f.vigente())!;
  assert.notEqual(nueva.id, primera.id);
  assert.equal(nueva.elementoId, primera.elementoId, 'la misma tarea, porque no se descartó');
  assert.equal(nueva.estado, 'vigente');
});

test('con el interruptor apagado desde el principio no nace ninguna, ni al abrir ni al leer', async t => {
  const f = await fixture(t);
  f.ajustes.recomendaciones = false;
  await plan(f, 'Plan', ['tarea:Hoja 1']);
  f.avanzar(2000);
  assert.equal(await f.vigente(), null);
  assert.equal(f.registro().length, 0);
});

test('«mostrada» anota la primera apertura del spotlight y la recomendación sigue vigente', async t => {
  const f = await fixture(t);
  await plan(f, 'Plan', ['tarea:Hoja 1']);
  const r = (await f.vigente())!;
  assert.equal((r as { mostradaEn?: string | null }).mostradaEn, null);
  f.avanzar(1000);
  const primera = await f.call<{ mostradaEn: string | null }>('mostrada-recomendacion', { id: r.id });
  assert.equal(primera.mostradaEn, new Date(AHORA + 1000).toISOString());
  f.avanzar(1000);
  assert.equal((await f.call<{ mostradaEn: string }>('mostrada-recomendacion', { id: r.id })).mostradaEn, primera.mostradaEn, 'solo la primera vez');
  const vigente = (await f.vigente())!;
  assert.equal(vigente.estado, 'vigente');
  assert.equal(vigente.id, r.id);
  assert.equal(vigente.aplazadaEn, null);
  await f.call('descartar-recomendacion', { id: r.id });
  await assert.rejects(f.call('mostrada-recomendacion', { id: r.id }), /ya no está vigente/);
});

test('la superficie de la recomendación es su proyección: vigente con sus funciones sin turno y, cerrada, solo el contenido', async t => {
  const f = await fixture(t);
  const p = await plan(f, 'Dominar álgebra lineal', ['tarea:Resolver la hoja 1']);
  const r = (await f.vigente())!;
  const leer = async () => (await f.call<{ surface: { createSurface: { surfaceId: string; dataModel?: unknown; components: Record<string, unknown>[] } } } | null>('superficie', { componente: 'RecomendacionDelTutor', id: r.id }))!.surface.createSurface;
  const llamadaDe = (accion: unknown) => (accion as { functionCall: { '@call': string; args: Record<string, unknown> } }).functionCall;

  const vigente = await leer();
  assert.equal(vigente.surfaceId, `RecomendacionDelTutor:${r.id}`);
  const raiz = vigente.components[0]!;
  assert.deepEqual([raiz.estado, raiz.titulo, raiz.visto, raiz.recomendado], ['vigente', 'Resolver la hoja 1', r.motivo.visto, r.motivo.recomendado]);
  assert.deepEqual([raiz.tipo, raiz.consejo, raiz.porque], ['planificar-tarea', 'Plantea «Resolver la hoja 1» antes de empezar', 'Sigue pendiente y aún no la has planteado.']);
  assert.equal('ancla' in raiz, false);
  assert.equal('elementos' in raiz, false);
  assert.equal('masTarde' in raiz, false);
  assert.equal('empezar' in raiz, false, '«Planificar una tarea» no se empieza: allí la principal es «Hablarlo»');
  assert.deepEqual(vigente.dataModel, { ocupado: false, error: '' });
  assert.deepEqual(llamadaDe(raiz.hablar), { '@call': 'hablarRecomendacion', args: { id: r.id, titulo: 'Resolver la hoja 1' } });
  assert.deepEqual(llamadaDe(raiz.descartar), { '@call': 'descartarRecomendacion', args: { id: r.id } });

  await f.call('descartar-recomendacion', { id: r.id });
  const cerrada = await leer();
  const resuelta = cerrada.components[0]!;
  assert.equal(resuelta.estado, 'descartada');
  assert.deepEqual([resuelta.hablar, resuelta.descartar, resuelta.empezar, cerrada.dataModel], [undefined, undefined, undefined, undefined]);
  assert.equal(await f.call('superficie', { componente: 'RecomendacionDelTutor', id: 'no-existe' }), null);
});

// ——— «Cambiar de enfoque en una unidad» (ticket 20 de agente-proactivo) ———

type Fallo = 'acceso' | 'precision' | 'estructural' | 'discriminacion' | 'aplicacion' | 'transferencia';
/** Un intento calificado de una unidad, tal como lo deja la práctica. Los que no se indican valen: sin fallo, confianza 50, fidelidad 3, sin pistas. */
interface Sembrado { fallo?: Fallo | null; confianza?: number; fidelidad?: 0 | 1 | 2 | 3; pistas?: number; haceDias?: number }

let contador = 0;
/** Guarda intentos calificados (el más antiguo primero, a un día entre sí salvo `haceDias`) y avisa con una escritura del dominio (una unidad sin intentos), que es como llegan al tutor. */
async function sembrar(f: F, unidadId: string, intentos: Sembrado[]): Promise<void> {
  const taskId = `tarea-${unidadId}`;
  if (!f.store.getTask(taskId)) {
    f.store.saveTask({ id: taskId, revision: 1, unitId: unidadId, kind: 'libre', prompt: 'Explica', cues: ['1', '2', '3', '4', '5'], reference: 'r', rubric: ['r'], createdAt: new Date().toISOString(), model: { provider: 'p', id: 'm' } }, null);
  }
  intentos.forEach((i, orden) => {
    const abierto = new Date(Date.now() - (i.haceDias ?? intentos.length - orden) * DIA);
    const congelado = new Date(abierto.getTime() + 10 * 60_000).toISOString();
    f.store.saveAttempt({
      id: `intento-${++contador}`, revision: 1, unitId: unidadId, taskId, taskKind: 'libre', openedAt: abierto.toISOString(), confidence: i.confianza ?? 50, cueLevel: i.pistas ?? 0, cueLevelAtFreeze: i.pistas ?? 0,
      answer: 'a', answerHash: answerHash('a'), frozenAt: congelado, status: 'graded', contextLabel: 'libre', judgments: [],
      grades: [{ fidelity: i.fidelidad ?? 3, use: null, failureType: i.fallo ?? null, gradedAt: congelado, correction: false }],
    } as never, null);
  });
  await f.call('crear-unidad', { title: `Evento ${++contador}` });
}

const unidad = (f: F, title: string) => f.call<{ id: string }>('crear-unidad', { title });
const enfoque = async (f: F) => { const r = await f.vigente(); return r && r.tipo === 'cambiar-enfoque' ? r : null; };

test('el mismo tipo de fallo en tres intentos seguidos recomienda cambiar de enfoque, anclado a la unidad y citando sus intentos', async t => {
  const f = await fixture(t);
  const u = await unidad(f, 'Vectores');
  await sembrar(f, u.id, [{ fallo: 'precision' }, { fallo: 'discriminacion' }, { fallo: 'discriminacion' }, { fallo: 'discriminacion' }]);
  const r = (await f.vigente())!;
  assert.equal(r.tipo, 'cambiar-enfoque');
  assert.deepEqual(r.ancla, { tipo: 'unidad', id: u.id });
  assert.equal(r.elementoId, null);
  assert.equal(r.estado, 'vigente');
  const dia = (haceDias: number) => new Date(AHORA - haceDias * DIA).toISOString().slice(0, 10);
  assert.equal(r.motivo.visto, `Los tres últimos intentos de «Vectores» (${dia(3)}, ${dia(2)}, ${dia(1)}) fallaron en lo mismo: distinguir unas ideas de otras.`);
  // Solo propone cambios fuera de la práctica y nunca elige el tipo de tarea ni dice qué toca.
  assert.match(r.motivo.recomendado, /^Te recomiendo cambiar de enfoque fuera de la práctica: .*otra fuente.*ejemplos resueltos.*conversación con el tutor.*capacidad y el criterio/);
  for (const frase of [r.motivo.visto, r.motivo.recomendado]) {
    assert.doesNotMatch(frase, /ponte con|empieza por|ahora toca|te toca|toca hacer/i);
    assert.doesNotMatch(frase, /guiada|libre|estructural|aplicada|comparaci[oó]n|transferencia/i, 'el tipo de tarea es del regulador');
  }
  assert.deepEqual([(r as unknown as { titulo: string }).titulo, (r as unknown as { objeto: string }).objeto], ['Vectores', 'Vectores']);
  assert.equal(f.usosDelModelo(), 0);
  assert.deepEqual(f.registro().map(x => x.id), [r.id]);
});

test('frontera del tipo de fallo: dos seguidos no bastan, tres sí; un intento distinto o sin fallo entre ellos lo rompe', async t => {
  const f = await fixture(t);
  const dos = await unidad(f, 'Dos');
  await sembrar(f, dos.id, [{ fallo: 'precision' }, { fallo: 'precision' }]);
  assert.equal(await enfoque(f), null, 'dos seguidos');
  const roto = await unidad(f, 'Roto');
  await sembrar(f, roto.id, [{ fallo: 'precision' }, { fallo: 'precision' }, { fallo: null }, { fallo: 'precision' }]);
  assert.equal(await enfoque(f), null, 'sin fallo entre medias: no son seguidos');
  const otro = await unidad(f, 'Otro fallo');
  await sembrar(f, otro.id, [{ fallo: 'precision' }, { fallo: 'acceso' }, { fallo: 'precision' }]);
  assert.equal(await enfoque(f), null, 'otro tipo de fallo entre medias');
  const tres = await unidad(f, 'Tres');
  await sembrar(f, tres.id, [{ fallo: null }, { fallo: 'precision' }, { fallo: 'precision' }, { fallo: 'precision' }]);
  assert.equal((await enfoque(f))!.ancla.id, tres.id, 'tres seguidos tras un intento sin fallo');
  assert.equal(f.registro().length, 1);
});

test('frontera de las pistas: tres intentos con pistas de nivel 4 o más; el nivel 3 no cuenta y abrir la fuente (6) sí', async t => {
  const f = await fixture(t);
  const bajas = await unidad(f, 'Pistas bajas');
  await sembrar(f, bajas.id, [{ pistas: 4 }, { pistas: 3 }, { pistas: 5 }]);
  assert.equal(await enfoque(f), null, 'un intento con pistas de nivel 3');
  const dos = await unidad(f, 'Dos con pistas');
  await sembrar(f, dos.id, [{ pistas: 0 }, { pistas: 5 }, { pistas: 4 }]);
  assert.equal(await enfoque(f), null, 'solo dos con pistas altas');
  const altas = await unidad(f, 'Pistas altas');
  await sembrar(f, altas.id, [{ pistas: 0 }, { pistas: 4 }, { pistas: 5 }, { pistas: 6 }]);
  const r = (await enfoque(f))!;
  assert.equal(r.ancla.id, altas.id);
  assert.match(r.motivo.visto, /^Los tres últimos intentos de «Pistas altas» \(.*\) necesitaron pistas de nivel 4 o más/);
});

test('frontera de la confianza: 50 puntos por encima del juicio (cant = 0, fluent = 100) en los tres últimos bastan, 49 en uno no', async t => {
  const f = await fixture(t);
  const cuarentaYNueve = await unidad(f, 'Confianza 49');
  await sembrar(f, cuarentaYNueve.id, [{ confianza: 50, fidelidad: 0 }, { confianza: 49, fidelidad: 0 }, { confianza: 50, fidelidad: 0 }]);
  assert.equal(await enfoque(f), null, '49 en uno de los tres');
  const calibrada = await unidad(f, 'Bien calibrada');
  await sembrar(f, calibrada.id, [{ confianza: 100, fidelidad: 3 }, { confianza: 100, fidelidad: 3 }, { confianza: 100, fidelidad: 3 }]);
  assert.equal(await enfoque(f), null, 'una respuesta completa con toda la confianza está bien calibrada');
  const dos = await unidad(f, 'Solo dos');
  await sembrar(f, dos.id, [{ confianza: 90, fidelidad: 0 }, { confianza: 20, fidelidad: 0 }, { confianza: 90, fidelidad: 0 }]);
  assert.equal(await enfoque(f), null, 'uno de los tres no llega');
  const cincuenta = await unidad(f, 'Confianza 50');
  // Los intentos antiguos no cuentan: solo los tres últimos.
  await sembrar(f, cincuenta.id, [{ confianza: 0, fidelidad: 3 }, { confianza: 50, fidelidad: 0 }, { confianza: 90, fidelidad: 1 }, { confianza: 100, fidelidad: 0 }]);
  const r = (await enfoque(f))!;
  assert.equal(r.ancla.id, cincuenta.id);
  assert.ok(r.motivo.visto.includes('dijiste estar seguro al 50 %, 90 %, 100 % y los valoraste como «No lo tenía», «Errores importantes», «No lo tenía».'), r.motivo.visto);
});

test('mira la historia de práctica entera de la unidad, no solo las últimas cuatro semanas', async t => {
  const f = await fixture(t);
  const u = await unidad(f, 'Antigua');
  await sembrar(f, u.id, [{ fallo: 'estructural', haceDias: 92 }, { fallo: 'estructural', haceDias: 91 }, { fallo: 'estructural', haceDias: 90 }]);
  const r = (await f.vigente())!;
  assert.deepEqual([r.tipo, r.ancla.id], ['cambiar-enfoque', u.id]);
});

test('la recomendación caduca en silencio cuando un intento nuevo rompe el patrón', async t => {
  const f = await fixture(t);
  const u = await unidad(f, 'Vectores');
  await sembrar(f, u.id, [{ fallo: 'aplicacion' }, { fallo: 'aplicacion' }, { fallo: 'aplicacion' }]);
  const r = (await f.vigente())!;
  await sembrar(f, u.id, [{ haceDias: 0 }]);
  assert.equal(await f.vigente(), null);
  const cerrada = f.registro().find(x => x.id === r.id)!;
  assert.deepEqual([cerrada.estado, cerrada.caducidad], ['caducada', 'disparador']);
});

test('descartar silencia esa unidad hasta un intento calificado nuevo, y otras unidades siguen a lo suyo', async t => {
  const f = await fixture(t);
  const u = await unidad(f, 'Vectores');
  await sembrar(f, u.id, [{ fallo: 'acceso' }, { fallo: 'acceso' }, { fallo: 'acceso' }]);
  const r = (await f.vigente())!;
  await f.call('descartar-recomendacion', { id: r.id });
  f.avanzar(2 * HORA);
  await f.call('crear-unidad', { title: 'Otro evento' });
  f.avanzar(2 * DIA);
  assert.equal(await f.vigente(), null, 'el paso del tiempo y otros eventos no la devuelven');
  // Un intento abandonado no es evidencia nueva.
  f.store.saveAttempt({
    id: 'abandonado', revision: 1, unitId: u.id, taskId: `tarea-${u.id}`, taskKind: 'libre', openedAt: new Date().toISOString(), confidence: 50, cueLevel: 0, cueLevelAtFreeze: null,
    answer: '', answerHash: null, frozenAt: null, status: 'abandoned', contextLabel: 'libre', judgments: [], grades: [],
  } as never, null);
  await f.call('crear-unidad', { title: 'Más eventos' });
  assert.equal(await f.vigente(), null, 'un intento abandonado no levanta el silencio');
  // Otra unidad atascada no está silenciada.
  const otra = await unidad(f, 'Matrices');
  await sembrar(f, otra.id, [{ fallo: 'acceso' }, { fallo: 'acceso' }, { fallo: 'acceso' }]);
  const deOtra = (await f.vigente())!;
  assert.equal(deOtra.ancla.id, otra.id);
  await f.call('descartar-recomendacion', { id: deOtra.id });
  f.avanzar(HORA);
  // Un intento calificado nuevo que mantiene el patrón es evidencia nueva: vuelve.
  await sembrar(f, u.id, [{ fallo: 'acceso', haceDias: 0 }]);
  const vuelve = (await f.vigente())!;
  assert.notEqual(vuelve.id, r.id);
  assert.equal(vuelve.ancla.id, u.id);
  assert.equal(f.registro().find(x => x.id === r.id)!.estado, 'descartada', 'lo descartado se recuerda');
});

test('convive con «Planificar una tarea»: son objetos distintos, así que las dos están vigentes, y las dos gastan el mismo presupuesto', async t => {
  const f = await fixture(t);
  await plan(f, 'Dominar álgebra lineal', ['tarea:Resolver la hoja 1']);
  const u = await unidad(f, 'Vectores');
  await sembrar(f, u.id, [{ fallo: 'precision' }, { fallo: 'precision' }, { fallo: 'precision' }]);
  const vigentes = await f.vigentes();
  assert.deepEqual(vigentes.map(r => r.tipo), ['cambiar-enfoque', 'planificar-tarea'], 'la evidencia de dificultad va antes que la estructura del plan');
  assert.equal(f.registro().length, 2, 'las dos cuentan para el tope diario');
});

test('«Hablarlo» sobre una unidad abre una conversación con su contexto, vinculada a la unidad, y marca la aceptada', async t => {
  const f = await fixture(t);
  const area = await f.call<{ id: string }>('crear-espacio', { name: 'Matemáticas' });
  await f.call('activar-espacio', { areaId: area.id });
  const u = await f.call<{ id: string }>('crear-unidad', { title: 'Vectores', capability: 'Distinguir vectores de escalares', criterion: 'Clasifico diez ejemplos sin error' });
  await sembrar(f, u.id, [{ fallo: 'discriminacion' }, { fallo: 'discriminacion' }, { fallo: 'discriminacion' }]);
  const r = (await f.vigente())!;
  f.avanzar(HORA);
  const contexto = await f.hablarlo('chat-enfoque', r.id);
  assert.match(contexto.content, /^\[Study context\] — the learner opened this conversation from a tutor recommendation to change approach on the unit «Vectores»/);
  assert.match(contexto.content, /What he wants to be able to do: Distinguir vectores de escalares/);
  assert.ok(contexto.content.includes(`What the tutor saw: ${r.motivo.visto}`));
  assert.ok(contexto.content.includes(`What the tutor recommended: ${r.motivo.recomendado}`));
  assert.match(contexto.content, /Recent attempts, most recent first:\n- .* libre, valorado, fidelidad 3\/3/);
  assert.match(contexto.content, /do not choose it/);
  assert.deepEqual([contexto.details.tipo, contexto.details.titulo, contexto.details.unidadId], ['recomendacion', 'Cambiar de enfoque en «Vectores»', u.id]);
  assert.deepEqual(contexto.details.lineas, [r.motivo.visto, r.motivo.recomendado]);
  const aceptada = f.registro().find(x => x.id === r.id)!;
  assert.deepEqual([aceptada.estado, aceptada.conversacionId], ['aceptada', 'chat-enfoque']);
  assert.equal(f.store.getConversation('chat-enfoque')!.unitId, u.id);
});

test('la superficie de «Cambiar de enfoque» sin Propuesta ofrece «Empezar» en la unidad', async t => {
  const f = await fixture(t);
  const u = await unidad(f, 'Vectores');
  await sembrar(f, u.id, [{ fallo: 'transferencia' }, { fallo: 'transferencia' }, { fallo: 'transferencia' }]);
  const r = (await f.vigente())!;
  const superficie = (await f.call<{ surface: { createSurface: { components: Record<string, unknown>[] } } }>('superficie', { componente: 'RecomendacionDelTutor', id: r.id })).surface.createSurface;
  const raiz = superficie.components[0]!;
  assert.deepEqual([raiz.estado, raiz.titulo, raiz.visto], ['vigente', 'Vectores', r.motivo.visto]);
  assert.deepEqual([raiz.tipo, raiz.consejo, raiz.porque], ['cambiar-enfoque', 'Prueba otro enfoque en «Vectores»', 'Fallas siempre en lo mismo: llevarlo a un contexto nuevo.']);
  assert.equal(raiz.aplicar, undefined);
  const llamadaDe = (accion: unknown) => (accion as { functionCall: { '@call': string; args: Record<string, unknown> } }).functionCall;
  assert.deepEqual(llamadaDe(raiz.empezar), { '@call': 'abrirDestino', args: { ruta: `/unidad/${u.id}` } });
});

test('si la unidad se archiva antes de leer la superficie, «Cambiar de enfoque» ya no ofrece «Empezar»', async t => {
  const f = await fixture(t);
  const u = await unidad(f, 'Vectores');
  await sembrar(f, u.id, [{ fallo: 'transferencia' }, { fallo: 'transferencia' }, { fallo: 'transferencia' }]);
  const r = (await f.vigente())!;
  await f.call('archivar-unidad', { id: u.id, expectedRevision: f.store.getUnit(u.id)!.revision });
  const { surface } = (await f.call<{ surface: { createSurface: { components: Record<string, unknown>[] } } }>('superficie', { componente: 'RecomendacionDelTutor', id: r.id }));
  const raiz = surface.createSurface.components[0]!;
  assert.equal(raiz.estado, 'vigente', 'la evaluación aún no la ha retirado');
  assert.equal('empezar' in raiz, false);
});

test('una unidad archivada no recomienda', async t => {
  const f = await fixture(t);
  const u = await f.call<{ id: string; revision: number }>('crear-unidad', { title: 'Vectores' });
  await sembrar(f, u.id, [{ fallo: 'acceso' }, { fallo: 'acceso' }, { fallo: 'acceso' }]);
  assert.ok(await f.vigente());
  await f.call('archivar-unidad', { id: u.id, expectedRevision: f.store.getUnit(u.id)!.revision });
  assert.equal(await f.vigente(), null);
  assert.equal(f.registro().find(r => r.ancla.id === u.id)!.caducidad, 'disparador');
});

test('el registro exige que el ancla corresponda al tipo', () => {
  const base = {
    id: 'r1', revision: 1, tipo: 'cambiar-enfoque', ancla: { tipo: 'unidad', id: 'u1' }, elementoId: null, areaId: null, motivo: { visto: 'v', recomendado: 'r' },
    estado: 'vigente', creadaEn: '2026-11-30T09:00:00.000Z', cerradaEn: null, aplazadaEn: null, mostradaEn: null, caducidad: null, conversacionId: null,
  };
  assert.equal(parseRecomendacion(base).ancla.tipo, 'unidad');
  assert.throws(() => parseRecomendacion({ ...base, ancla: { tipo: 'plan', id: 'p1' } }), /does not match the recommendation type/);
  assert.throws(() => parseRecomendacion({ ...base, tipo: 'planificar-tarea' }), /does not match the recommendation type/);
});

// ——— «Preparar un hito» (ticket 21 de agente-proactivo) ———

/** La fecha local (YYYY-MM-DD) a tantos días de hoy. */
const fechaEn = (dias: number) => new Date(AHORA + dias * DIA).toISOString().slice(0, 10);

/** Un plan activo cuyos hitos pueden llevar fecha: `hito:Parcial@2026-12-10`. */
async function planConFechas(f: F, goal: string, elementos: string[]) {
  const creado = await f.call<Plan>('crear-plan', { goal });
  const hecho = await f.call<{ id: string; revision: number; elementos: { id: string; titulo: string }[] }>('cambiar-plan', {
    id: creado.id, expectedRevision: creado.revision,
    ops: elementos.map(e => {
      const tipo = e.slice(0, e.indexOf(':'));
      const [titulo, fecha] = e.slice(e.indexOf(':') + 1).split('@');
      return { op: 'add', tipo, titulo, ...(fecha ? { fecha } : {}) };
    }),
  });
  return { id: hecho.id, revision: hecho.revision, ids: Object.fromEntries(hecho.elementos.map(e => [e.titulo, e.id])) };
}

/** El tema pasa a ser una unidad y se le siembran intentos calificados (ninguno si no se indican). */
async function trabajar(f: F, p: { id: string; ids: Record<string, string> }, tema: string, intentos: Sembrado[] = []) {
  const u = await f.call<{ id: string; revision: number }>('trabajar-tema', { planId: p.id, elementoId: p.ids[tema] });
  if (intentos.length) await sembrar(f, u.id, intentos);
  return u;
}

/** Un ritmo de estudio de cuatro semanas seguidas (28 días estudiados, en una unidad que luego se archiva): lo que queda antes de cualquier hito de estas pruebas cabe, y «Plan en riesgo» no se adelanta a «Preparar un hito». */
async function conRitmo(f: F): Promise<void> {
  const u = await f.call<{ id: string; revision: number }>('crear-unidad', { title: 'Ritmo' });
  await sembrar(f, u.id, Array.from({ length: 28 }, (_, d) => ({ fidelidad: 3, haceDias: d })));
}

const hito = async (f: F) => { const r = await f.vigente(); return r && r.tipo === 'preparar-hito' ? r : null; };
const filasDe = (r: unknown) => (r as { filas: string[] }).filas;

test('un hito en diez días con un tema sin trabajar y una unidad sin práctica con éxito antes de él recomienda prepararlo, anclado al plan y citando lo débil', async t => {
  const f = await fixture(t);
  await conRitmo(f);
  const p = await planConFechas(f, 'Dominar álgebra lineal', [
    'tema:Listo', 'tema:Vectores', 'tema:Matrices', 'tarea:Resolver la hoja 1', `hito:Parcial@${fechaEn(10)}`, 'tema:Después',
  ]);
  await trabajar(f, p, 'Listo', [{ fidelidad: 3, pistas: 0 }]);
  await trabajar(f, p, 'Matrices', [{ fidelidad: 2 }, { fidelidad: 3, pistas: 1 }]);
  const r = (await hito(f))!;
  assert.ok(r, 'el hito próximo gana a «Planificar una tarea»');
  assert.deepEqual(r.ancla, { tipo: 'plan', id: p.id });
  assert.equal(r.elementoId, p.ids['Parcial']);
  assert.deepEqual(filasDe(r), [p.ids['Vectores'], p.ids['Matrices']], 'los débiles, en el orden del plan: ni el logrado, ni la tarea, ni lo posterior al hito');
  assert.match(r.motivo.visto, new RegExp(`^El hito «Parcial» de «Dominar álgebra lineal» es dentro de 10 días \\(${fechaEn(10)}\\) y, antes de él en el plan, `));
  assert.match(r.motivo.visto, /sigue sin trabajar «Vectores»/);
  assert.match(r.motivo.visto, /no tiene aún práctica con éxito «Matrices»/);
  assert.doesNotMatch(r.motivo.visto, /Listo|Resolver|Después/);
  for (const frase of [r.motivo.visto, r.motivo.recomendado]) assert.doesNotMatch(frase, /ponte con|empieza por|ahora toca|te toca|toca hacer/i);
  assert.deepEqual([(r as unknown as { titulo: string }).titulo, (r as unknown as { objeto: string }).objeto], ['Parcial', 'Dominar álgebra lineal']);
  assert.equal(f.usosDelModelo(), 0);
  assert.equal(f.registro().length, 1);
});

test('frontera de los días: el hito de hoy y el de catorce días cuentan; el de quince y el de ayer no', async t => {
  const f = await fixture(t);
  await planConFechas(f, 'Quince', ['tema:Sin trabajar', `hito:Lejano@${fechaEn(15)}`]);
  await planConFechas(f, 'Ayer', ['tema:Sin trabajar', `hito:Pasado@${fechaEn(-1)}`]);
  assert.equal(await hito(f), null, 'a quince días y ayer: nada');
  assert.equal(f.registro().length, 0);
  const catorce = await planConFechas(f, 'Catorce', ['tema:Sin trabajar', `hito:Justo@${fechaEn(14)}`]);
  const r = (await hito(f))!;
  assert.equal(r.ancla.id, catorce.id);
  assert.match(r.motivo.visto, /es dentro de 14 días/);
  await f.call('descartar-recomendacion', { id: r.id });
  f.avanzar(HORA);
  const hoy = await planConFechas(f, 'Hoy', ['tema:Sin trabajar', `hito:Ahora@${fechaEn(0)}`]);
  const deHoy = (await hito(f))!;
  assert.equal(deHoy.ancla.id, hoy.id);
  assert.match(deHoy.motivo.visto, /es hoy/);
});

test('sin un hito con fecha, o sin nada débil antes de él, o con el hito ya hecho, no recomienda nada', async t => {
  const f = await fixture(t);
  await planConFechas(f, 'Sin fecha', ['tema:Sin trabajar', 'hito:Sin fecha']);
  const bien = await planConFechas(f, 'Todo bien', ['tema:Logrado', 'tarea:Leer', `hito:Parcial@${fechaEn(5)}`]);
  await trabajar(f, bien, 'Logrado', [{ fidelidad: 3 }]);
  const hecho = await planConFechas(f, 'Hito hecho', ['tema:Sin trabajar', `hito:Entregado@${fechaEn(5)}`]);
  await marcarHecho(f, hecho, hecho.ids['Entregado']!);
  await planConFechas(f, 'Lo débil, después', [`hito:Parcial@${fechaEn(5)}`, 'tema:Sin trabajar']);
  assert.equal(await hito(f), null);
  assert.equal(f.registro().filter(r => r.tipo === 'preparar-hito').length, 0);
});

test('un éxito es acceso pleno y fidelidad completa: con pistas o a medias la unidad sigue débil; el tema cuya unidad se archivó no cuenta', async t => {
  const f = await fixture(t);
  await conRitmo(f);
  const p = await planConFechas(f, 'Plan', ['tema:Primero', 'tema:Con pistas', 'tema:A medias', 'tema:Archivado', `hito:Parcial@${fechaEn(14)}`]);
  // El primero es el paso propuesto (sin volcado) y además está logrado: no cuenta.
  await trabajar(f, p, 'Primero', [{ fidelidad: 3 }]);
  await trabajar(f, p, 'Con pistas', [{ fidelidad: 3, pistas: 1 }]);
  await trabajar(f, p, 'A medias', [{ fidelidad: 2 }]);
  const archivada = await trabajar(f, p, 'Archivado');
  await f.call('archivar-unidad', { id: archivada.id, expectedRevision: archivada.revision });
  const r = (await hito(f))!;
  assert.deepEqual(filasDe(r), [p.ids['Con pistas'], p.ids['A medias']]);
});

test('no repite el paso propuesto ni los repasos de hoy', async t => {
  const f = await fixture(t);
  await conRitmo(f);
  const p = await planConFechas(f, 'Plan', ['tema:Paso', 'tema:Repaso', 'tema:Libre', `hito:Parcial@${fechaEn(6)}`]);
  // El primero no está definido ni tiene volcado: es el paso propuesto principal. El segundo, definido, con volcado y un fallo antiguo: su repaso vence hoy.
  await trabajar(f, p, 'Paso');
  const repaso = await trabajar(f, p, 'Repaso');
  await f.call('editar-unidad', { id: repaso.id, expectedRevision: repaso.revision, capability: 'Repasar vectores', criterion: 'Los repaso sin mirar' });
  await f.call('guardar-volcado', { unitId: repaso.id, texto: 'Lo que sabía' });
  await sembrar(f, repaso.id, [{ fidelidad: 0, haceDias: 5 }]);
  const inicio = await f.call<{ paso: { titulo: string } | null; repasos: { titulo: string }[] }>('inicio');
  assert.equal(inicio.paso?.titulo, 'Paso');
  assert.deepEqual(inicio.repasos.map(x => x.titulo), ['Repaso']);
  const r = (await hito(f))!;
  assert.deepEqual(filasDe(r), [p.ids['Libre']], 'solo lo que el inicio no muestra');
  assert.doesNotMatch(r.motivo.visto, /Paso|Repaso/);
});

test('caduca si lo débil se trabaja o si el hito pasa', async t => {
  const f = await fixture(t);
  await conRitmo(f);
  const p = await planConFechas(f, 'Plan', ['tema:Vectores', `hito:Parcial@${fechaEn(3)}`]);
  const r = (await hito(f))!;
  await trabajar(f, p, 'Vectores', [{ fidelidad: 3 }]);
  assert.equal(await hito(f), null);
  assert.deepEqual(f.registro().map(x => [x.id, x.estado, x.caducidad]), [[r.id, 'caducada', 'disparador']]);
  // Otro plan; esta vez es el paso del tiempo el que retira el hito (antes de los siete días).
  f.avanzar(HORA);
  const q = await planConFechas(f, 'Otro', ['tema:Sin trabajar', `hito:Entrega@${fechaEn(5)}`]);
  const segunda = (await hito(f))!;
  assert.equal(segunda.ancla.id, q.id);
  f.avanzar(6 * DIA);
  assert.equal(await hito(f), null, 'el hito ya pasó');
  const cerrada = f.registro().find(x => x.id === segunda.id)!;
  assert.deepEqual([cerrada.estado, cerrada.caducidad], ['caducada', 'disparador']);
});

test('descartarla la silencia en ese plan hasta que el plan cambie', async t => {
  const f = await fixture(t);
  const p = await planConFechas(f, 'Plan', ['tema:Vectores', `hito:Parcial@${fechaEn(4)}`]);
  const r = (await hito(f))!;
  await f.call('descartar-recomendacion', { id: r.id });
  f.avanzar(2 * HORA);
  assert.equal(await hito(f), null);
  f.avanzar(HORA);
  assert.equal(await hito(f), null, 'el paso del tiempo no la devuelve');
  const otro = await planConFechas(f, 'Otro plan', ['tema:Probabilidad', `hito:Examen@${fechaEn(8)}`]);
  const deOtro = (await hito(f))!;
  assert.equal(deOtro.ancla.id, otro.id, 'otro plan no está silenciado');
  await f.call('descartar-recomendacion', { id: deOtro.id });
  f.avanzar(2 * HORA);
  // Un cambio en el plan es evidencia nueva.
  await f.call('cambiar-plan', { id: p.id, expectedRevision: p.revision, ops: [{ op: 'add', tipo: 'tema', titulo: 'Un tema más', index: 1 }] });
  const vuelve = (await hito(f))!;
  assert.equal(vuelve.ancla.id, p.id);
  assert.notEqual(vuelve.id, r.id);
});

test('convive con los otros tipos: la unidad y el hito vigentes, y la tarea del mismo plan espera', async t => {
  const f = await fixture(t);
  await conRitmo(f);
  const p = await planConFechas(f, 'Plan', ['tema:Sin trabajar', 'tarea:Resolver la hoja 1', `hito:Parcial@${fechaEn(7)}`]);
  const u = await unidad(f, 'Vectores');
  await sembrar(f, u.id, [{ fallo: 'precision' }, { fallo: 'precision' }, { fallo: 'precision' }]);
  const vigentes = await f.vigentes();
  assert.deepEqual(vigentes.map(r => [r.tipo, r.ancla.id]), [['cambiar-enfoque', u.id], ['preparar-hito', p.id]]);
  assert.equal(f.registro().length, 2, 'la tarea que espera no se guarda');
  await f.call('descartar-recomendacion', { id: vigentes[1]!.id });
  assert.deepEqual((await f.vigentes()).map(r => r.tipo), ['cambiar-enfoque'], 'la hora de separación también separa un tipo del otro');
  await f.avanzarYAsentar(HORA);
  assert.deepEqual((await f.vigentes()).map(r => r.tipo), ['cambiar-enfoque', 'planificar-tarea']);
  assert.equal(f.registro().length, 3, 'las tres cuentan para el tope diario');
});

test('«Hablarlo» abre una conversación con el hito, su fecha y lo que el tutor vio, y la superficie destaca las filas débiles y el hito', async t => {
  const f = await fixture(t);
  const p = await planConFechas(f, 'Dominar álgebra lineal', ['tema:Vectores', 'tema:Matrices', `hito:Parcial@${fechaEn(9)}`]);
  const r = (await hito(f))!;
  const superficie = await f.call<{ surface: { createSurface: { components: Record<string, unknown>[] } } }>('superficie', { componente: 'RecomendacionDelTutor', id: r.id });
  const raiz = superficie.surface.createSurface.components[0]!;
  assert.equal(raiz.titulo, 'Parcial');
  assert.deepEqual([raiz.tipo, raiz.consejo, raiz.porque], ['preparar-hito', 'Prepara «Parcial»', 'Es dentro de 9 días y hay temas flojos.']);
  assert.equal('empezar' in raiz, false, '«Preparar un hito» no se empieza');
  const contexto = await f.hablarlo('chat-hito', r.id);
  assert.equal(contexto.details.tipo, 'recomendacion');
  assert.equal(contexto.details.titulo, 'Preparar «Parcial»');
  assert.equal(contexto.details.unidadId, null);
  assert.match(contexto.content, new RegExp(`Milestone: Parcial \\(${fechaEn(9)}\\)`));
  assert.match(contexto.content, /What the tutor saw: El hito «Parcial»/);
  assert.match(contexto.content, /- tema: Vectores\n- tema: Matrices\n- hito: Parcial/);
  assert.match(contexto.content, /do not apply it/);
  const aceptada = f.registro().find(x => x.id === r.id)!;
  assert.deepEqual([aceptada.estado, aceptada.conversacionId], ['aceptada', 'chat-hito']);
});

test('el registro: «preparar-hito» se ancla a un plan, trae sus filas, y los registros anteriores a las filas se leen con ninguna', async t => {
  const f = await fixture(t);
  await planConFechas(f, 'Plan', ['tema:Vectores', `hito:Parcial@${fechaEn(2)}`]);
  const vigente = (await hito(f))!;
  const r = f.registro().find(x => x.id === vigente.id)!;
  assert.equal(r.tipo, 'preparar-hito');
  assert.deepEqual(parseRecomendacion(JSON.parse(JSON.stringify(r))), r);
  const { filas: _filas, ...antiguo } = JSON.parse(JSON.stringify(r)) as Record<string, unknown>;
  assert.deepEqual(parseRecomendacion(antiguo).filas, []);
  assert.throws(() => parseRecomendacion({ ...r, ancla: { tipo: 'unidad', id: r.ancla.id } }), /does not match the recommendation type/);
  assert.throws(() => parseRecomendacion({ ...r, filas: 'x' }), /filas must be an array/);
});

test('tras «Hablarlo» con una conversación sobre el hito en las últimas cuatro semanas, no vuelve a ofrecerlo', async t => {
  const f = await fixture(t);
  await planConFechas(f, 'Plan', ['tema:Vectores', `hito:Parcial@${fechaEn(5)}`]);
  const r = (await hito(f))!;
  await f.hablarlo('chat-hito', r.id);
  f.avanzar(2 * HORA);
  assert.equal(await hito(f), null, 'la misma evidencia no la reabre');
  assert.equal(f.registro().filter(x => x.tipo === 'preparar-hito').length, 1);
});

test('el silencio tras descartar se levanta con un intento calificado nuevo en la unidad de un elemento débil citado, y no con uno ajeno', async t => {
  const f = await fixture(t);
  await conRitmo(f);
  const p = await planConFechas(f, 'Plan', ['tema:Primero', 'tema:Vectores', 'tema:Matrices', 'tema:Ajeno', `hito:Parcial@${fechaEn(8)}`]);
  await trabajar(f, p, 'Primero', [{ fidelidad: 3 }]);
  const matrices = await trabajar(f, p, 'Matrices', [{ fidelidad: 1 }]);
  const ajena = await trabajar(f, p, 'Ajeno', [{ fidelidad: 3 }]);
  const r = (await hito(f))!;
  assert.deepEqual(filasDe(r), [p.ids['Vectores'], p.ids['Matrices']]);
  await f.call('descartar-recomendacion', { id: r.id });
  f.avanzar(2 * HORA);
  assert.equal(await hito(f), null);
  await sembrar(f, ajena.id, [{ fidelidad: 3, haceDias: 0 }]);
  assert.equal(await hito(f), null, 'un intento en una unidad no citada no cambia la evidencia');
  await sembrar(f, matrices.id, [{ fidelidad: 1, haceDias: 0 }]);
  const vuelve = (await hito(f))!;
  assert.notEqual(vuelve.id, r.id);
  assert.equal(vuelve.elementoId, p.ids['Parcial']);
});
