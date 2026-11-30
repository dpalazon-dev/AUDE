/**
 * `OfertaDelMargen` como superficie A2UI (ticket 24): la operación `superficie` de Estudio, llamada por nombre con el almacén
 * real en una carpeta temporal. La superficie es la proyección de la propuesta que el comentario del margen guarda (el
 * registro): `surfaceId` = `OfertaDelMargen:<cuaderno>:<comentario>:<propuesta>`, ancla en el comentario, estado y caducidad
 * leídos del registro. Cada decisión y cada escritura de Estudio avisan por el bus (`estudio-changed` en el cliente).
 */
import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { crearEstudio } from '../src/estudio/estudio.ts';
import { openStudyStore } from '../src/estudio/study/store.ts';
import type { Comment, Notebook, Propuesta } from '../src/estudio/notebooks/types.ts';
import type { A2uiCreateSurface } from '../src/core/a2ui/protocolo.ts';

const T = '2026-11-17T10:00:00.000Z';
const PROPUESTAS: Propuesta[] = [
  { id: 'p1', tipo: 'recuperacion', estado: 'pendiente', pregunta: '¿Por qué uno?', respuesta: 'Porque es el primero.' },
  { id: 'p2', tipo: 'hecho', estado: 'pendiente', afirmacion: 'Uno es el primero.', documentId: 'd1', pagina: 2, cita: 'uno es el primero' },
  { id: 'p3', tipo: 'conexion', estado: 'pendiente', destino: { tipo: 'unidad', id: 'u9' }, titulo: 'Conteo', motivo: 'Habla de lo mismo.' },
  { id: 'p4', tipo: 'conexion', estado: 'pendiente', destino: { tipo: 'cuaderno', id: 'n7' }, titulo: 'Otro cuaderno', motivo: '' },
];
const COMENTARIO = (propuestas: Propuesta[]): Comment => ({
  id: 'c1', anchor: { blockId: 'b1', text: 'uno', start: 0, end: 3, prefix: '', suffix: '' }, persona: 'tutor', kind: 'pregunta', state: 'abierto',
  createdAt: T, thread: [{ id: 'm1', role: 'tutor', text: '¿Uno respecto a qué?', at: T }], propuestas,
});
const NOTA = (id: string, text: string) => ({ id, kind: 'nota' as const, symbol: null, text, locator: '', quote: '' });

async function fixture(t: TestContext) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'estudio-superficies-oferta-'));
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
  const superficie = async (id: string) => (await call<{ surface: A2uiCreateSurface } | null>('superficie', { componente: 'OfertaDelMargen', id }))?.surface ?? null;
  /** Un cuaderno con un párrafo y un comentario anclado a él: lo que deja en el registro el tutor, con turno o sin él. */
  const cuaderno = async (propuestas = PROPUESTAS, cambios: Partial<Notebook> = {}) => {
    const nb = await call<Notebook>('crear-cuaderno', { title: 'Cuaderno', kind: 'libre' });
    return store.saveNotebook({ ...nb, blocks: [NOTA('b1', 'uno')], comments: [COMENTARIO(propuestas)], revision: nb.revision + 1, ...cambios }, nb.revision);
  };
  return { call, store, avisos, superficie, cuaderno };
}

const raiz = (s: A2uiCreateSurface | null) => s!.createSurface.components[0] as Record<string, unknown>;
const llamadaDe = (accion: unknown) => (accion as { functionCall: { '@call': string; args: Record<string, unknown> } }).functionCall;
const idDe = (nb: Notebook, propuesta: string) => `${nb.id}:c1:${propuesta}`;

test('la oferta pendiente: surfaceId con el id del registro, contenido, ocupado/error y las funciones de dominio (sin turno)', async t => {
  const f = await fixture(t);
  const nb = await f.cuaderno();

  const s = await f.superficie(idDe(nb, 'p1'));
  assert.equal(s!.createSurface.surfaceId, `OfertaDelMargen:${nb.id}:c1:p1`);
  assert.equal(s!.createSurface.catalogId, 'harnessacademico.app:estudio/v1');
  assert.deepEqual(s!.createSurface.dataModel, { ocupado: false, error: '' });
  const r = raiz(s);
  assert.deepEqual([r.component, r.estado, r.tipo, r.pregunta, r.respuesta], ['OfertaDelMargen', 'pendiente', 'recuperacion', '¿Por qué uno?', 'Porque es el primero.']);
  const ids = { cuadernoId: nb.id, comentarioId: 'c1', propuestaId: 'p1' };
  assert.deepEqual(llamadaDe(r.aceptar), { '@call': 'aceptarOferta', args: ids });
  assert.deepEqual(llamadaDe(r.descartar), { '@call': 'descartarOferta', args: ids });
  assert.equal(r.abrir, undefined);

  const hecho = raiz(await f.superficie(idDe(nb, 'p2')));
  assert.deepEqual([hecho.tipo, hecho.afirmacion, hecho.cita, hecho.pagina], ['hecho', 'Uno es el primero.', 'uno es el primero', 2]);
  assert.equal(llamadaDe(hecho.aceptar)['@call'], 'aceptarOferta');
});

test('una conexión no se acepta, se abre: lleva abrirDestino con la ruta de la unidad o del cuaderno y solo se puede descartar', async t => {
  const f = await fixture(t);
  const nb = await f.cuaderno();
  const unidad = raiz(await f.superficie(idDe(nb, 'p3')));
  assert.deepEqual([unidad.tipo, unidad.titulo, unidad.motivo, unidad.destino, unidad.ruta], ['conexion', 'Conteo', 'Habla de lo mismo.', 'unidad', '/unidad/u9']);
  assert.deepEqual(llamadaDe(unidad.abrir), { '@call': 'abrirDestino', args: { ruta: '/unidad/u9' } });
  assert.equal(unidad.aceptar, undefined);
  assert.equal(llamadaDe(unidad.descartar)['@call'], 'descartarOferta');
  assert.equal(raiz(await f.superficie(idDe(nb, 'p4'))).ruta, '/cuadernos/n7');
});

test('aceptar la pregunta cambia el registro: la superficie sale aceptada, sin acciones, y avisa; descartar, descartada', async t => {
  const f = await fixture(t);
  const nb = await f.cuaderno();
  f.avisos.length = 0;
  await f.call('aceptar-propuesta', { id: nb.id, commentId: 'c1', propuestaId: 'p1' });
  assert.ok(f.avisos.length > 0, 'la decisión avisa por el bus para que quien la muestra relea');
  const aceptada = await f.superficie(idDe(nb, 'p1'));
  const r = raiz(aceptada);
  assert.equal(r.estado, 'aceptada');
  assert.deepEqual([r.aceptar, r.descartar, r.ocupado], [undefined, undefined, undefined]);
  assert.equal(aceptada!.createSurface.dataModel, undefined);
  assert.equal(f.store.getNotebook(nb.id)!.blocks.some(b => b.kind === 'recuperacion'), true, 'mismo efecto que siempre: el bloque entra tras el párrafo');

  await f.call('descartar-propuesta', { id: nb.id, commentId: 'c1', propuestaId: 'p2' });
  assert.equal(raiz(await f.superficie(idDe(nb, 'p2'))).estado, 'descartada');
});

test('una oferta nueva (la escribe el tutor sin turno) aparece al leer su id, y las operaciones de Estudio avisan', async t => {
  const f = await fixture(t);
  const nb = await f.cuaderno([]);
  assert.equal(await f.superficie(idDe(nb, 'p9')), null, 'todavía no existe');
  // Lo que hace cualquier emisor sin turno: guarda la propuesta en el comentario y Estudio avisa; quien la muestra relee.
  const actual = f.store.getNotebook(nb.id)!;
  f.store.saveNotebook({ ...actual, revision: actual.revision + 1, comments: [COMENTARIO([{ id: 'p9', tipo: 'recuperacion', estado: 'pendiente', pregunta: 'Nueva', respuesta: 'Sí' }])] }, actual.revision);
  assert.equal(raiz(await f.superficie(idDe(nb, 'p9'))).pregunta, 'Nueva');
  f.avisos.length = 0;
  await f.call('descartar-propuesta', { id: nb.id, commentId: 'c1', propuestaId: 'p9' });
  assert.ok(f.avisos.length > 0, 'avisa por el bus');
});

test('caducidad: si el párrafo ya no está o el comentario se descartó, solo admite descartarse; una resuelta no caduca', async t => {
  const f = await fixture(t);
  const sinParrafo = await f.cuaderno(PROPUESTAS, { blocks: [NOTA('b2', 'otro')] });
  const r = raiz(await f.superficie(idDe(sinParrafo, 'p1')));
  assert.equal(r.estado, 'pendiente');
  assert.match(String(r.caducada), /ya no está en la página/);
  assert.equal(r.aceptar, undefined);
  assert.equal(llamadaDe(r.descartar)['@call'], 'descartarOferta');
  assert.equal(raiz(await f.superficie(idDe(sinParrafo, 'p2'))).caducada, undefined, 'un hecho no depende del párrafo');

  const descartado = await f.cuaderno(PROPUESTAS, { comments: [{ ...COMENTARIO(PROPUESTAS), state: 'descartado' }] });
  const d = raiz(await f.superficie(idDe(descartado, 'p2')));
  assert.match(String(d.caducada), /se descartó/);
  assert.equal(d.aceptar, undefined);

  const resuelta = await f.cuaderno([{ ...PROPUESTAS[0]!, estado: 'aceptada' } as Propuesta], { blocks: [NOTA('b2', 'otro')] });
  assert.equal(raiz(await f.superficie(idDe(resuelta, 'p1'))).caducada, undefined);
});

test('ids que no existen o mal formados: null', async t => {
  const f = await fixture(t);
  const nb = await f.cuaderno();
  assert.equal(await f.superficie(`${nb.id}:c1:nada`), null);
  assert.equal(await f.superficie(`${nb.id}:nada:p1`), null);
  assert.equal(await f.superficie('nada:c1:p1'), null);
  assert.equal(await f.superficie('sin-forma'), null);
});
