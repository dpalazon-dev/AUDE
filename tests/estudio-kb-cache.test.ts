import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createKbCache } from '../src/estudio/kb/cache.ts';
import type { StoredRecord } from '../src/estudio/kb/repo.ts';

const rec = (id: string, header: Record<string, unknown> = {}): StoredRecord => ({ path: `kb/${id}.md`, header: { id, ...header }, body: '' });

function repoFalso(records: StoredRecord[]) {
  const estado = { llamadas: 0, fallar: false };
  return { estado, list: () => { estado.llamadas++; if (estado.fallar) throw new Error('base no disponible'); return records; } };
}

test('la caché lee una vez y vuelve a leer tras invalidar', () => {
  const repo = repoFalso([rec('ENT-1'), rec('HE-1', { afecta_a: ['ENT-1#c1'] })]);
  const cache = createKbCache(repo);
  cache.list(); cache.list();
  assert.equal(cache.get('ENT-1')?.header.id, 'ENT-1');
  assert.equal(cache.get('ENT-1')?.header.id, 'ENT-1');
  assert.equal(cache.get('NO-EXISTE'), null);
  assert.equal(repo.estado.llamadas, 1);
  cache.invalidate();
  cache.list();
  assert.equal(repo.estado.llamadas, 2);
});

test('inbound devuelve quién apunta a un registro, por cualquier enlace y sin anclas', () => {
  const cache = createKbCache(repoFalso([
    rec('ENT-1'), rec('F-1'),
    rec('HE-1', { afecta_a: ['ENT-1#c1'], basada_en: ['F-1'] }),
    rec('SIN-1', { dependencias: ['HE-1', 'ENT-1'] }),
    rec('F-2', { derivada_de: ['F-1'] }),
  ]));
  assert.deepEqual(cache.inbound('ENT-1'), ['HE-1', 'SIN-1']);
  assert.deepEqual(cache.inbound('F-1'), ['HE-1', 'F-2']);
  assert.deepEqual(cache.inbound('HE-1'), ['SIN-1']);
  assert.deepEqual(cache.inbound('SIN-1'), []);
});

test('una lectura fallida no se cachea', () => {
  const repo = repoFalso([rec('ENT-1')]);
  repo.estado.fallar = true;
  const cache = createKbCache(repo);
  assert.throws(() => cache.list(), /base no disponible/);
  repo.estado.fallar = false;
  assert.equal(cache.list().length, 1);
  assert.equal(repo.estado.llamadas, 2);
});
