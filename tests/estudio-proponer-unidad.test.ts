/**
 * `estudio_proponer_unidad`: la lección propone su Unidad y, al aceptarla, queda atada a ella. El almacén real en una carpeta
 * temporal y las operaciones por su nombre, como las llama la app: aceptar desde la tarjeta y desde «Revisar propuesta» de la página
 * de la unidad es la misma operación (`confirmar-unidad`), y descartar es `archivar-unidad`.
 */
import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { crearEstudio } from '../src/estudio/estudio.ts';
import { openStudyStore } from '../src/estudio/study/store.ts';
import { parseUnit } from '../src/estudio/study/schema.ts';
import { registroDeHerramienta } from '../src/core/a2ui/propuestas-del-plan.ts';
import type { A2uiCreateSurface } from '../src/core/a2ui/protocolo.ts';

type Tool = { name: string; execute: (id: string, input: unknown, signal?: AbortSignal) => Promise<{ content: { text: string }[]; details: unknown; isError?: boolean }> };
interface Plan { id: string; goal: string; revision: number; elementos: { id: string; titulo: string; tipo: string; unitId?: string }[] }
interface Unit { id: string; revision: number; status: string; title: string }

async function fixture(t: TestContext) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'estudio-proponer-unidad-'));
  const dataDirectory = path.join(root, 'data');
  const estudio = crearEstudio({
    dataDirectory, signal: new AbortController().signal, avisar: () => {}, recomendacionesActivas: () => true,
    learning: { getSession: () => null, listSessions: () => [] },
    inference: { async catalog() { return { slots: {} }; }, async complete() { throw new Error('sin modelo en estas pruebas'); } },
  } as unknown as Parameters<typeof crearEstudio>[0]);
  const store = openStudyStore(path.join(dataDirectory, 'study'));
  t.after(() => { estudio.detener(); fs.rmSync(root, { recursive: true, force: true }); });
  const call = async <T>(name: string, input?: unknown) => await estudio.operaciones[name]!(input) as T;
  /** El turno empieza: las instrucciones registran la conversación (su espacio, sin unidad) y luego se construyen las herramientas. */
  const turno = (chatId = 'chat-1') => {
    estudio.instruccionesPara({ chatId, agent: 'teacher' });
    return estudio.herramientas({ chatId, agent: 'teacher' }) as unknown as Tool[];
  };
  const proponer = async (tools: Tool[], input: Record<string, unknown> = {}, toolCallId = 'tc-1') =>
    await tools.find(x => x.name === 'estudio_proponer_unidad')!.execute(toolCallId, { title: 'Regla de la cadena', capability: 'Derivar compuestas', criterion: 'Sin mirar, a la semana', ...input });
  const plan = async (goal: string) => await call<Plan>('crear-plan', { goal });
  const planes = async () => (await call<{ plans: Plan[] }>('estado')).plans;
  const superficie = async (id: string) => (await call<{ surface: A2uiCreateSurface } | null>('superficie', { componente: 'PropuestaDeUnidad', id }))?.surface ?? null;
  const unidad = (id: string) => store.getUnit(id)!;
  const conversacion = (chatId = 'chat-1') => store.getConversation(chatId);
  const aceptar = (id: string) => call<Unit>('confirmar-unidad', { id, expectedRevision: unidad(id).revision });
  return { call, turno, proponer, plan, planes, superficie, unidad, conversacion, aceptar, store, estudio };
}

const unitIdDe = (r: { details: unknown }) => (r.details as { unitId: string }).unitId;
const raiz = (s: A2uiCreateSurface | null) => s!.createSurface.components[0] as Record<string, unknown>;
const llamadaDe = (accion: unknown) => (accion as { functionCall: { '@call': string; args: Record<string, unknown> } }).functionCall;

test('la herramienta se ofrece en un chat sin unidad; con unidad no se ofrece y la ya construida rechaza al ejecutarse', async t => {
  const f = await fixture(t);
  const antes = f.turno();
  assert.ok(antes.some(x => x.name === 'estudio_proponer_unidad'));
  const r = await f.proponer(antes);
  await f.aceptar(unitIdDe(r));
  assert.equal(f.turno().some(x => x.name === 'estudio_proponer_unidad'), false, 'el turno siguiente ya no la tiene');
  const otra = await f.proponer(antes, { title: 'Otra' }, 'tc-2');
  assert.equal(otra.isError, true);
  assert.match(otra.content[0]!.text, /already has a unit/);
  assert.equal((await f.call<{ units: unknown[] }>('estado')).units.length, 1, 'no creó otra unidad');
});

test('solo el profesor recibe la herramienta: el sondeador y la práctica no', async t => {
  const f = await fixture(t);
  assert.ok(f.turno().some(x => x.name === 'estudio_proponer_unidad'), 'el profesor la tiene');
  for (const agent of ['prober', 'practice'] as const) {
    const tools = f.estudio.herramientas({ chatId: 'chat-1', agent }) as unknown as Tool[];
    assert.equal(tools.some(x => x.name === 'estudio_proponer_unidad'), false, agent);
  }
});

test('proponer crea la unidad propuesta con su origen en el chat, devuelve el id para la tarjeta y no toca el plan ni la conversación', async t => {
  const f = await fixture(t);
  const plan = await f.plan('Cálculo');
  const r = await f.proponer(f.turno());
  const unitId = unitIdDe(r);
  assert.deepEqual(r.details, { ok: true, unitId });
  assert.equal(r.content[0]!.text, `Proposed unit [${unitId}] "Regla de la cadena" for plan "Cálculo". It waits for the learner to accept or discard it.`);
  assert.deepEqual(registroDeHerramienta('estudio_proponer_unidad', r.details), { componente: 'PropuestaDeUnidad', id: unitId });
  assert.equal(registroDeHerramienta('estudio_proponer_unidad', { ok: false }), undefined);
  const u = f.unidad(unitId);
  assert.deepEqual([u.status, u.title, u.capability, u.criterion], ['propuesta', 'Regla de la cadena', 'Derivar compuestas', 'Sin mirar, a la semana']);
  assert.deepEqual(u.origin, { kind: 'tutor', chatId: 'chat-1', toolCallId: 'tc-1', planId: plan.id });
  assert.equal(f.conversacion()!.unitId ?? null, null);
  assert.deepEqual((await f.planes()).find(p => p.id === plan.id)!.elementos, []);
});

test('aceptar activa la unidad, la añade como tema con su unitId al plan elegido y ata la conversación conservando su espacio', async t => {
  const f = await fixture(t);
  const espacio = await f.call<{ id: string }>('crear-espacio', { name: 'Cálculo' });
  await f.call('activar-espacio', { areaId: espacio.id });
  const plan = await f.plan('Dominar derivadas');
  const unitId = unitIdDe(await f.proponer(f.turno()));
  assert.equal(f.unidad(unitId).areaId, espacio.id);
  const antes = f.conversacion()!;
  assert.deepEqual([antes.areaId, antes.origen], [espacio.id, 'libre']);

  const accepted = await f.aceptar(unitId);
  assert.equal(accepted.status, 'activa');
  const tema = (await f.planes()).find(p => p.id === plan.id)!.elementos;
  assert.deepEqual(tema.map(e => [e.tipo, e.titulo, e.unitId]), [['tema', 'Regla de la cadena', unitId]]);
  const c = f.conversacion()!;
  assert.deepEqual([c.unitId, c.areaId, c.origen], [unitId, espacio.id, 'unidad']);
});

test('con la conversación atada, estudio_cerrar_bloque sin unitId se registra en la unidad aceptada', async t => {
  const f = await fixture(t);
  const unitId = unitIdDe(await f.proponer(f.turno()));
  await f.aceptar(unitId);
  const cierre = await f.turno().find(x => x.name === 'estudio_cerrar_bloque')!.execute('tc-9', { delta: 'Distingo la cadena del producto' });
  assert.equal(cierre.isError, undefined);
  assert.equal((cierre.details as { unitId: string }).unitId, unitId);
});

test('descartar archiva la unidad, no toca el plan y deja el chat libre: puede volver a proponerse (solo el prompt lo desaconseja)', async t => {
  const f = await fixture(t);
  const plan = await f.plan('Cálculo');
  const unitId = unitIdDe(await f.proponer(f.turno()));
  await f.call('archivar-unidad', { id: unitId, expectedRevision: f.unidad(unitId).revision });
  assert.equal(f.unidad(unitId).status, 'archivada');
  assert.equal(f.conversacion()!.unitId ?? null, null);
  assert.deepEqual((await f.planes()).find(p => p.id === plan.id)!.elementos, []);
  const de = raiz(await f.superficie(unitId));
  assert.deepEqual([de.estado, de.aceptar, de.descartar], ['descartada', undefined, undefined]);
  const tools = f.turno();
  assert.ok(tools.some(x => x.name === 'estudio_proponer_unidad'));
  assert.equal((await f.proponer(tools, { title: 'Otra vez' }, 'tc-2')).isError, undefined, 'el código no bloquea una segunda propuesta');
});

test('un solo plan activo es el destino; un plan propuesto no cuenta', async t => {
  const f = await fixture(t);
  await f.plan('Activo');
  const tools = f.turno();
  await tools.find(x => x.name === 'estudio_proponer_plan')!.execute('tp', { goal: 'Propuesto', elementos: [{ tipo: 'tema', titulo: 'X' }] });
  const r = await f.proponer(tools);
  assert.match(r.content[0]!.text, /for plan "Activo"/);
});

test('varios planes activos sin planId: se rechaza pidiendo estudio_estado y planId, y no se crea nada; con planId va a ese', async t => {
  const f = await fixture(t);
  const a = await f.plan('Plan A');
  const b = await f.plan('Plan B');
  const tools = f.turno();
  const rechazada = await f.proponer(tools);
  assert.equal(rechazada.isError, true);
  assert.match(rechazada.content[0]!.text, /call estudio_estado and pass planId/);
  assert.deepEqual((await f.call<{ units: unknown[] }>('estado')).units, []);

  const r = await f.proponer(tools, { planId: b.id });
  assert.match(r.content[0]!.text, /for plan "Plan B"/);
  assert.equal(f.unidad(unitIdDe(r)).origin.planId, b.id);
  await f.aceptar(unitIdDe(r));
  const planes = await f.planes();
  assert.deepEqual([planes.find(p => p.id === a.id)!.elementos.length, planes.find(p => p.id === b.id)!.elementos.length], [0, 1]);
});

test('un planId que no es un plan activo del espacio se rechaza', async t => {
  const f = await fixture(t);
  await f.plan('Plan A');
  const archivado = await f.plan('Viejo');
  await f.call('editar-plan', { id: archivado.id, expectedRevision: archivado.revision, estado: 'archivado' });
  const tools = f.turno();
  for (const planId of [archivado.id, 'no-existe']) {
    const r = await f.proponer(tools, { planId });
    assert.equal(r.isError, true, planId);
    assert.match(r.content[0]!.text, /not an active plan of this space/);
  }
  assert.deepEqual((await f.call<{ units: unknown[] }>('estado')).units, []);
});

test('sin ningún plan la unidad queda sin plan: se propone, se acepta y no se añade ningún tema', async t => {
  const f = await fixture(t);
  const r = await f.proponer(f.turno());
  assert.equal(r.content[0]!.text, `Proposed unit [${unitIdDe(r)}] "Regla de la cadena". It waits for the learner to accept or discard it.`);
  assert.equal(f.unidad(unitIdDe(r)).origin.planId, undefined);
  await f.aceptar(unitIdDe(r));
  assert.deepEqual(await f.planes(), []);
  assert.equal(f.conversacion()!.unitId, unitIdDe(r));
});

test('si el plan elegido ya no está activo al aceptar, la unidad se acepta sin tema; y una segunda unidad aceptada no desata la conversación', async t => {
  const f = await fixture(t);
  const plan = await f.plan('Cálculo');
  const tools = f.turno();
  const primera = unitIdDe(await f.proponer(tools));
  const segunda = unitIdDe(await f.proponer(tools, { title: 'Segunda' }, 'tc-2'));
  await f.call('editar-plan', { id: plan.id, expectedRevision: plan.revision, estado: 'archivado' });
  await f.aceptar(primera);
  assert.deepEqual((await f.planes()).map(x => x.elementos), [[]], 'un plan archivado no recibe el tema');
  assert.equal(f.conversacion()!.unitId, primera);
  await f.aceptar(segunda);
  assert.equal(f.unidad(segunda).status, 'activa');
  assert.equal(f.conversacion()!.unitId, primera, 'la conversación sigue atada a la primera');
});

test('aceptar con una revisión vieja o una unidad ya decidida se rechaza sin tocar el plan ni la conversación', async t => {
  const f = await fixture(t);
  const plan = await f.plan('Cálculo');
  const unitId = unitIdDe(await f.proponer(f.turno()));
  await assert.rejects(() => f.call('confirmar-unidad', { id: unitId, expectedRevision: f.unidad(unitId).revision + 1 }));
  assert.deepEqual((await f.planes()).find(p => p.id === plan.id)!.elementos, []);
  assert.equal(f.conversacion()!.unitId ?? null, null);
  await f.aceptar(unitId);
  await assert.rejects(() => f.aceptar(unitId), /ya está activa/);
  assert.equal((await f.planes()).find(p => p.id === plan.id)!.elementos.length, 1, 'el tema no se añade dos veces');
});

test('una unidad sin origen de chat ni plan se confirma como siempre: se activa y nada más', async t => {
  const f = await fixture(t);
  const plan = await f.plan('Cálculo');
  const manual = await f.call<Unit>('crear-unidad', { title: 'A mano' });
  const propuesta = f.store.saveUnit({ ...f.unidad(manual.id), id: 'u-propuesta', status: 'propuesta', title: 'Propuesta vieja', origin: { kind: 'tutor' } }, null);
  await f.aceptar(propuesta.id);
  assert.equal(f.unidad(propuesta.id).status, 'activa');
  assert.deepEqual((await f.planes()).find(p => p.id === plan.id)!.elementos, []);
});

test('la tarjeta: pendiente con sus acciones y su plan, y aceptada o descartada solo con contenido', async t => {
  const f = await fixture(t);
  await f.plan('Dominar derivadas');
  const a = unitIdDe(await f.proponer(f.turno()));
  const s = await f.superficie(a);
  assert.equal(s!.createSurface.surfaceId, `PropuestaDeUnidad:${a}`);
  assert.deepEqual(s!.createSurface.dataModel, { ocupado: false, error: '' });
  const r = raiz(s);
  const revision = f.unidad(a).revision;
  assert.deepEqual([r.component, r.estado, r.unidad, r.capacidad, r.criterio, r.plan], ['PropuestaDeUnidad', 'pendiente', 'Regla de la cadena', 'Derivar compuestas', 'Sin mirar, a la semana', 'Dominar derivadas']);
  assert.deepEqual(llamadaDe(r.aceptar), { '@call': 'aceptarUnidad', args: { id: a, revision } });
  assert.deepEqual(llamadaDe(r.descartar), { '@call': 'descartarUnidad', args: { id: a, revision } });
  assert.deepEqual(llamadaDe(r.abrir), { '@call': 'abrirUnidad', args: { id: a } });

  await f.aceptar(a);
  const aceptada = raiz(await f.superficie(a));
  assert.deepEqual([aceptada.estado, aceptada.plan, aceptada.aceptar, aceptada.descartar, aceptada.abrir, aceptada.ocupado], ['aceptada', 'Dominar derivadas', undefined, undefined, undefined, undefined]);
  assert.equal((await f.superficie(a))!.createSurface.dataModel, undefined);
});

test('una unidad que no es una propuesta del tutor en un chat, o que no existe, no tiene tarjeta', async t => {
  const f = await fixture(t);
  const manual = await f.call<Unit>('crear-unidad', { title: 'A mano' });
  assert.equal(await f.superficie(manual.id), null);
  assert.equal(await f.superficie('ghost'), null);
});

test('planId solo se guarda en un origen de tutor', () => {
  const base = {
    id: 'u1', revision: 1, createdAt: '2026-12-01T10:00:00.000Z', updatedAt: '2026-12-01T10:00:00.000Z', status: 'propuesta', title: 'T', capability: '', criterion: '',
    kind: null, policy: null, sources: [], notes: '', areaId: null,
  };
  assert.equal(parseUnit({ ...base, origin: { kind: 'tutor', chatId: 'c', toolCallId: 't', planId: 'p1' } }).origin.planId, 'p1');
  assert.throws(() => parseUnit({ ...base, origin: { kind: 'manual', planId: 'p1' } }), /planId only applies/);
  assert.throws(() => parseUnit({ ...base, origin: { kind: 'tutor', planId: 'no valido!' } }), /planId/);
});

/** Cambios del propio aprendiz al plan (se aplican al momento), con la revisión vigente. */
async function cambiar(f: Awaited<ReturnType<typeof fixture>>, id: string, ops: unknown[]) {
  const plan = (await f.planes()).find(p => p.id === id)!;
  await f.call('cambiar-plan', { id, expectedRevision: plan.revision, ops });
}

test('con temaId el tema queda guardado en el origen, la tarjeta lo nombra y aceptar enlaza la unidad a ese tema sin añadir otro', async t => {
  const f = await fixture(t);
  const plan = await f.plan('Cálculo');
  await cambiar(f, plan.id, [{ op: 'add', tipo: 'tema', titulo: 'Cadena' }]);
  const [tema] = (await f.planes()).find(p => p.id === plan.id)!.elementos as { id: string; titulo: string }[];
  const r = await f.proponer(f.turno(), { temaId: tema!.id });
  const unitId = unitIdDe(r);
  assert.equal(r.isError, undefined);
  assert.deepEqual(f.unidad(unitId).origin, { kind: 'tutor', chatId: 'chat-1', toolCallId: 'tc-1', planId: plan.id, temaId: tema!.id });
  assert.equal(parseUnit(JSON.parse(JSON.stringify(f.unidad(unitId)))).origin.temaId, tema!.id, 'el origen se lee igual que se guardó');
  assert.equal(raiz(await f.superficie(unitId)).tema, 'Cadena');

  await f.aceptar(unitId);
  const elementos = (await f.planes()).find(p => p.id === plan.id)!.elementos;
  assert.deepEqual(elementos.map(e => [e.tipo, e.titulo, e.unitId]), [['tema', 'Cadena', unitId]]);
  assert.equal(raiz(await f.superficie(unitId)).tema, 'Cadena');
});

test('un temaId que no es un tema sin unidad del plan se rechaza con el mensaje de la herramienta y no crea nada', async t => {
  const f = await fixture(t);
  const plan = await f.plan('Cálculo');
  await cambiar(f, plan.id, [
    { op: 'add', tipo: 'tema', titulo: 'Con unidad' }, { op: 'add', tipo: 'tema', titulo: 'Libre' },
    { op: 'add', tipo: 'hito', titulo: 'Parcial', fecha: '2027-01-15' }, { op: 'add', tipo: 'tarea', titulo: 'Ficha' },
  ]);
  const [conUnidad, , hito, tarea] = (await f.planes()).find(p => p.id === plan.id)!.elementos as { id: string }[];
  await f.call('trabajar-tema', { planId: plan.id, elementoId: conUnidad!.id });
  const tools = f.turno();
  for (const temaId of [conUnidad!.id, hito!.id, tarea!.id, 'no-existe']) {
    const r = await f.proponer(tools, { temaId });
    assert.equal(r.isError, true, temaId);
    assert.equal(r.content[0]!.text, `Refused: Tema [${temaId}] is not a tema without a unit in plan [${plan.id}]. Pass the id of a tema without a unit, or omit temaId to add a new tema.`);
  }
  assert.equal((await f.call<{ units: unknown[] }>('estado')).units.length, 1, 'solo la unidad del tema previo');
});

test('un temaId sin ningún plan se rechaza', async t => {
  const f = await fixture(t);
  const r = await f.proponer(f.turno(), { temaId: 'x' });
  assert.equal(r.isError, true);
  assert.match(r.content[0]!.text, /Tema \[x\] is not a tema without a unit in plan \[none\]/);
});

test('si el tema se borró, o ya tiene otra unidad, al aceptar se añade un tema nuevo como hasta ahora', async t => {
  const f = await fixture(t);
  const plan = await f.plan('Cálculo');
  await cambiar(f, plan.id, [{ op: 'add', tipo: 'tema', titulo: 'Cadena' }]);
  const temaId = (await f.planes()).find(p => p.id === plan.id)!.elementos[0]!.id;
  const unitId = unitIdDe(await f.proponer(f.turno(), { temaId }));
  await cambiar(f, plan.id, [{ op: 'remove', elementoId: temaId }]);
  assert.equal(raiz(await f.superficie(unitId)).tema, undefined, 'la tarjeta ya no nombra un tema que no está');
  await f.aceptar(unitId);
  const elementos = (await f.planes()).find(p => p.id === plan.id)!.elementos;
  assert.deepEqual(elementos.map(e => [e.tipo, e.titulo, e.unitId]), [['tema', 'Regla de la cadena', unitId]]);
});
