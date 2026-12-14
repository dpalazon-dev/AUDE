/**
 * Lo que quien estudia decidió sobre las propuestas del tutor, dicho al modelo (ticket 11): Estudio lee los resultados de las
 * herramientas del tutor en la conversación y el estado actual de cada propuesta, y da el marcador `card-decisions` (o null).
 * Aquí, con el almacén real en una carpeta temporal y los estados que dejan las decisiones; el cableado del chat está en
 * `estudio-chat-handler.test.ts` y el tipo de marcador, en `card-decisions-marker.test.ts`.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { notaDeDecisiones } from '../src/estudio/sessions/decisiones-en-contexto.ts';
import type { MensajeDeConversacion } from '../src/estudio/sessions/practica-en-contexto.ts';
import type { StudyStore } from '../src/estudio/study/store.ts';
import type { EstadoSugerencia } from '../src/estudio/study/types.ts';
import { LATER, NOW, plan, proposal, tempStore, tema, unit } from './estudio-study-fixtures.ts';

const CHAT = 'chat-1';
const resultado = (toolName: string, details: unknown, isError = false): MensajeDeConversacion => ({ role: 'toolResult', toolName, details, isError });
const marcador = (details: unknown): MensajeDeConversacion => ({ role: 'custom', customType: 'card-decisions', details });
const nota = (store: StudyStore, mensajes: MensajeDeConversacion[], chatId = CHAT) => notaDeDecisiones(chatId, store, mensajes);
const PREFIJO = '[Study context] — since your last turn he decided on proposals you made in this conversation: ';

test('plan propuesto: pendiente no dice nada; aplicado y descartado, su ítem', t => {
  const store = tempStore(t);
  const mensajes = [resultado('estudio_proponer_plan', { ok: true, planId: 'p1' })];
  store.savePlan(plan({ estado: 'propuesto', origen: 'tutor', chatId: CHAT }), null);
  assert.equal(nota(store, mensajes), null);
  store.savePlan(plan({ estado: 'activo', origen: 'tutor', chatId: CHAT, revision: 2 }), 1);
  assert.equal(nota(store, mensajes)!.content, `${PREFIJO}applied the proposed plan «Cálculo diferencial».`);

  const otro = tempStore(t);
  otro.savePlan(plan({ estado: 'propuesto', origen: 'tutor', chatId: CHAT }), null);
  otro.trashPlan('p1', 1);
  assert.equal(nota(otro, mensajes)!.content, `${PREFIJO}discarded the proposed plan «Cálculo diferencial».`);
});

test('cambio de plan: aplicado y rechazado dicen su ítem; pendiente y obsoleto, nada', t => {
  const store = tempStore(t);
  store.savePlan(plan(), null);
  store.saveProposal(proposal({ id: 'q1' }), null);
  store.saveProposal(proposal({ id: 'q2' }), null);
  const mensajes = [resultado('estudio_cambiar_plan', { ok: true, proposalId: 'q1' }), resultado('estudio_cambiar_plan', { ok: true, proposalId: 'q2' })];
  assert.equal(nota(store, mensajes), null);
  store.saveProposal(proposal({ id: 'q1', status: 'aplicada', revision: 2 }), 1);
  assert.equal(nota(store, mensajes)!.content, `${PREFIJO}applied the plan change [q1] to «Cálculo diferencial».`);
  store.saveProposal(proposal({ id: 'q2', status: 'rechazada', revision: 2 }), 1);
  assert.equal(nota(store, mensajes)!.content, `${PREFIJO}applied the plan change [q1] to «Cálculo diferencial»; rejected the plan change [q2] to «Cálculo diferencial».`);
  store.saveProposal(proposal({ id: 'q2', status: 'obsoleta', revision: 3 }), 2);
  assert.equal(nota(store, [mensajes[1]!]), null, 'obsoleta: nadie la decidió');
});

for (const [herramienta, campo, aceptada, descartada] of [
  ['estudio_proponer_capacidad', 'sugerencia', 'accepted the suggested capability and criterion for «Derivada como límite»', 'discarded the suggested capability and criterion for «Derivada como límite»'],
  ['estudio_proponer_requisito', 'sugerenciaRequisito', 'accepted the suggested Requisito for «Derivada como límite»', 'discarded the suggested Requisito for «Derivada como límite»'],
] as const) {
  test(`${herramienta}: aceptada y descartada dicen su ítem; pendiente, nada`, t => {
    const store = tempStore(t);
    const sugerida = (estado: EstadoSugerencia, chatId = CHAT) => campo === 'sugerencia'
      ? { sugerencia: { capability: 'c', criterion: 'k', chatId, createdAt: NOW, estado } }
      : { sugerenciaRequisito: { requiere: ['u2'], motivo: '', chatId, createdAt: NOW, estado } };
    const mensajes = [resultado(herramienta, { ok: true, unitId: 'u1' })];
    store.saveUnit(unit({ ...sugerida('pendiente') }), null);
    assert.equal(nota(store, mensajes), null);
    store.saveUnit(unit({ ...sugerida('aceptada'), revision: 2 }), 1);
    assert.equal(nota(store, mensajes)!.content, `${PREFIJO}${aceptada}.`);
    store.saveUnit(unit({ ...sugerida('descartada'), revision: 3 }), 2);
    assert.equal(nota(store, mensajes)!.content, `${PREFIJO}${descartada}.`);
    // La sugerencia que dejó otra conversación no es de esta.
    store.saveUnit(unit({ ...sugerida('aceptada', 'otro-chat'), revision: 4 }), 3);
    assert.equal(nota(store, mensajes), null);
  });
}

test('unidad propuesta: aceptada y descartada dicen su ítem; pendiente, nada; archivada tras aceptarla, nada', t => {
  const store = tempStore(t);
  const mensajes = [resultado('estudio_proponer_unidad', { ok: true, unitId: 'u1' })];
  store.saveUnit(unit({ status: 'propuesta', origin: { kind: 'tutor', chatId: CHAT } }), null);
  assert.equal(nota(store, mensajes), null);
  store.saveUnit(unit({ status: 'activa', revision: 2, origin: { kind: 'tutor', chatId: CHAT } }), 1);
  assert.equal(nota(store, mensajes)!.content, `${PREFIJO}accepted the unit «Derivada como límite».`);
  store.saveUnit(unit({ status: 'archivada', revision: 3, origin: { kind: 'tutor', chatId: CHAT } }), 2);
  assert.equal(nota(store, mensajes)!.content, `${PREFIJO}discarded the unit «Derivada como límite».`);

  // Una unidad que se aceptó (un tema de un plan la enlaza) y luego se archivó no se cuenta como descartada.
  store.savePlan(plan({ elementos: [tema('e1', { unitId: 'u1' })] }), null);
  assert.equal(nota(store, mensajes), null);
});

test('borrador de hecho: confirmado y descartado dicen su ítem; pendiente, nada', t => {
  const store = tempStore(t);
  const borrador = (status: 'pendiente' | 'confirmado' | 'descartado', revision: number) => ({
    id: 'd1', revision, kind: 'hecho' as const, summary: 'Algo', origin: 'tutor' as const, records: [{ record: { id: 'h1', type: 'hecho' } as never, body: '' }],
    status, createdAt: NOW, commit: null,
  });
  const mensajes = [resultado('estudio_proponer_hecho', { ok: true, draftId: 'd1' })];
  store.saveDraft(borrador('pendiente', 1), null);
  assert.equal(nota(store, mensajes), null);
  store.saveDraft(borrador('confirmado', 2), 1);
  assert.equal(nota(store, mensajes)!.content, `${PREFIJO}confirmed the drafted claim [d1].`);
  store.saveDraft(borrador('descartado', 3), 2);
  assert.equal(nota(store, mensajes)!.content, `${PREFIJO}discarded the drafted claim [d1].`);
});

test('un resultado con error, sin ok o de otra herramienta no cuenta', t => {
  const store = tempStore(t);
  store.savePlan(plan({ estado: 'activo', origen: 'tutor', chatId: CHAT }), null);
  assert.equal(nota(store, [resultado('estudio_proponer_plan', { ok: false, code: 'INVALID_INPUT' }, true), resultado('estudio_proponer_plan', { planId: 'p1' }), resultado('estudio_estado', { ok: true, planId: 'p1' })]), null);
  assert.equal(nota(store, []), null);
});

test('no se repite: un marcador anterior con el mismo id y estado lo silencia, y solo sale lo nuevo', t => {
  const store = tempStore(t);
  store.savePlan(plan({ estado: 'activo', origen: 'tutor', chatId: CHAT }), null);
  store.saveProposal(proposal({ id: 'q1' }), null);
  const mensajes = [resultado('estudio_proponer_plan', { ok: true, planId: 'p1' }), resultado('estudio_cambiar_plan', { ok: true, proposalId: 'q1' })];
  const primera = nota(store, mensajes)!;
  assert.deepEqual(primera.details.reportadas, [{ id: 'plan:p1', estado: 'aceptada' }]);
  assert.equal(nota(store, [...mensajes, marcador(primera.details)]), null);
  store.saveProposal(proposal({ id: 'q1', status: 'rechazada', revision: 2 }), 1);
  const segunda = nota(store, [...mensajes, marcador(primera.details)])!;
  assert.equal(segunda.content, `${PREFIJO}rejected the plan change [q1] to «Cálculo diferencial».`);
  assert.equal(nota(store, [...mensajes, marcador(primera.details), marcador(segunda.details)]), null);
});

test('una sugerencia nueva sobre la misma unidad, ya decidida, se dice de nuevo', t => {
  const store = tempStore(t);
  const mensajes = [resultado('estudio_proponer_capacidad', { ok: true, unitId: 'u1' })];
  store.saveUnit(unit({ sugerencia: { capability: 'c', criterion: 'k', chatId: CHAT, createdAt: NOW, estado: 'aceptada' } }), null);
  const primera = nota(store, mensajes)!;
  store.saveUnit(unit({ revision: 2, sugerencia: { capability: 'c2', criterion: 'k2', chatId: CHAT, createdAt: LATER, estado: 'descartada' } }), 1);
  const segunda = nota(store, [...mensajes, marcador(primera.details)])!;
  assert.match(segunda.content, /discarded the suggested capability and criterion/);
});

test('varias propuestas decididas van en un solo marcador, en el orden de la conversación', t => {
  const store = tempStore(t);
  store.savePlan(plan({ estado: 'activo', origen: 'tutor', chatId: CHAT }), null);
  store.saveUnit(unit({ status: 'activa' }), null);
  const nuevo = nota(store, [resultado('estudio_proponer_unidad', { ok: true, unitId: 'u1' }), resultado('estudio_proponer_plan', { ok: true, planId: 'p1' })])!;
  assert.equal(nuevo.content, `${PREFIJO}accepted the unit «Derivada como límite»; applied the proposed plan «Cálculo diferencial».`);
});
