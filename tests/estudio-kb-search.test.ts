import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildIndex, search, tokenize, type SearchDoc } from '../src/estudio/kb/search.ts';
import { createKbSearch } from '../src/estudio/kb/corpus.ts';
import type { StoredRecord } from '../src/estudio/kb/repo.ts';
import { estructura, ORIGINAL_SHA, tempAlmacen } from './estudio-documents-fixtures.ts';

const doc = (id: string, kind: string, title: string, text: string, links: string[] = []): SearchDoc => ({ id, kind, title, text, links });

const DOCS = [
  doc('ENT-alphaset', 'entidad', 'AlphaSet', 'Alpha Set Benchmark testbed dataset'),
  doc('ENT-modeloa', 'entidad', 'ModeloA', 'ModeloA method'),
  doc('HE-1', 'hecho', 'ModeloA en AlphaSet', 'ModeloA obtiene F1 0,81 en AlphaSet con umbral fijo', ['F-1', 'ENT-modeloa', 'ENT-alphaset']),
  doc('HE-2', 'hecho', 'ModeloB en AlphaSet', 'ModeloB obtiene F1 0,79 en AlphaSet', ['F-2', 'ENT-alphaset']),
  doc('SIN-1', 'sintesis', 'Nota de lectura ModeloA', 'Atención sobre sensores para predicción de tráfico', ['HE-1']),
  doc('F-1', 'fuente', 'ModeloA paper', 'PDF', []),
];

test('tokenization folds accents and case and drops stopwords', () => {
  assert.deepEqual(tokenize('La Predicción de TRÁFICO en el puerto'), ['prediccion', 'trafico', 'puerto']);
});

test('a rare term outranks a common one, and accents do not matter', () => {
  const r = search(buildIndex(DOCS), 'umbral alphaset');
  assert.equal(r.hits[0]!.id, 'HE-1');
  assert.equal(search(buildIndex(DOCS), 'prediccion de trafico').hits[0]!.id, 'SIN-1');
});

test('an entity filter keeps the entity and what points to it; with no terms all of them match', () => {
  const r = search(buildIndex(DOCS), '', { entidad: 'ENT-alphaset' });
  assert.deepEqual(r.hits.map(h => h.id).sort(), ['ENT-alphaset', 'HE-1', 'HE-2']);
});

test('one hop of relations is returned apart and says which hit led to it', () => {
  const r = search(buildIndex(DOCS), 'atencion sensores');
  assert.deepEqual(r.hits.map(h => h.id), ['SIN-1']);
  assert.deepEqual(r.relacionados.map(h => [h.id, h.via]), [['HE-1', 'SIN-1']]);
});

test('an empty base, no matches and truncation are all declared', () => {
  assert.equal(search(buildIndex([]), 'x').vacio, 'base_vacia');
  assert.equal(search(buildIndex(DOCS), 'transformers').vacio, 'sin_coincidencias');
  const r = search(buildIndex(DOCS), 'alphaset', { k: 1 });
  assert.equal(r.hits.length, 1);
  assert.equal(r.cobertura.truncado, true);
  assert.ok(r.cobertura.coincidencias > 1);
});

test('paper sections are searchable with their page; unready papers are counted, not hidden', t => {
  const { almacen, estructuraSha } = tempAlmacen(t, estructura());
  const ready = { id: 'd1', title: 'ModeloA paper', status: 'listo', original: { sha256: ORIGINAL_SHA, bytes: 1 }, estructuraSha256: estructuraSha } as never;
  const pending = { id: 'd2', title: 'Otro', status: 'procesando' } as never;
  const s = createKbSearch({ records: () => [], documents: () => [ready, pending], almacen });
  const r = s.search('graph neural network attention');
  assert.equal(r.hits[0]!.id, 'documento:d1#section=2;page=2');
  assert.equal(r.hits[0]!.locator, 'pdf-v1:p=2');
  assert.equal(r.cobertura.documentosNoListos, 1);
});

test('a query of stopwords alone is declared empty, not a miss', () => {
  assert.equal(search(buildIndex(DOCS), 'de la the of').vacio, 'consulta_vacia');
});

test('an entity filter also keeps paper sections that mention its name or an alias', () => {
  const docs = [
    { ...doc('ENT-alphaset', 'entidad', 'AlphaSet', 'dataset'), names: ['AlphaSet', 'Alpha Set Benchmark'] },
    doc('documento:d1#s1', 'seccion', 'P › 4', 'We evaluate on the alpha set benchmark testbed', []),
    doc('documento:d1#s2', 'seccion', 'P › 5', 'Results on BetaSet', []),
  ];
  assert.deepEqual(search(buildIndex(docs), '', { entidad: 'ENT-alphaset' }).hits.map(h => h.id).sort(), ['ENT-alphaset', 'documento:d1#s1']);
});

const registro = (id: string, type: string, extra: Record<string, unknown> = {}): StoredRecord => ({
  path: `kb/${id}.md`, header: { id, type, title: id, description: `Texto de ${id}`, ...extra }, body: '',
});

test('a superseded fact does not circulate: search returns only the current version, and what pointed at the old one now points at the new', () => {
  const records = [
    registro('ENT-1', 'entity', { name: 'AlphaSet', aliases: [] }),
    registro('FACT-1', 'fact', { title: 'Umbral viejo', claim: 'El umbral fijo es 0,5', affects: ['ENT-1'] }),
    registro('FACT-2', 'fact', { title: 'Umbral nuevo', claim: 'El umbral fijo es 0,7', affects: ['ENT-1'], supersedes: ['FACT-1'] }),
    registro('SYN-1', 'synthesis', { title: 'Mi nota sobre el umbral', dependencies: ['FACT-1'] }),
  ];
  const s = createKbSearch({ records: () => records, documents: () => [], almacen: '' });
  const r = s.search('umbral');
  assert.deepEqual(r.hits.map(h => h.id).sort(), ['FACT-2', 'SYN-1']);
  assert.deepEqual(s.search('', { entidad: 'ENT-1' }).hits.map(h => h.id).sort(), ['ENT-1', 'FACT-2']);
  assert.equal(r.cobertura.registros, 3);
  assert.deepEqual(s.search('nuevo').relacionados.map(h => [h.id, h.via]).sort(), [['ENT-1', 'FACT-2'], ['SYN-1', 'FACT-2']], 'the dependent is reached from the current version');
});

test('related records beyond k mark the result as truncated', () => {
  const r = search(buildIndex(DOCS), 'modeloa alphaset umbral', { k: 1 });
  assert.equal(r.hits.length, 1);
  assert.equal(r.cobertura.truncado, true);
});
