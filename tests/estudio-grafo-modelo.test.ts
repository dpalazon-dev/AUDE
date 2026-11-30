import assert from 'node:assert/strict';
import test from 'node:test';
import type { StoredRecord } from '../src/estudio/kb/repo.ts';
import { modeloGrafo } from '../src/estudio/grafo/modelo.ts';

function rec(id: string, type: string, extra: Record<string, unknown> = {}): StoredRecord {
  return { path: `kb/${id}.md`, header: { id, type, title: `Titulo ${id}`, description: `Desc ${id}`, ...extra }, body: '' };
}

test('solo entran hecho, sintesis, pregunta y entidad', () => {
  const { nodos } = modeloGrafo([rec('F-1', 'fuente'), rec('PER-1', 'persona'), rec('ROL-1', 'rol'), rec('HE-1', 'hecho'), rec('ENT-1', 'entidad')]);
  assert.deepEqual(nodos.map(n => n.id), ['ENT-1', 'HE-1']);
});

test('las fuentes no son nodos pero quedan como citas', () => {
  const { nodos, aristas } = modeloGrafo([
    rec('F-1', 'fuente'),
    rec('HE-1', 'hecho', { afirmacion: 'Algo', basada_en: ['F-1#p3'], sources: [{ id: 's', resource: 'F-2#x' }, { id: 't', resource: 'otra' }] }),
  ]);
  assert.deepEqual(nodos[0]!.citas, ['F-1', 'F-2']);
  assert.equal(nodos[0]!.texto, 'Algo');
  assert.deepEqual(aristas, []);
});

test('el texto cae a la description si no hay afirmacion', () => {
  const { nodos } = modeloGrafo([rec('ENT-1', 'entidad')]);
  assert.equal(nodos[0]!.texto, 'Desc ENT-1');
  assert.equal(nodos[0]!.titulo, 'Titulo ENT-1');
});

test('aristas solo entre nodos visibles y sin enlaces rotos', () => {
  const { aristas } = modeloGrafo([rec('ENT-1', 'entidad'), rec('HE-1', 'hecho', { afecta_a: ['ENT-1', 'ENT-NO'] })]);
  assert.deepEqual(aristas, [{ desde: 'HE-1', hacia: 'ENT-1', campo: 'afecta_a' }]);
});

test('un hecho obsoleto se sustituye por su ultimo sucesor', () => {
  const { nodos, aristas } = modeloGrafo([
    rec('ENT-1', 'entidad'),
    rec('HE-1', 'hecho', { afecta_a: ['ENT-1'] }),
    rec('HE-2', 'hecho', { deja_obsoleta: ['HE-1'] }),
    rec('HE-3', 'hecho', { deja_obsoleta: ['HE-2#a'] }),
  ]);
  assert.deepEqual(nodos.map(n => n.id), ['ENT-1', 'HE-3']);
  assert.deepEqual(nodos[1]!.anteriores, ['HE-1', 'HE-2']);
  assert.deepEqual(aristas, [{ desde: 'HE-3', hacia: 'ENT-1', campo: 'afecta_a' }]);
});

test('un ciclo de deja_obsoleta no cuelga', () => {
  const { nodos } = modeloGrafo([rec('HE-1', 'hecho', { deja_obsoleta: ['HE-2'] }), rec('HE-2', 'hecho', { deja_obsoleta: ['HE-1'] })]);
  assert.deepEqual(nodos.map(n => n.id), ['HE-1', 'HE-2']);
});
