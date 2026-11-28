import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openStudyStore } from '../src/estudio/study/store.ts';
import { createNotebookService } from '../src/estudio/notebooks/service.ts';
import { noteState, parseBlock, parseNotebook, type Notebook } from '../src/estudio/notebooks/types.ts';
import { tempStore, NOW } from './estudio-study-fixtures.ts';

function service(t: TestContext) {
  const store = tempStore(t);
  let n = 0;
  return { store, s: createNotebookService(store, { now: () => NOW, newId: () => `id${++n}` }) };
}

const nota = (id: string, symbol: string | null, text: string, quote = '', locator = '') => ({ id, kind: 'nota', symbol, text, locator, quote });

/** Dos cuadernos: «a» con una duda, una cautela, una nota X y un pasaje sin texto; «b» con un pasaje y una nota sin cita. */
function dosCuadernos(t: TestContext) {
  const { store, s } = service(t);
  const a = s.create({ title: 'Fuente A', kind: 'fuente' });
  const b = s.create({ title: 'Fuente B', kind: 'fuente' });
  const sa = s.save({ id: a.id, expectedRevision: 1, title: 'Fuente A', kind: 'fuente', unitId: null, documentId: null, blocks: [
    nota('duda', '?', '¿Seguro?', 'El umbral es fijo.', 'p. 1'), nota('aviso', '⚠', 'Revisar', '', ''), nota('error', 'X', 'Mal', 'Cita X', 'p. 2'), nota('pasaje', null, '', 'Cita sola', 'p. 3'),
  ] });
  const sb = s.save({ id: b.id, expectedRevision: 1, title: 'Fuente B', kind: 'fuente', unitId: null, documentId: null, blocks: [nota('otro', null, '', 'El umbral se adapta.', 'p. 9'), nota('sincita', 'I', 'Idea', '', '')] });
  return { store, s, a: sa, b: sb };
}

test('una nota con ? o ⚠ sin estado cuenta como abierta; las demás no tienen estado', t => {
  const { a } = dosCuadernos(t);
  const estados = a.blocks.map(b => b.kind === 'nota' && noteState(b));
  assert.deepEqual(estados, ['abierta', 'abierta', null, null]);
});

test('el esquema acepta los tres campos y no añade claves a una nota que no los tiene', () => {
  const antigua = nota('n', '?', 'x');
  assert.deepEqual(parseBlock(antigua, 'b'), antigua);
  const conMarca = { ...antigua, estado: 'resuelta', resolucion: 'Era adaptativo', contrasta: { notebookId: 'b', blockId: 'otro' } };
  assert.deepEqual(parseBlock(conMarca, 'b'), conMarca);
  assert.throws(() => parseBlock({ ...antigua, estado: 'cerrada' }, 'b'), /abierta or resuelta/);
  assert.throws(() => parseBlock({ ...antigua, resolucion: '' }, 'b'));
  assert.throws(() => parseBlock({ ...antigua, contrasta: { notebookId: 'b' } }, 'b'));
  assert.throws(() => parseBlock({ ...antigua, contrasta: { notebookId: 'b', blockId: 'o', extra: 1 } }, 'b'), /not allowed/);
});

test('estado y resolución de una nota cuyo símbolo ya no es ? ni ⚠ se leen sin error y reaparecen al volver', t => {
  const { s, a } = dosCuadernos(t);
  const resuelta = s.resolveNote({ notebookId: a.id, blockId: 'duda', expectedRevision: a.revision, resolucion: 'Es adaptativo' });
  const cambiada = s.save({ id: a.id, expectedRevision: resuelta.revision, title: 'Fuente A', kind: 'fuente', unitId: null, documentId: null,
    blocks: resuelta.blocks.map(b => b.id === 'duda' && b.kind === 'nota' ? { ...b, symbol: 'I' } : b) });
  const b = cambiada.blocks.find(x => x.id === 'duda')!;
  assert.ok(b.kind === 'nota');
  assert.equal(noteState(b), null);
  assert.equal(b.estado, 'resuelta');
  assert.equal(b.resolucion, 'Es adaptativo');
  assert.doesNotMatch(s.markdown({ id: a.id }).text, /Resolución/);
  assert.doesNotThrow(() => parseNotebook(JSON.parse(JSON.stringify(cambiada))));
  const vuelta = s.save({ id: a.id, expectedRevision: cambiada.revision, title: 'Fuente A', kind: 'fuente', unitId: null, documentId: null,
    blocks: cambiada.blocks.map(x => x.id === 'duda' && x.kind === 'nota' ? { ...x, symbol: '⚠' } : x) });
  assert.match(s.markdown({ id: a.id }).text, /Resolución: Es adaptativo/);
  assert.equal(vuelta.revision, cambiada.revision + 1);
});

test('resolver pone estado y resolución sin tocar el texto, y sube la revisión', t => {
  const { s, a } = dosCuadernos(t);
  const r = s.resolveNote({ notebookId: a.id, blockId: 'duda', expectedRevision: a.revision, resolucion: '  Es adaptativo, p. 9  ' });
  assert.equal(r.revision, a.revision + 1);
  const b = r.blocks.find(x => x.id === 'duda')!;
  assert.deepEqual(b, { ...a.blocks[0], estado: 'resuelta', resolucion: 'Es adaptativo, p. 9' });
  assert.deepEqual(r.blocks.filter(x => x.id !== 'duda'), a.blocks.filter(x => x.id !== 'duda'));
  assert.deepEqual(s.list().find(x => x.id === a.id), r);
});

test('resolver con revisión vieja falla; una resolución vacía, una nota que no existe o sin ? ni ⚠ también, en castellano', t => {
  const { s, a } = dosCuadernos(t);
  const base = { notebookId: a.id, expectedRevision: a.revision, resolucion: 'ok' };
  assert.throws(() => s.resolveNote({ ...base, blockId: 'duda', expectedRevision: a.revision - 1 }), /cambió mientras tanto/);
  assert.throws(() => s.resolveNote({ ...base, blockId: 'duda', resolucion: '   ' }), /una línea con la resolución/);
  assert.throws(() => s.resolveNote({ ...base, blockId: 'nada' }), /La nota no existe/);
  assert.throws(() => s.resolveNote({ ...base, blockId: 'error' }), /Solo las notas con \? o ⚠/);
  assert.throws(() => s.resolveNote({ ...base, blockId: 'pasaje' }), /Solo las notas con \? o ⚠/);
  assert.throws(() => s.resolveNote({ ...base, notebookId: 'nada', blockId: 'duda' }), /El cuaderno no existe/);
  assert.deepEqual(s.list().find(x => x.id === a.id), a);
});

test('reabrir conserva la última resolución en el registro y no la muestra; resolver otra vez la sustituye', t => {
  const { s, a } = dosCuadernos(t);
  const r = s.resolveNote({ notebookId: a.id, blockId: 'aviso', expectedRevision: a.revision, resolucion: 'Verificado' });
  const o = s.reopenNote({ notebookId: a.id, blockId: 'aviso', expectedRevision: r.revision });
  const b = o.blocks.find(x => x.id === 'aviso')!;
  assert.ok(b.kind === 'nota');
  assert.equal(noteState(b), 'abierta');
  assert.equal(b.resolucion, 'Verificado');
  assert.doesNotMatch(s.markdown({ id: a.id }).text, /Verificado/);
  assert.equal(b.text, 'Revisar');
  const otra = s.resolveNote({ notebookId: a.id, blockId: 'aviso', expectedRevision: o.revision, resolucion: 'Otra' });
  assert.equal((otra.blocks.find(x => x.id === 'aviso') as { resolucion: string }).resolucion, 'Otra');
  assert.throws(() => s.reopenNote({ notebookId: a.id, blockId: 'error', expectedRevision: otra.revision }), /Solo las notas con \? o ⚠/);
  assert.throws(() => s.reopenNote({ notebookId: a.id, blockId: 'aviso', expectedRevision: a.revision }), /cambió mientras tanto/);
});

test('enlazar apunta a un pasaje de otro cuaderno o del mismo, y con null quita el enlace', t => {
  const { s, a, b } = dosCuadernos(t);
  const e = s.linkNote({ notebookId: a.id, blockId: 'duda', expectedRevision: a.revision, contrasta: { notebookId: b.id, blockId: 'otro' } });
  assert.deepEqual((e.blocks[0] as { contrasta: unknown }).contrasta, { notebookId: b.id, blockId: 'otro' });
  assert.equal((e.blocks[0] as { text: string }).text, '¿Seguro?');
  assert.equal(e.revision, a.revision + 1);
  assert.equal(s.list().find(x => x.id === b.id)!.revision, b.revision);
  const mismo = s.linkNote({ notebookId: a.id, blockId: 'aviso', expectedRevision: e.revision, contrasta: { notebookId: a.id, blockId: 'pasaje' } });
  assert.deepEqual((mismo.blocks[1] as { contrasta: unknown }).contrasta, { notebookId: a.id, blockId: 'pasaje' });
  const quitado = s.linkNote({ notebookId: a.id, blockId: 'duda', expectedRevision: mismo.revision, contrasta: null });
  assert.ok(!('contrasta' in quitado.blocks[0]!));
  assert.deepEqual(quitado.blocks[0], a.blocks[0]);
});

test('enlazar rechaza lo que no es un pasaje, a sí misma, un destino que no existe, una nota sin ? ni ⚠ y una revisión vieja', t => {
  const { s, a, b } = dosCuadernos(t);
  const base = { notebookId: a.id, blockId: 'duda', expectedRevision: a.revision };
  assert.throws(() => s.linkNote({ ...base, contrasta: { notebookId: a.id, blockId: 'duda' } }), /consigo misma/);
  assert.throws(() => s.linkNote({ ...base, contrasta: { notebookId: b.id, blockId: 'sincita' } }), /nota de pasaje/);
  assert.throws(() => s.linkNote({ ...base, contrasta: { notebookId: b.id, blockId: 'nada' } }), /nota de pasaje/);
  assert.throws(() => s.linkNote({ ...base, contrasta: { notebookId: 'nada', blockId: 'x' } }), /nota de pasaje/);
  assert.throws(() => s.linkNote({ ...base, blockId: 'error', contrasta: { notebookId: b.id, blockId: 'otro' } }), /Solo las notas con \? o ⚠/);
  assert.throws(() => s.linkNote({ ...base, blockId: 'nada', contrasta: { notebookId: b.id, blockId: 'otro' } }), /La nota no existe/);
  assert.throws(() => s.linkNote({ ...base, expectedRevision: 0, contrasta: { notebookId: b.id, blockId: 'otro' } }), /cambió mientras tanto/);
  assert.deepEqual(s.list().find(x => x.id === a.id), a);
});

test('la exportación Markdown muestra estado, resolución y pasaje enlazado, y avisa si el destino ya no existe', t => {
  const { store, s, a, b } = dosCuadernos(t);
  const e = s.linkNote({ notebookId: a.id, blockId: 'duda', expectedRevision: a.revision, contrasta: { notebookId: b.id, blockId: 'otro' } });
  const r = s.resolveNote({ notebookId: a.id, blockId: 'duda', expectedRevision: e.revision, resolucion: 'Es adaptativo' });
  const md = s.markdown({ id: a.id }).text;
  assert.match(md, /- \? ¿Seguro\? \(p\. 1\)\n {2}> El umbral es fijo\.\n {2}- Estado: resuelta\n {2}- Resolución: Es adaptativo\n {2}- Contrasta con: Fuente B \(p\. 9\): «El umbral se adapta\.»/);
  assert.match(md, /- ⚠ Revisar\n {2}- Estado: abierta\n/);
  assert.doesNotMatch(md, /Cita X[^]*Estado/);
  // El destino se borra: se lee igual y se exporta sin error.
  store.trashNotebook(b.id, b.revision);
  assert.equal(s.list().find(x => x.id === a.id)!.revision, r.revision);
  assert.match(s.markdown({ id: a.id }).text, /- Contrasta con: pasaje enlazado ya no existe/);
});

test('un cuaderno guardado antes del ticket se lee igual y su nota ? cuenta como abierta', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'estudio-nb-marcas-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.mkdirSync(path.join(root, 'notebooks'), { recursive: true });
  const antiguo = { id: 'viejo', revision: 3, title: 'Viejo', kind: 'libre', unitId: null, documentId: null, createdAt: NOW, updatedAt: NOW, areaId: null, blocks: [nota('q', '?', 'Duda de antes', 'cita', 'p. 4')] };
  fs.writeFileSync(path.join(root, 'notebooks', 'viejo.json'), JSON.stringify(antiguo));
  const s = createNotebookService(openStudyStore(root), { now: () => NOW, newId: () => 'nuevo' });
  const nb: Notebook = s.list()[0]!;
  assert.deepEqual(nb, antiguo);
  assert.match(s.markdown({ id: 'viejo' }).text, /- \? Duda de antes \(p\. 4\)\n {2}> cita\n {2}- Estado: abierta\n/);
  const r = s.resolveNote({ notebookId: 'viejo', blockId: 'q', expectedRevision: 3, resolucion: 'Resuelta' });
  assert.equal(r.revision, 4);
});
