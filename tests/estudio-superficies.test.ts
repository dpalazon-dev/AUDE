/**
 * Propuestas del plan como superficies A2UI (ticket 22): la operación `superficie` de Estudio, llamada por nombre con el
 * almacén real en una carpeta temporal. La superficie es la proyección del registro: aceptar, aplicar y descartar (las
 * mismas operaciones que llaman las funciones de dominio del catálogo `estudio`) cambian el registro y, con él, la
 * superficie; un cambio caducado solo admite descartarse; y cada cambio avisa por el bus (`estudio-changed`).
 */
import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { crearEstudio } from '../src/estudio/estudio.ts';
import { openStudyStore } from '../src/estudio/study/store.ts';
import { registroDeHerramienta, type ComponenteDeRegistro } from '../src/core/a2ui/propuestas-del-plan.ts';
import type { A2uiCreateSurface } from '../src/core/a2ui/protocolo.ts';

async function fixture(t: TestContext) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'estudio-superficies-'));
  const avisos: string[] = [];
  const dataDirectory = path.join(root, 'data');
  const estudio = crearEstudio({
    dataDirectory, signal: new AbortController().signal, avisar: (topic: string) => { avisos.push(topic); }, recomendacionesActivas: () => true,
    learning: { getSession: () => null, listSessions: () => [] },
    inference: { async catalog() { return { slots: {} }; }, async complete() { throw new Error('sin modelo en estas pruebas'); } },
  } as unknown as Parameters<typeof crearEstudio>[0]);
  const store = openStudyStore(path.join(dataDirectory, 'study'));
  t.after(() => { estudio.detener(); fs.rmSync(root, { recursive: true, force: true }); });
  const call = async <T>(name: string, input?: unknown) => await estudio.operaciones[name]!(input) as T;
  const tool = (name: string) => estudio.herramientas({ chatId: 'chat-1', agent: 'teacher' }).find(x => x.name === name)!;
  /** El tutor propone un plan y devuelve el `details` de la herramienta, que es lo que llega al chat. */
  const proponerPlan = async (goal = 'Cálculo') => (await tool('estudio_proponer_plan').execute('c1', {
    goal, elementos: [{ tipo: 'tema', titulo: 'Regla de la cadena' }, { tipo: 'hito', titulo: 'Parcial', fecha: '2027-01-15' }],
  })).details as { planId: string };
  const proponerCambio = async (planId: string, ops: unknown[], rationale = 'Práctica') =>
    (await tool('estudio_cambiar_plan').execute('c2', { planId, ops, rationale })).details as { proposalId: string };
  const superficie = async (componente: ComponenteDeRegistro, id: string) => {
    const r = await call<{ surface: A2uiCreateSurface } | null>('superficie', { componente, id });
    return r?.surface ?? null;
  };
  return { call, tool, store, avisos, proponerPlan, proponerCambio, superficie };
}

const raiz = (s: A2uiCreateSurface | null) => s!.createSurface.components[0] as Record<string, unknown>;
const llamadaDe = (accion: unknown) => (accion as { functionCall: { '@call': string; args: Record<string, unknown> } }).functionCall;

test('el resultado de la herramienta lleva solo el id del registro, y de ahí sale la superficie', async t => {
  const f = await fixture(t);
  const details = await f.proponerPlan();
  assert.deepEqual(details, { ok: true, planId: details.planId });
  assert.deepEqual(registroDeHerramienta('estudio_proponer_plan', details), { componente: 'PropuestaDePlan', id: details.planId });
  const s = await f.superficie('PropuestaDePlan', details.planId);
  assert.equal(s!.createSurface.surfaceId, `PropuestaDePlan:${details.planId}`);
  assert.equal(s!.createSurface.catalogId, 'harnessacademico.app:estudio/v1');
  const r = raiz(s);
  assert.deepEqual([r.component, r.estado, r.objetivo], ['PropuestaDePlan', 'pendiente', 'Cálculo']);
  assert.deepEqual(r.elementos, [{ tipo: 'tema', titulo: 'Regla de la cadena' }, { tipo: 'hito', titulo: 'Parcial', fecha: '2027-01-15' }]);
  assert.deepEqual(llamadaDe(r.aceptar), { '@call': 'aceptarPlan', args: { id: details.planId, revision: 1 } });
  assert.deepEqual(llamadaDe(r.descartar), { '@call': 'descartarPlan', args: { id: details.planId, revision: 1 } });
});

test('aceptar el plan por su operación lo deja aceptado en la superficie, sin acciones, y avisa', async t => {
  const f = await fixture(t);
  const { planId } = await f.proponerPlan();
  const antes = f.avisos.length;
  await f.call('aceptar-plan', { id: planId, expectedRevision: 1 });
  assert.ok(f.avisos.length > antes, 'la decisión avisa por el bus');
  const r = raiz(await f.superficie('PropuestaDePlan', planId));
  assert.equal(r.estado, 'aceptado');
  assert.equal(r.aceptar, undefined);
  assert.equal(r.descartar, undefined);
});

test('descartar el plan propuesto lo lleva a la papelera y la superficie sale descartada, con su contenido', async t => {
  const f = await fixture(t);
  const { planId } = await f.proponerPlan('Álgebra');
  await f.call('descartar-plan', { id: planId, expectedRevision: 1 });
  assert.equal(f.store.getPlan(planId), null);
  const s = await f.superficie('PropuestaDePlan', planId);
  assert.deepEqual([raiz(s).estado, raiz(s).objetivo], ['descartado', 'Álgebra']);
  assert.equal((raiz(s).elementos as unknown[]).length, 2);
  assert.equal(raiz(s).aceptar, undefined);
});

test('la revisión que envía la acción protege contra un plan que cambió: la operación lo rechaza y la superficie sigue pendiente', async t => {
  const f = await fixture(t);
  const { planId } = await f.proponerPlan();
  await f.call('editar-plan', { id: planId, expectedRevision: 1, goal: 'Cálculo 2' }).catch(() => undefined);
  const s = await f.superficie('PropuestaDePlan', planId);
  const { args } = llamadaDe(raiz(s).aceptar);
  const revisionLeida = args.revision as number;
  // Otra edición posterior a la lectura: la revisión de la acción ya no es la del registro.
  await f.call('cambiar-plan', { id: planId, expectedRevision: revisionLeida, ops: [{ op: 'add', tipo: 'tarea', titulo: 'Ejercicios' }] });
  await assert.rejects(() => f.call('aceptar-plan', { id: planId, expectedRevision: revisionLeida }), /cambió mientras tanto/);
  assert.equal(raiz(await f.superficie('PropuestaDePlan', planId)).estado, 'pendiente');
});

test('un cambio del plan pendiente lleva qué cambia, su motivo y las dos acciones; aplicarlo lo deja aplicado y el plan cambia', async t => {
  const f = await fixture(t);
  const { planId } = await f.proponerPlan();
  await f.call('aceptar-plan', { id: planId, expectedRevision: 1 });
  const { proposalId } = await f.proponerCambio(planId, [{ op: 'add', tipo: 'tarea', titulo: 'Ejercicios' }], 'Práctica');
  assert.deepEqual(registroDeHerramienta('estudio_cambiar_plan', { ok: true, proposalId }), { componente: 'CambioDelPlan', id: proposalId });
  const s = await f.superficie('CambioDelPlan', proposalId);
  const r = raiz(s);
  assert.equal(s!.createSurface.surfaceId, `CambioDelPlan:${proposalId}`);
  assert.deepEqual([r.estado, r.objetivo, r.cambios, r.motivo, r.caducado], ['pendiente', 'Cálculo', ['Añadir la tarea «Ejercicios»'], 'Práctica', undefined]);
  assert.deepEqual(llamadaDe(r.aplicar), { '@call': 'aplicarCambio', args: { id: proposalId } });
  assert.deepEqual(llamadaDe(r.descartar), { '@call': 'descartarCambio', args: { id: proposalId } });

  const antes = f.avisos.length;
  await f.call('aplicar-propuesta', { id: proposalId });
  assert.ok(f.avisos.length > antes);
  const despues = raiz(await f.superficie('CambioDelPlan', proposalId));
  assert.equal(despues.estado, 'aplicado');
  assert.equal(despues.aplicar, undefined);
  assert.equal(f.store.getPlan(planId)!.elementos.length, 3);
});

test('descartar un cambio vigente lo deja descartado y no toca el plan', async t => {
  const f = await fixture(t);
  const { planId } = await f.proponerPlan();
  await f.call('aceptar-plan', { id: planId, expectedRevision: 1 });
  const { proposalId } = await f.proponerCambio(planId, [{ op: 'add', tipo: 'tarea', titulo: 'Ejercicios' }]);
  await f.call('rechazar-propuesta', { id: proposalId });
  assert.equal(raiz(await f.superficie('CambioDelPlan', proposalId)).estado, 'descartado');
  assert.equal(f.store.getPlan(planId)!.elementos.length, 2);
});

test('un cambio caducado lo dice y solo lleva descartar; aplicarlo lo retira como caducado sin tocar el plan; descartarlo también', async t => {
  const f = await fixture(t);
  const { planId } = await f.proponerPlan();
  await f.call('aceptar-plan', { id: planId, expectedRevision: 1 });
  const plan = f.store.getPlan(planId)!;
  const tema = plan.elementos[0]!.id;
  // Dos cambios sobre el mismo elemento: al aplicar el primero, el segundo ya no encaja.
  const a = await f.proponerCambio(planId, [{ op: 'remove', elementoId: tema }], 'Fuera');
  const b = await f.proponerCambio(planId, [{ op: 'move', elementoId: tema, index: 1 }], 'Mover');
  await f.call('aplicar-propuesta', { id: a.proposalId });

  const s = await f.superficie('CambioDelPlan', b.proposalId);
  const r = raiz(s);
  assert.equal(r.estado, 'pendiente');
  assert.match(String(r.caducado), /no está en el plan|ya tocó/);
  assert.equal(r.aplicar, undefined, 'caducado: sin acción de aplicar');
  assert.deepEqual(llamadaDe(r.descartar), { '@call': 'descartarCambio', args: { id: b.proposalId } });

  const elementos = f.store.getPlan(planId)!.elementos.map(e => e.titulo);
  await assert.rejects(() => f.call('aplicar-propuesta', { id: b.proposalId }), /ya no encaja/);
  assert.deepEqual(f.store.getPlan(planId)!.elementos.map(e => e.titulo), elementos, 'el plan no se toca');
  const retirado = raiz(await f.superficie('CambioDelPlan', b.proposalId));
  assert.equal(retirado.estado, 'caducado');
  assert.equal(retirado.descartar, undefined);

  // Descartar uno caducado, sin haberlo aplicado: también queda caducado, no «descartado por quien estudia».
  const c = await f.proponerCambio(planId, [{ op: 'add', tipo: 'tarea', titulo: 'Primero', index: 0 }], 'Al principio');
  const d = await f.proponerCambio(planId, [{ op: 'add', tipo: 'tarea', titulo: 'Después' }], 'Al final');
  await f.call('aplicar-propuesta', { id: d.proposalId });
  assert.match(String(raiz(await f.superficie('CambioDelPlan', c.proposalId)).caducado), /posición/);
  await f.call('rechazar-propuesta', { id: c.proposalId });
  assert.equal(raiz(await f.superficie('CambioDelPlan', c.proposalId)).estado, 'caducado');
});

test('lo que no es un registro del tutor no tiene superficie: id desconocido, plan manual, componente ajeno', async t => {
  const f = await fixture(t);
  assert.equal(await f.superficie('PropuestaDePlan', 'no-existe'), null);
  assert.equal(await f.superficie('CambioDelPlan', 'no-existe'), null);
  const manual = await f.call<{ id: string }>('crear-plan', { goal: 'Mío' });
  assert.equal(await f.superficie('PropuestaDePlan', manual.id), null);
  await assert.rejects(() => f.call('superficie', { componente: 'Pregunta', id: 'x' }), /no es una superficie de Estudio/);
  await assert.rejects(() => f.call('superficie', { componente: 'CambioDelPlan', id: 'x', otro: 1 }), /not allowed/);
});

test('un resultado rechazado o sin id no remite a ningún registro; una conversación antigua con proposalId en el plan, a su cambio', () => {
  assert.equal(registroDeHerramienta('estudio_proponer_plan', { ok: false }), undefined);
  assert.equal(registroDeHerramienta('estudio_proponer_plan', null), undefined);
  assert.equal(registroDeHerramienta('estudio_estado', { planId: 'p' }), undefined);
  assert.deepEqual(registroDeHerramienta('estudio_proponer_plan', { ok: true, proposalId: 'prop_1' }), { componente: 'CambioDelPlan', id: 'prop_1' });
});
