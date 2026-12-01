import assert from 'node:assert/strict';
import test from 'node:test';
import type { StoredRecord } from '../src/estudio/kb/repo.ts';
import { modeloGrafo } from '../src/estudio/grafo/modelo.ts';

function rec(id: string, type: string, extra: Record<string, unknown> = {}): StoredRecord {
  return { path: `kb/${id}.md`, header: { id, type, title: `Titulo ${id}`, description: `Desc ${id}`, ...extra }, body: '' };
}

test('solo entran hecho, sintesis, pregunta y entidad', () => {
  const { nodos } = modeloGrafo([rec('SRC-1', 'source'), rec('PER-1', 'person'), rec('ROLE-1', 'role'), rec('FACT-1', 'fact'), rec('ENT-1', 'entity')]);
  assert.deepEqual(nodos.map(n => n.id), ['ENT-1', 'FACT-1']);
});

test('las fuentes no son nodos pero quedan como citas', () => {
  const { nodos, aristas } = modeloGrafo([
    rec('SRC-1', 'source'),
    rec('FACT-1', 'fact', { claim: 'Algo', based_on: ['SRC-1#p3'], sources: [{ id: 's', resource: 'SRC-2#x' }, { id: 't', resource: 'otra' }] }),
  ]);
  assert.deepEqual(nodos[0]!.citas, ['SRC-1', 'SRC-2']);
  assert.equal(nodos[0]!.texto, 'Algo');
  assert.deepEqual(aristas, []);
});

test('el texto cae a la description si no hay claim', () => {
  const { nodos } = modeloGrafo([rec('ENT-1', 'entity')]);
  assert.equal(nodos[0]!.texto, 'Desc ENT-1');
  assert.equal(nodos[0]!.titulo, 'Titulo ENT-1');
});

test('aristas solo entre nodos visibles y sin enlaces rotos', () => {
  const { aristas } = modeloGrafo([rec('ENT-1', 'entity'), rec('FACT-1', 'fact', { affects: ['ENT-1', 'ENT-NO'] })]);
  assert.deepEqual(aristas, [{ desde: 'FACT-1', hacia: 'ENT-1', campo: 'afecta_a' }]);
});

test('un hecho obsoleto se sustituye por su ultimo sucesor', () => {
  const { nodos, aristas } = modeloGrafo([
    rec('ENT-1', 'entity'),
    rec('FACT-1', 'fact', { affects: ['ENT-1'] }),
    rec('FACT-2', 'fact', { supersedes: ['FACT-1'] }),
    rec('FACT-3', 'fact', { supersedes: ['FACT-2#a'] }),
  ]);
  assert.deepEqual(nodos.map(n => n.id), ['ENT-1', 'FACT-3']);
  assert.deepEqual(nodos[1]!.anteriores, ['FACT-1', 'FACT-2']);
  assert.deepEqual(aristas, [{ desde: 'FACT-3', hacia: 'ENT-1', campo: 'afecta_a' }]);
});

test('un ciclo de supersedes no cuelga', () => {
  const { nodos } = modeloGrafo([rec('FACT-1', 'fact', { supersedes: ['FACT-2'] }), rec('FACT-2', 'fact', { supersedes: ['FACT-1'] })]);
  assert.deepEqual(nodos.map(n => n.id), ['FACT-1', 'FACT-2']);
});
