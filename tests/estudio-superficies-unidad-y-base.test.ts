/**
 * `PropuestaDeCapacidad`, `CierreDeBloque` y `BorradorDeConocimiento` como superficies A2UI (ticket 23): la operación
 * `superficie` de Estudio, llamada por nombre con el almacén real en una carpeta temporal. La superficie es la proyección del
 * registro: la sugerencia de la unidad (que se conserva con su estado), el hecho `cierre-bloque` de la unidad (con su Δ y sus
 * dudas) y el borrador de la base de conocimiento. Las operaciones de siempre (aceptar, descartar) cambian el registro y, con él,
 * la superficie; el resultado de la herramienta lleva solo el id.
 */
import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { crearEstudio } from '../src/estudio/estudio.ts';
import { openStudyStore } from '../src/estudio/study/store.ts';
import { parseUnit } from '../src/estudio/study/schema.ts';
import { parseHechos } from '../src/estudio/study/hechos.ts';
import { registroDeHerramienta, type ComponenteDeRegistro } from '../src/core/a2ui/propuestas-del-plan.ts';
import type { A2uiCreateSurface } from '../src/core/a2ui/protocolo.ts';
import { localDate } from '../src/estudio/calendar.ts';

type Tool = { name: string; execute: (id: string, input: unknown, signal?: AbortSignal) => Promise<{ details: unknown; isError?: boolean }> };
interface Unit { id: string; revision: number; title: string }

async function fixture(t: TestContext) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'estudio-superficies-unidad-'));
  const avisos: string[] = [];
  const dataDirectory = path.join(root, 'data');
  const estudio = crearEstudio({
    dataDirectory, signal: new AbortController().signal, avisar: (topic: string) => { avisos.push(topic); }, recomendacionesActivas: () => true,
    learning: { getSession: () => null, listSessions: () => [] },
    inference: { async catalog() { return { slots: {} }; }, async complete() { throw new Error('sin modelo en estas pruebas'); } },
  } as unknown as Parameters<typeof crearEstudio>[0]);
  const store = openStudyStore(path.join(dataDirectory, 'study'));
  t.after(() => { estudio.detener(); fs.rmSync(root, { recursive: true, force: true }); });
  const call = async <T>(name: string, input?: unknown) => await estudio.operaciones[name]!(input) as T;
  const tool = (name: string, chatId = 'chat-1') => (estudio.herramientas({ chatId, agent: 'teacher' }) as unknown as Tool[]).find(x => x.name === name)!;
  const superficie = async (componente: ComponenteDeRegistro, id: string) =>
    (await call<{ surface: A2uiCreateSurface } | null>('superficie', { componente, id }))?.surface ?? null;
  const unidad = async (title = 'Regla de la cadena') => await call<Unit>('crear-unidad', { title });
  return { call, tool, store, avisos, superficie, unidad };
}

const raiz = (s: A2uiCreateSurface | null) => s!.createSurface.components[0] as Record<string, unknown>;
const llamadaDe = (accion: unknown) => (accion as { functionCall: { '@call': string; args: Record<string, unknown> } }).functionCall;
// El código guarda el día en la zona del estudio (Europe/Madrid), no en UTC: se calcula igual.
const hoy = () => localDate(new Date().toISOString(), 'Europe/Madrid');

// ─── PropuestaDeCapacidad ────────────────────────────────────────────────────

test('la capacidad propuesta lleva solo el id de la unidad en el resultado; de ahí salen la superficie pendiente y sus acciones', async t => {
  const f = await fixture(t);
  const u = await f.unidad();
  const { details } = await f.tool('estudio_proponer_capacidad').execute('c1', { unitId: u.id, capability: 'Derivar con la regla de la cadena', criterion: 'Sin mirar, a la semana' });
  assert.deepEqual(details, { ok: true, unitId: u.id });
  assert.deepEqual(registroDeHerramienta('estudio_proponer_capacidad', details), { componente: 'PropuestaDeCapacidad', id: u.id });

  const s = await f.superficie('PropuestaDeCapacidad', u.id);
  assert.equal(s!.createSurface.surfaceId, `PropuestaDeCapacidad:${u.id}`);
  assert.equal(s!.createSurface.catalogId, 'aude.app:estudio/v1');
  assert.deepEqual(s!.createSurface.dataModel, { ocupado: false, error: '' });
  const r = raiz(s);
  const revision = f.store.getUnit(u.id)!.revision;
  assert.deepEqual([r.component, r.estado, r.unidad, r.capacidad, r.criterio], ['PropuestaDeCapacidad', 'pendiente', 'Regla de la cadena', 'Derivar con la regla de la cadena', 'Sin mirar, a la semana']);
  assert.deepEqual(llamadaDe(r.aceptar), { '@call': 'aceptarCapacidad', args: { id: u.id, revision } });
  assert.deepEqual(llamadaDe(r.descartar), { '@call': 'descartarCapacidad', args: { id: u.id, revision } });
  assert.deepEqual(llamadaDe(r.abrir), { '@call': 'abrirUnidad', args: { id: u.id } });
});

test('aceptar la sugerencia por su operación la deja aceptada en la superficie, sin acciones, y la unidad toma la capacidad y el criterio', async t => {
  const f = await fixture(t);
  const u = await f.unidad();
  await f.tool('estudio_proponer_capacidad').execute('c1', { unitId: u.id, capability: 'Derivar', criterion: 'Sin mirar' });
  const { args } = llamadaDe(raiz(await f.superficie('PropuestaDeCapacidad', u.id)).aceptar);
  const antes = f.avisos.length;
  await f.call('aceptar-sugerencia', { id: args.id, expectedRevision: args.revision });
  assert.ok(f.avisos.length > antes, 'la decisión avisa por el bus');
  const r = raiz(await f.superficie('PropuestaDeCapacidad', u.id));
  assert.deepEqual([r.estado, r.capacidad, r.criterio], ['aceptada', 'Derivar', 'Sin mirar']);
  assert.deepEqual([r.aceptar, r.descartar, r.abrir, r.ocupado], [undefined, undefined, undefined, undefined]);
  const unit = f.store.getUnit(u.id)!;
  assert.deepEqual([unit.capability, unit.criterion, unit.sugerencia?.estado], ['Derivar', 'Sin mirar', 'aceptada']);
  await assert.rejects(() => f.call('aceptar-sugerencia', { id: u.id, expectedRevision: unit.revision }), /ninguna sugerencia pendiente/);
});

test('descartar la sugerencia la conserva, descartada, sin tocar la capacidad de la unidad; otra sugerencia la sustituye y vuelve a ser pendiente', async t => {
  const f = await fixture(t);
  const u = await f.unidad();
  await f.tool('estudio_proponer_capacidad').execute('c1', { unitId: u.id, capability: 'Primera', criterion: 'Uno' });
  const { args } = llamadaDe(raiz(await f.superficie('PropuestaDeCapacidad', u.id)).descartar);
  await f.call('descartar-sugerencia', { id: args.id, expectedRevision: args.revision });
  const r = raiz(await f.superficie('PropuestaDeCapacidad', u.id));
  assert.deepEqual([r.estado, r.capacidad, r.descartar], ['descartada', 'Primera', undefined]);
  assert.equal(f.store.getUnit(u.id)!.capability, '');

  await f.tool('estudio_proponer_capacidad').execute('c2', { unitId: u.id, capability: 'Segunda', criterion: 'Dos' });
  const otra = raiz(await f.superficie('PropuestaDeCapacidad', u.id));
  assert.deepEqual([otra.estado, otra.capacidad], ['pendiente', 'Segunda']);
});

test('lo pendiente de decidir y la lectura de la unidad solo cuentan las sugerencias pendientes', async t => {
  const f = await fixture(t);
  const u = await f.unidad();
  await f.tool('estudio_proponer_capacidad').execute('c1', { unitId: u.id, capability: 'Derivar', criterion: 'Sin mirar' });
  type Decidir = { sugerencias: { unitId: string }[] };
  assert.deepEqual((await f.call<Decidir>('por-decidir')).sugerencias.map(x => x.unitId), [u.id]);
  assert.ok((await f.call<{ sugerencia: unknown }>('unidad', { id: u.id })).sugerencia);
  await f.call('aceptar-sugerencia', { id: u.id, expectedRevision: f.store.getUnit(u.id)!.revision });
  assert.deepEqual((await f.call<Decidir>('por-decidir')).sugerencias, []);
  assert.equal((await f.call<{ sugerencia: unknown }>('unidad', { id: u.id })).sugerencia, null);
});

test('adaptador: una sugerencia guardada sin estado se lee como pendiente', async t => {
  const f = await fixture(t);
  const u = await f.unidad();
  const guardada = { ...f.store.getUnit(u.id)!, sugerencia: { capability: 'Vieja', criterion: 'Sin mirar', chatId: 'c', createdAt: '2026-11-01T10:00:00.000Z' } };
  assert.equal(parseUnit(guardada).sugerencia?.estado, 'pendiente');
  assert.throws(() => parseUnit({ ...guardada, sugerencia: { ...guardada.sugerencia, estado: 'rara' } }), /estado/);
});

test('una sugerencia pendiente de una unidad archivada no se ofrece: la superficie sale descartada y la operación la rechaza', async t => {
  const f = await fixture(t);
  const u = await f.unidad();
  await f.tool('estudio_proponer_capacidad').execute('c1', { unitId: u.id, capability: 'Derivar', criterion: 'Sin mirar' });
  await f.call('archivar-unidad', { id: u.id, expectedRevision: f.store.getUnit(u.id)!.revision });
  const r = raiz(await f.superficie('PropuestaDeCapacidad', u.id));
  assert.deepEqual([r.estado, r.aceptar, r.descartar], ['descartada', undefined, undefined]);
  await assert.rejects(() => f.call('aceptar-sugerencia', { id: u.id, expectedRevision: f.store.getUnit(u.id)!.revision }), /archived/);
});

test('una unidad sin sugerencia, o que no existe, no tiene superficie', async t => {
  const f = await fixture(t);
  const u = await f.unidad();
  assert.equal(await f.superficie('PropuestaDeCapacidad', u.id), null);
  assert.equal(await f.superficie('PropuestaDeCapacidad', 'ghost'), null);
});

// ─── CierreDeBloque ──────────────────────────────────────────────────────────

test('el cierre de bloque guarda la Δ y las dudas, el resultado lleva el id del cierre y la superficie es solo resuelta con el enlace a la unidad', async t => {
  const f = await fixture(t);
  const u = await f.unidad();
  const { details } = await f.tool('estudio_cerrar_bloque').execute('c1', { unitId: u.id, delta: 'Ya distingo la regla de la cadena de la del producto', dudas: '¿Y con tres funciones anidadas?' });
  assert.deepEqual(details, { ok: true, unitId: u.id, cierreId: `${u.id}:0` });
  assert.deepEqual(registroDeHerramienta('estudio_cerrar_bloque', details), { componente: 'CierreDeBloque', id: `${u.id}:0` });

  const s = await f.superficie('CierreDeBloque', `${u.id}:0`);
  assert.equal(s!.createSurface.surfaceId, `CierreDeBloque:${u.id}:0`);
  assert.equal(s!.createSurface.dataModel, undefined);
  const r = raiz(s);
  assert.deepEqual([r.component, r.unidad, r.fecha, r.delta, r.dudas], ['CierreDeBloque', 'Regla de la cadena', hoy(), 'Ya distingo la regla de la cadena de la del producto', '¿Y con tres funciones anidadas?']);
  assert.deepEqual(llamadaDe(r.abrir), { '@call': 'abrirUnidad', args: { id: u.id } });
  assert.deepEqual([r.estado, r.aceptar, r.descartar, r.ocupado], [undefined, undefined, undefined, undefined]);
});

test('el cierre ofrece practicar la unidad solo mientras está activa: archivada, la tarjeta no lleva la acción', async t => {
  const f = await fixture(t);
  const u = await f.unidad();
  await f.tool('estudio_cerrar_bloque').execute('c1', { unitId: u.id });
  const activa = raiz(await f.superficie('CierreDeBloque', `${u.id}:0`));
  assert.deepEqual(llamadaDe(activa.practicar), { '@call': 'abrirDestino', args: { ruta: `/practicar/${u.id}` } });
  await f.call('archivar-unidad', { id: u.id, expectedRevision: f.store.getUnit(u.id)!.revision });
  const archivada = raiz(await f.superficie('CierreDeBloque', `${u.id}:0`));
  assert.equal(archivada.practicar, undefined);
  assert.ok(archivada.abrir, 'el enlace a la unidad sigue');
});

test('sin Δ ni dudas el cierre sigue siendo válido; cada cierre tiene su posición y la Δ vacía cuenta como ausente', async t => {
  const f = await fixture(t);
  const u = await f.unidad();
  await f.tool('estudio_cerrar_bloque').execute('c1', { unitId: u.id });
  const { details } = await f.tool('estudio_cerrar_bloque').execute('c2', { unitId: u.id, delta: '   ', dudas: 'Una duda' });
  assert.deepEqual(details, { ok: true, unitId: u.id, cierreId: `${u.id}:1` });
  const primero = raiz(await f.superficie('CierreDeBloque', `${u.id}:0`));
  assert.deepEqual([primero.delta, primero.dudas, primero.fecha], [undefined, undefined, hoy()]);
  const segundo = raiz(await f.superficie('CierreDeBloque', `${u.id}:1`));
  assert.deepEqual([segundo.delta, segundo.dudas], [undefined, 'Una duda']);
});

test('un cierre no existente, de otro tipo de hecho o con un texto demasiado largo no se acepta', async t => {
  const f = await fixture(t);
  const u = await f.unidad();
  await f.call('guardar-volcado', { unitId: u.id, texto: 'Lo que sé' });
  await f.tool('estudio_cerrar_bloque').execute('c1', { unitId: u.id });
  assert.equal(await f.superficie('CierreDeBloque', `${u.id}:0`), null, 'el hecho 0 es el volcado, no un cierre');
  assert.ok(await f.superficie('CierreDeBloque', `${u.id}:1`));
  for (const id of [`${u.id}:9`, u.id, 'ghost:0', 'no válido']) assert.equal(await f.superficie('CierreDeBloque', id), null, id);
  // Un Δ demasiado largo se corta en el servidor: el cierre se registra igual.
  const largo = await f.tool('estudio_cerrar_bloque').execute('c2', { unitId: u.id, delta: 'x'.repeat(900) });
  assert.equal(largo.isError, undefined);
  assert.equal((raiz(await f.superficie('CierreDeBloque', (largo.details as { cierreId: string }).cierreId)).delta as string).length, 500);
  await assert.rejects(() => f.call('registrar-cierre-bloque', { unitId: u.id, delta: 'x'.repeat(501) }), /delta exceeds 500/);
});

test('adaptador: un cierre guardado sin Δ ni dudas se sigue leyendo; el resultado antiguo de la herramienta (sin cierreId) no remite a ningún registro', () => {
  const antiguo = { id: 'u1', revision: 1, hechos: [{ tipo: 'cierre-bloque', fecha: '2026-11-01T10:00:00.000Z', chatId: 'c' }] };
  assert.deepEqual(parseHechos(antiguo).hechos, antiguo.hechos);
  assert.equal(registroDeHerramienta('estudio_cerrar_bloque', { ok: true, unitId: 'u1' }), undefined);
});

// ─── BorradorDeConocimiento ──────────────────────────────────────────────────

function guardarBorrador(f: Awaited<ReturnType<typeof fixture>>, id: string, kind: 'hecho' | 'pregunta' | 'sintesis', records: unknown[], summary: string) {
  f.store.saveDraft({ id, revision: 1, kind, summary, origin: 'tutor', status: 'pendiente', createdAt: '2026-11-20T10:00:00.000Z', commit: null, records: records.map(record => ({ record: record as never, body: '' })) }, null);
}

test('un hecho propuesto lleva su formulación y su cita con la página, y sus dos acciones; descartarlo lo deja descartado, sin acciones', async t => {
  const f = await fixture(t);
  guardarBorrador(f, 'draft-1', 'hecho', [{
    id: 'FACT-1', type: 'fact', title: 'ModeloA en AlphaSet', description: 'ModeloA obtiene F1 0,81 en AlphaSet.', claim: 'ModeloA obtiene F1 0,81 en AlphaSet.',
    sources: [{ id: 's1', resource: 'SRC-1', anchor: 'pdf-v1:p=7', context: 'achieves an F1 of 0.81 on AlphaSet' }],
  }, { id: 'SRC-1', type: 'source', title: 'ModeloA', description: 'x', sources: [] }], 'ModeloA obtiene F1 0,81 en AlphaSet.');
  assert.deepEqual(registroDeHerramienta('estudio_proponer_hecho', { ok: true, draftId: 'draft-1' }), { componente: 'BorradorDeConocimiento', id: 'draft-1' });

  const s = await f.superficie('BorradorDeConocimiento', 'draft-1');
  assert.equal(s!.createSurface.surfaceId, 'BorradorDeConocimiento:draft-1');
  assert.deepEqual(s!.createSurface.dataModel, { ocupado: false, error: '' });
  const r = raiz(s);
  assert.equal(r.origen, 'tutor');
  assert.deepEqual([r.component, r.estado, r.tipo, r.resumen, r.formulacion], ['BorradorDeConocimiento', 'pendiente', 'hecho', 'ModeloA obtiene F1 0,81 en AlphaSet.', undefined]);
  assert.deepEqual(r.cita, { texto: 'achieves an F1 of 0.81 on AlphaSet', pagina: 7 });
  assert.deepEqual(llamadaDe(r.confirmar), { '@call': 'confirmarBorrador', args: { id: 'draft-1' } });
  assert.deepEqual(llamadaDe(r.descartar), { '@call': 'descartarBorrador', args: { id: 'draft-1' } });

  const antes = f.avisos.length;
  await f.call('kb-descartar', { draftId: 'draft-1' });
  assert.ok(f.avisos.length > antes);
  const despues = raiz(await f.superficie('BorradorDeConocimiento', 'draft-1'));
  assert.deepEqual([despues.estado, despues.resumen, despues.confirmar, despues.descartar], ['descartado', 'ModeloA obtiene F1 0,81 en AlphaSet.', undefined, undefined]);
  await assert.rejects(() => f.call('kb-descartar', { draftId: 'draft-1' }), /no está pendiente/);
});

test('un hecho citado por líneas lleva «l. 12–18» en su cita, y la marca de conversión solo si la cita lleva representación', async t => {
  const f = await fixture(t);
  const hecho = (id: string, source: Record<string, unknown>) => [{
    id: `FACT-${id}`, type: 'fact', title: 'La espera se duplica', description: 'Cada reintento duplica la espera.', claim: 'Cada reintento duplica la espera.',
    sources: [{ id: 's1', resource: 'SRC-1', context: 'doubling the wait each time', ...source }],
  }, { id: 'SRC-1', type: 'source', title: 'retry', description: 'x', sources: [] }];
  guardarBorrador(f, 'draft-l1', 'hecho', hecho('1', { anchor: 'lines-v1:12-18' }), 'Cada reintento duplica la espera.');
  guardarBorrador(f, 'draft-l2', 'hecho', hecho('2', { anchor: 'lines-v1:12-12', representation_id: 'REPR-1' }), 'Cada reintento duplica la espera.');
  assert.deepEqual(raiz(await f.superficie('BorradorDeConocimiento', 'draft-l1')).cita, { texto: 'doubling the wait each time', lineas: 'l. 12–18' });
  assert.deepEqual(raiz(await f.superficie('BorradorDeConocimiento', 'draft-l2')).cita, { texto: 'doubling the wait each time', lineas: 'l. 12', convertida: true });
});

test('una pregunta o una síntesis llevan su texto como formulación y ninguna cita; un borrador confirmado sale resuelto; uno que no existe, nada', async t => {
  const f = await fixture(t);
  guardarBorrador(f, 'draft-2', 'pregunta', [{ id: 'Q-1', type: 'question', title: '¿Por qué ModeloA falla en BetaSet?', description: 'Falla en BetaSet y no en AlphaSet; hay que ver por qué.', sources: [] }], '¿Por qué ModeloA falla en BetaSet?');
  const r = raiz(await f.superficie('BorradorDeConocimiento', 'draft-2'));
  assert.deepEqual([r.tipo, r.resumen, r.formulacion, r.cita], ['pregunta', '¿Por qué ModeloA falla en BetaSet?', 'Falla en BetaSet y no en AlphaSet; hay que ver por qué.', undefined]);

  const guardado = f.store.getDraft('draft-2')!;
  f.store.saveDraft({ ...guardado, revision: 2, status: 'confirmado', commit: 'abc123' }, 1);
  const confirmado = raiz(await f.superficie('BorradorDeConocimiento', 'draft-2'));
  assert.deepEqual([confirmado.estado, confirmado.confirmar, confirmado.descartar], ['confirmado', undefined, undefined]);
  assert.equal(await f.superficie('BorradorDeConocimiento', 'ghost'), null);
});

test('un componente que no es una superficie de Estudio se rechaza', async t => {
  const f = await fixture(t);
  await assert.rejects(() => f.call('superficie', { componente: 'Pregunta', id: 'x' }), /no es una superficie de Estudio/);
});
