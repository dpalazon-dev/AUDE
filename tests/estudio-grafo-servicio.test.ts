import assert from 'node:assert/strict';
import { test } from 'node:test';
import { renderRecord } from '../src/estudio/kb/records.ts';
import type { KbEntidad } from '../src/estudio/kb/types.ts';
import { createGrafoService } from '../src/estudio/grafo/servicio.ts';
import type { StoredRecord } from '../src/estudio/kb/repo.ts';
import { fakeKbol, tempKb } from './estudio-kb-fixtures.ts';

/** Sin unidades, documentos ni nacimientos: lo que ve la base antes de que David estudie nada. */
const store = { listUnits: () => [], listDocuments: () => [], listNacimientos: () => [] };

const entidad = (id: string, nombre: string): KbEntidad => ({
  id, type: 'entidad', clase: 'registro', title: nombre, description: `${nombre}.`, ambito: 'estudio', autor: 'human:david',
  eventos: [], sources: [], estado: 'propuesta', nombre, alias: [], clase_entidad: 'dataset',
});
const hecho = (id: string, texto: string) => ({
  id, type: 'hecho', clase: 'registro', title: texto, description: texto, ambito: 'estudio', autor: 'human:david',
  eventos: [], sources: [], estado: 'propuesta', afirmacion: texto,
});
const rec = (id: string, type: string): StoredRecord => ({ path: `kb/${id}.md`, header: { id, type, title: id, description: id }, body: '' });

test('lectura de la base: cada nodo es capturado y las áreas suman todos los nodos', async t => {
  fakeKbol(t);
  const repo = await tempKb(t);
  await repo.commit([
    { path: 'kb/entidades/ENT-1.md', text: renderRecord(entidad('ENT-1', 'SWaT'), '# SWaT') },
    { path: 'kb/hechos/HE-1.md', text: renderRecord(hecho('HE-1', 'Uno') as never, '# Uno') },
    { path: 'kb/hechos/HE-2.md', text: renderRecord(hecho('HE-2', 'Dos') as never, '# Dos') },
    { path: 'kb/hechos/HE-3.md', text: renderRecord(hecho('HE-3', 'Tres') as never, '# Tres') },
  ], 'Añade registros');
  const lectura = createGrafoService({ registros: () => repo.list(), store }).lectura();
  assert.equal(lectura.nodos.length, 4);
  assert.ok(lectura.nodos.every(n => n.peldano === 'capturado'), 'todo nodo es capturado en la fase 1');
  assert.equal(lectura.areas.reduce((suma, a) => suma + a.recuento.capturado, 0), 4);
  assert.ok(lectura.areas.every(a => a.recuento.producido === 0 && a.recuento.consolidado === 0 && a.unidades.length === 0), 'sin evidencia, solo capturado');
});

test('una base vacía da una lectura vacía', () => {
  assert.deepEqual(createGrafoService({ registros: () => [], store }).lectura(), { nodos: [], aristas: [], areas: [] });
});

test('el recuento de un área incluye a los miembros de sus hijas', () => {
  const registros = Array.from({ length: 12 }, (_, i) => rec(`HE-${i + 1}`, 'hecho'));
  const { areas } = createGrafoService({ registros: () => registros, store }).lectura();
  const total = (a: (typeof areas)[number]): number => a.recuento.capturado;
  assert.equal(areas.reduce((s, a) => s + total(a), 0), 12);
  const revisar = (a: (typeof areas)[number]): void => {
    assert.equal(a.recuento.capturado, a.miembros.length);
    a.hijas.forEach(revisar);
  };
  areas.forEach(revisar);
});

test('la lectura se cachea y se recalcula tras invalidar', () => {
  let llamadas = 0;
  const servicio = createGrafoService({ registros: () => { llamadas++; return [rec('ENT-1', 'entidad')]; }, store });
  const a = servicio.lectura();
  const b = servicio.lectura();
  assert.equal(llamadas, 1);
  assert.ok(a === b, 'misma lectura mientras no se invalide');
  servicio.invalidate();
  servicio.lectura();
  assert.equal(llamadas, 2);
});
