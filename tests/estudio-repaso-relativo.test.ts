/**
 * El próximo repaso dicho respecto de hoy (ticket 12): en el marcador `unit-practice` y en `estudio_estado`, para el modelo, con la
 * zona horaria del espacio; y la clave de «solo si cambió» del marcador, que sigue siendo la fecha. La línea del chat está en
 * `unit-practice-marker.test.ts`.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { repasoRelativo } from '../src/estudio/calendar.ts';
import { notaDePractica } from '../src/estudio/sessions/practica-en-contexto.ts';
import { describeState } from '../src/estudio/tools.ts';

const HOY = '2026-12-14';

/** Lo que estas funciones leen de una unidad: un Intento calificado y la fecha que fijó el regulador. */
const lecturas = (proximoRepaso: string | null, hoy = HOY) => ({
  hoy: () => hoy,
  unidad: () => ({
    titulo: 'Leyes de Newton', proximoRepaso,
    intentos: [{ estado: 'graded', fidelidad: 3, fecha: '2026-12-10T09:00:00.000Z' }],
  }),
}) as never;

const ops = {
  plans: () => [],
  state: () => ({ units: [{ id: 'u1', title: 'Leyes de Newton', status: 'activa', capability: '', criterion: '' }], proposals: [] }),
} as never;

const CASOS: [string, string, string][] = [
  ['hoy', '2026-12-14', 'next review: 2026-12-14 (today: it is due now)'],
  ['vencido por un día', '2026-12-13', 'next review: 2026-12-13 (overdue by 1 day)'],
  ['vencido por varios días', '2026-12-09', 'next review: 2026-12-09 (overdue by 5 days)'],
  ['dentro de un día', '2026-12-15', 'next review: 2026-12-15 (in 1 day)'],
  ['dentro de varios días', '2026-12-21', 'next review: 2026-12-21 (in 7 days)'],
];

test('repasoRelativo cuenta los días con el plural correcto, también al cruzar el fin de mes', () => {
  assert.equal(repasoRelativo('2027-01-02', '2026-12-30'), 'in 3 days');
  assert.equal(repasoRelativo('2026-12-30', '2027-01-01'), 'overdue by 2 days');
});

for (const [nombre, fecha, esperado] of CASOS) {
  test(`unit-practice: repaso ${nombre}`, () => {
    const nota = notaDePractica('u1', lecturas(fecha), [])!;
    assert.ok(nota.content.endsWith(`; ${esperado}.`), nota.content);
  });
  test(`estudio_estado: repaso ${nombre}`, () => {
    assert.ok(describeState(ops, lecturas(fecha)).includes(`; graded attempts: 1 (last 2026-12-10, fidelity 3/3); ${esperado}`));
  });
}

test('sin próximo repaso, ni el marcador ni estudio_estado dicen nada de él', () => {
  assert.ok(!notaDePractica('u1', lecturas(null), [])!.content.includes('next review'));
  assert.ok(!describeState(ops, lecturas(null)).includes('next review'));
});

test('la clave del marcador sigue siendo la fecha: el paso de los días no pide otro marcador', () => {
  const ayer = notaDePractica('u1', lecturas('2026-12-14', '2026-12-13'), [])!;
  assert.ok(ayer.content.includes('(in 1 day)'));
  assert.ok(ayer.details.clave.endsWith('|2026-12-14'));
  // Al día siguiente la misma fecha ya es «hoy», pero la clave coincide con la del marcador escrito: nada nuevo.
  assert.equal(notaDePractica('u1', lecturas('2026-12-14', '2026-12-14'), [{ role: 'custom', customType: 'unit-practice', details: ayer.details }]), null);
  // Y dos días después, vencida: tampoco.
  assert.equal(notaDePractica('u1', lecturas('2026-12-14', '2026-12-16'), [{ role: 'custom', customType: 'unit-practice', details: ayer.details }]), null);
});
