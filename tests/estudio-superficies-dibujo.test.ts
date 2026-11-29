/**
 * `DibujoDelTutor` como superficie A2UI (ticket 25): la operación `superficie` de Estudio, llamada por nombre con el almacén
 * real en una carpeta temporal. La superficie es la proyección del dibujo que el comentario del margen guarda (el registro):
 * `surfaceId` = `DibujoDelTutor:<cuaderno>:<comentario>:<dibujo>`, ancla en el comentario, código Mermaid como propiedad y la
 * función local de quitarlo. Quitarlo (misma operación de siempre) deja sin registro.
 */
import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { crearEstudio } from '../src/estudio/estudio.ts';
import { openStudyStore } from '../src/estudio/study/store.ts';
import type { Comment, Notebook } from '../src/estudio/notebooks/types.ts';
import type { A2uiCreateSurface } from '../src/core/a2ui/protocolo.ts';

const T = '2026-11-17T10:00:00.000Z';
const GRAFO = 'flowchart TD\n  A["Elegir"] --> B["Relajar"]';
const COMENTARIO = (cambios: Partial<Comment> = {}): Comment => ({
  id: 'c1', anchor: { blockId: 'b1', text: 'uno', start: 0, end: 3, prefix: '', suffix: '' }, persona: 'tutor', firma: 'Profesor', kind: 'dibujo', state: 'abierto',
  createdAt: T, thread: [{ id: 'm1', role: 'tutor', text: 'Así.', at: T }], dibujos: [{ id: 'd1', mermaid: GRAFO, mensajeId: 'm1' }], ...cambios,
});

async function fixture(t: TestContext) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'estudio-superficies-dibujo-'));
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
  const superficie = async (id: string) => (await call<{ surface: A2uiCreateSurface } | null>('superficie', { componente: 'DibujoDelTutor', id }))?.surface ?? null;
  const cuaderno = async (comentario: Comment = COMENTARIO()) => {
    const nb = await call<Notebook>('crear-cuaderno', { title: 'Cuaderno', kind: 'libre' });
    return store.saveNotebook({ ...nb, blocks: [{ id: 'b1', kind: 'nota' as const, symbol: null, text: 'uno', locator: '', quote: '' }], comments: [comentario], revision: nb.revision + 1 }, nb.revision);
  };
  return { call, avisos, superficie, cuaderno };
}

const raiz = (s: A2uiCreateSurface | null) => s!.createSurface.components[0] as Record<string, unknown>;
const llamadaDe = (accion: unknown) => (accion as { functionCall: { '@call': string; args: Record<string, unknown> } }).functionCall;

test('el dibujo: surfaceId con el id del registro, el código y la firma, ocupado/error y la función local de quitarlo (sin turno)', async t => {
  const f = await fixture(t);
  const nb = await f.cuaderno();
  const s = await f.superficie(`${nb.id}:c1:d1`);
  assert.equal(s!.createSurface.surfaceId, `DibujoDelTutor:${nb.id}:c1:d1`);
  assert.equal(s!.createSurface.catalogId, 'harnessacademico.app:estudio/v1');
  assert.deepEqual(s!.createSurface.dataModel, { ocupado: false, error: '' });
  const r = raiz(s);
  assert.deepEqual([r.component, r.codigo, r.firma], ['DibujoDelTutor', GRAFO, 'Profesor']);
  assert.deepEqual(llamadaDe(r.quitar), { '@call': 'quitarDibujo', args: { cuadernoId: nb.id, comentarioId: 'c1', dibujoId: 'd1' } });
});

test('la firma es la que el comentario copió; sin ella, «Tutor» o «Personaje borrado»', async t => {
  const f = await fixture(t);
  assert.equal(raiz(await f.superficie(`${(await f.cuaderno(COMENTARIO({ firma: undefined }))).id}:c1:d1`)).firma, 'Tutor');
  assert.equal(raiz(await f.superficie(`${(await f.cuaderno(COMENTARIO({ firma: undefined, persona: 'borrado' }))).id}:c1:d1`)).firma, 'Personaje borrado');
});

test('quitar el dibujo (la operación de siempre) avisa y deja sin registro, sin tocar el comentario ni la página', async t => {
  const f = await fixture(t);
  const nb = await f.cuaderno();
  f.avisos.length = 0;
  const out = await f.call<Notebook>('quitar-dibujo', { id: nb.id, commentId: 'c1', dibujoId: 'd1' });
  assert.ok(f.avisos.length > 0, 'avisa por el bus para que quien lo muestra relea');
  assert.equal(await f.superficie(`${nb.id}:c1:d1`), null);
  assert.equal(out.comments?.[0]?.id, 'c1');
  assert.equal(out.blocks.length, 1);
});

test('ids que no existen o un comentario descartado no tienen superficie; un comentario atendido conserva la suya', async t => {
  const f = await fixture(t);
  const nb = await f.cuaderno();
  assert.equal(await f.superficie(`${nb.id}:c1:d9`), null);
  assert.equal(await f.superficie(`${nb.id}:c9:d1`), null);
  assert.equal(await f.superficie(`inexistente:c1:d1`), null);
  assert.equal(await f.superficie('sin-forma'), null);
  const atendido = await f.cuaderno(COMENTARIO({ state: 'atendido' }));
  assert.ok(await f.superficie(`${atendido.id}:c1:d1`));
  const descartado = await f.cuaderno(COMENTARIO({ state: 'descartado' }));
  assert.equal(await f.superficie(`${descartado.id}:c1:d1`), null);
});
