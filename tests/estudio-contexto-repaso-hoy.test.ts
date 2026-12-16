/**
 * El contexto con el que se abre una conversación desde una unidad dice el próximo repaso respecto de hoy y deja claro
 * que la fecha la fija la aplicación: un repaso que vence hoy no se desaconseja ni se aplaza «por espaciado» (fricción
 * del 2026-12-14). El mismo `repasoRelativo` que usa `estudio_estado`.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createContextos } from '../src/estudio/sessions/contexto.ts';

const unidad = (proximoRepaso: string | null) => ({
  titulo: 'Leyes de Newton', capacidad: 'Resolver problemas de dinámica', criterio: 'Sin mirar el libro', requiere: [], propuestaRequisito: null,
  etapa: { label: 'Mantener' }, tipo: null, practicaEfectiva: 'sí', ciclo: { orientar: 'hecho', exponer: 'hecho', reconstruir: 'hecho', mantener: 'pendiente' },
  fuentes: [], intentos: [], volcado: null, proximoRepaso, id: 'u1',
});

const contexto = (proximoRepaso: string | null) => createContextos({
  store: { getUnit: () => ({ id: 'u1', status: 'activa', areaId: null }) },
  lecturas: { unidad: () => unidad(proximoRepaso), hoy: () => '2026-12-14' },
  espacioActivo: () => null, registrar: () => {}, recomendaciones: { aceptar: () => {} },
} as never)({ chatId: 'c1', tipo: 'unidad', unitId: 'u1' }).content;

test('un repaso que vence hoy se dice como debido ahora, y la fecha manda sobre el espaciado', () => {
  const texto = contexto('2026-12-14');
  assert.match(texto, /Next review fixed by the regulator: 2026-12-14 \(today: it is due now\)/);
  assert.match(texto, /Do not advise against it or postpone it/);
});

test('un repaso vencido se dice con sus días de retraso', () => {
  assert.match(contexto('2026-12-12'), /2026-12-12 \(overdue by 2 days\)/);
});

test('un repaso futuro se dice con los días que faltan y sin la consigna de hacerlo ya', () => {
  const texto = contexto('2026-12-17');
  assert.match(texto, /2026-12-17 \(in 3 days\)/);
  assert.doesNotMatch(texto, /Do not advise against it/);
});
