import assert from 'node:assert/strict';
import { test } from 'node:test';
import { newKbId, parseRecord, recordPath, renderRecord } from '../src/estudio/kb/records.ts';
import type { KbEntity, KbFact } from '../src/estudio/kb/types.ts';

const ORIGINAL = 'SRC-11111111-1111-4111-8111-111111111111';

export function hecho(over: Partial<KbFact> = {}): KbFact {
  return {
    id: 'FACT-22222222-2222-4222-8222-222222222222', type: 'fact', class: 'record',
    title: 'GDN: «atención» sobre sensores: resultado en SWaT', description: 'GDN obtiene F1 0,81 en SWaT.',
    scope: 'estudio', author: 'human:david', events: [],
    sources: [{ id: 's1', resource: ORIGINAL, representation_id: 'SRC-33333333-3333-4333-8333-333333333333', hash: 'a'.repeat(64), anchor: 'pdf-v1:p=7', context: 'GDN achieves an F1 of 0.81' }],
    state: 'proposed', claim: 'GDN obtiene F1 0,81 en SWaT: según el paper.', evidence_class: 'declared', precision: 'day', date: '2021-05-18',
    based_on: [ORIGINAL], affects: ['ENT-44444444-4444-4444-8444-444444444444'], ...over,
  };
}

test('ids carry the type prefix and a v4 uuid; paths go to the type folder', () => {
  assert.match(newKbId('fact'), /^FACT-[0-9a-f-]{36}$/);
  assert.match(newKbId('synthesis'), /^SYN-/);
  assert.match(newKbId('source'), /^SRC-/);
  assert.match(newKbId('role'), /^ROLE-/);
  assert.equal(recordPath({ type: 'entity', id: 'ENT-x' }), 'kb/entidades/ENT-x.md');
  assert.equal(recordPath({ type: 'role', id: 'ROLE-x' }), 'kb/personas/ROLE-x.md');
});

test('a record round-trips: dates stay text, accents and quotes survive, common keys come first, LF only', () => {
  const text = renderRecord(hecho(), '# Título\r\n\r\nCuerpo con «comillas».');
  assert.equal(text.includes('\r'), false);
  assert.match(text, /^---\nid: FACT-/);
  assert.match(text, /date: '2021-05-18'/);
  const { header, body } = parseRecord(text);
  assert.deepEqual(header, JSON.parse(JSON.stringify(hecho())));
  assert.equal(body, '# Título\n\nCuerpo con «comillas».\n');
});

test('an entity with empty aliases and empty sources renders as KBOL expects', () => {
  const e: KbEntity = { id: 'ENT-1', type: 'entity', class: 'record', title: 'SWaT', description: 'Banco de pruebas.', scope: 'estudio', author: 'human:david', events: [], sources: [], state: 'proposed', name: 'SWaT', aliases: [], entity_class: 'dataset' };
  const text = renderRecord(e, '# SWaT');
  assert.match(text, /events: \[\]\nsources: \[\]/);
  assert.match(text, /aliases: \[\]/);
});

test('YAML anchors, aliases and merges are refused, as in KBOL', () => {
  assert.throws(() => parseRecord('---\nbase: &b {a: 1}\nother: *b\n---\n'), /anclas/);
  assert.throws(() => parseRecord('---\n<<: {a: 1}\n---\n'), /anclas/);
  assert.throws(() => parseRecord('sin cabecera'), /cabecera/);
});
