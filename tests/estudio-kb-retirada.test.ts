/**
 * Retirar un registro (ticket 24): borrarlo de la base con un commit propio, y solo si nada lo cita. Se retira también su Nacimiento;
 * las tareas e Intentos que lo declaraban no se tocan. Con el KBOL falso, que solo sustituye a `uv`; git corre de verdad.
 */
import assert from 'node:assert/strict';
import childProcess from 'node:child_process';
import { test, type TestContext } from 'node:test';
import { createDocumentService, documentConfig } from '../src/estudio/documents/incorporar.ts';
import { createKbService } from '../src/estudio/kb/service.ts';
import { ORIGINAL_SHA, tempAlmacen } from './estudio-documents-fixtures.ts';
import { fakeKbol, tempKb } from './estudio-kb-fixtures.ts';
import { frozen, task } from './estudio-practice-fixtures.ts';
import type { StudyStore } from '../src/estudio/study/store.ts';
import { tempStore, unit } from './estudio-study-fixtures.ts';

const AT = '2026-11-11T11:00:00.000Z';
const FACT = { documentId: 'd1', page: 1, quote: 'road networks is hard', afirmacion: 'Predecir el tráfico en redes viales es difícil.' };
const OTRO = { ...FACT, afirmacion: 'Predecir el tráfico es difícil por la dependencia espaciotemporal.' };

async function setup(t: TestContext, conStore: (store: StudyStore) => StudyStore = x => x) {
  fakeKbol(t);
  const { almacen, estructuraSha } = tempAlmacen(t);
  const store = tempStore(t);
  store.saveDocument({
    id: 'd1', revision: 1, title: 'ModeloA paper', path: 'C:/p.pdf', status: 'listo', error: null, startedAt: '2026-11-11T10:00:00.000Z', finishedAt: '2026-11-11T10:02:00.000Z',
    original: { sha256: ORIGINAL_SHA, bytes: 22 }, doclingSha256: null, estructuraSha256: estructuraSha, paginas: 2, contraste: { recuerdo: 0.99, respaldo: 0.99, paginasSinTexto: [] }, revisar: [], areaId: null,
  }, null);
  const documents = createDocumentService(store, { config: { ...documentConfig({} as NodeJS.ProcessEnv), almacen }, now: () => AT, newId: () => 'x', signal: new AbortController().signal, onChange: () => {} });
  const repo = await tempKb(t);
  const kb = createKbService(conStore(store), repo, documents, () => AT);
  const log = () => childProcess.execFileSync('git', ['log', '--format=%B%x00'], { cwd: repo.config.kbDir, encoding: 'utf8' }).split('\0').map(m => m.trim()).filter(Boolean);
  /** Confirma un hecho (con el nacimiento que se pida) y devuelve su id. */
  const hecho = async (input: Record<string, unknown> = FACT, contexto?: Parameters<typeof kb.captureFact>[2]) => {
    const draft = await kb.captureFact(input, 'estudiante', contexto);
    await kb.confirm({ draftIds: [draft.id] });
    return draft.records[0]!.record.id;
  };
  const sintesis = async (dependencias: string[], titulo = 'Una síntesis') => {
    const draft = await kb.addSynthesis({ titulo, texto: 'Lo que entiendo de ello.', dependencias }, 'estudiante');
    await kb.confirm({ draftIds: [draft.id] });
    return draft.records[0]!.record.id;
  };
  return { store, repo, kb, log, hecho, sintesis };
}

test('un registro que nada cita se retira: el fichero desaparece, con un commit propio que dice qué se retiró', async t => {
  const f = await setup(t);
  const id = await f.hecho();
  const otro = await f.hecho({ ...OTRO });
  const antes = f.log().length;
  const { commit } = await f.kb.retire({ id });
  assert.equal(f.repo.get(id), null);
  assert.ok(f.repo.get(otro), 'solo se retira el pedido');
  assert.equal(f.log().length, antes + 1);
  assert.match(f.log()[0]!, new RegExp(`^Retira el hecho ${id}`));
  assert.match(f.log()[0]!, /Predecir el tráfico en redes viales es difícil/);
  assert.equal(childProcess.execFileSync('git', ['rev-parse', 'HEAD'], { cwd: f.repo.config.kbDir, encoding: 'utf8' }).trim(), commit);
  assert.equal(childProcess.execFileSync('git', ['status', '--porcelain'], { cwd: f.repo.config.kbDir, encoding: 'utf8' }).trim(), '', 'el árbol queda limpio');
  // Git conserva lo retirado: se recupera del commit anterior.
  const path = `kb/hechos/${id}.md`;
  assert.match(childProcess.execFileSync('git', ['show', `HEAD~1:${path}`], { cwd: f.repo.config.kbDir, encoding: 'utf8' }), /Predecir el tráfico/);
});

test('con dependientes la Retirada se rechaza y se listan: registros que lo citan y Borradores pendientes; nada cambia', async t => {
  const f = await setup(t);
  const id = await f.hecho({ ...FACT, entidades: [{ nombre: 'AlphaSet', clase_entidad: 'dataset' }] });
  const entidad = f.repo.get(id)!.header.affects as string[];
  assert.equal(entidad.length, 1);
  const syn = await f.sintesis([id], 'Resumen de tráfico');
  const pendiente = await f.kb.addSynthesis({ titulo: 'Borrador de tráfico', texto: 'Aún sin confirmar.', dependencias: [id] }, 'tutor');
  const antes = f.log();

  const d = f.kb.dependents({ id });
  assert.deepEqual(d.registro, { id, tipo: 'hecho', titulo: FACT.afirmacion });
  assert.deepEqual(d.registros, [{ id: syn, tipo: 'sintesis', titulo: 'Resumen de tráfico' }]);
  assert.deepEqual(d.borradores, [{ id: pendiente.id, resumen: 'Borrador de tráfico' }]);
  assert.equal(d.retirable, false);

  await assert.rejects(f.kb.retire({ id }), (e: Error) => /cita/.test(e.message) && e.message.includes(syn) && e.message.includes('Borrador de tráfico'));
  assert.ok(f.repo.get(id), 'el registro sigue en la base');
  assert.deepEqual(f.log(), antes, 'no hay commit');

  // Una entidad la citan los hechos que la afectan.
  await assert.rejects(f.kb.retire({ id: entidad[0]! }), (e: Error) => e.message.includes(id));
});

test('al resolver los dependientes (retirar el registro que cita, descartar el Borrador) la Retirada se permite', async t => {
  const f = await setup(t);
  const id = await f.hecho();
  const syn = await f.sintesis([id]);
  const pendiente = await f.kb.addSynthesis({ titulo: 'Otra', texto: 'Texto.', dependencias: [id] }, 'estudiante');
  assert.equal(f.kb.dependents({ id }).retirable, false);
  await f.kb.discard({ draftId: pendiente.id });
  assert.deepEqual(f.kb.dependents({ id }).borradores, []);
  await assert.rejects(f.kb.retire({ id }), /cita/);
  await f.kb.retire({ id: syn });
  assert.equal(f.kb.dependents({ id }).retirable, true);
  await f.kb.retire({ id });
  assert.equal(f.repo.get(id), null);
});

test('un hecho que otro sustituye lo cita ese otro: no se retira el anterior, sí el sucesor (el anterior vuelve a ser el vigente)', async t => {
  const f = await setup(t);
  const viejo = await f.hecho();
  const draft = await f.kb.captureFact({ ...OTRO, sustituyeA: [viejo] }, 'estudiante');
  await f.kb.confirm({ draftIds: [draft.id] });
  const nuevo = draft.records[0]!.record.id;
  await assert.rejects(f.kb.retire({ id: viejo }), (e: Error) => e.message.includes(nuevo));
  await f.kb.retire({ id: nuevo });
  assert.equal(f.repo.get(nuevo), null);
  assert.ok(f.repo.get(viejo));
});

test('solo se retiran hechos, entidades, preguntas y síntesis que existen', async t => {
  const f = await setup(t);
  const draft = await f.kb.captureFact(FACT, 'estudiante');
  await f.kb.confirm({ draftIds: [draft.id] });
  const hechoId = draft.records[0]!.record.id;
  const fuente = draft.records.find(x => x.record.type === 'source')!.record.id;
  await assert.rejects(f.kb.retire({ id: fuente }), /fuente/);
  await assert.rejects(f.kb.retire({ id: f.repo.owner().persona }), /persona/);
  await assert.rejects(f.kb.retire({ id: 'FACT-nope' }), /no existe/);
  assert.throws(() => f.kb.dependents({ id: 'FACT-nope' }), /no existe/);
  assert.throws(() => f.kb.retire({ id: hechoId, otro: 1 }), /not allowed/);
  const pregunta = await f.kb.addQuestion({ titulo: '¿Y si…?', texto: 'Una duda.', subtipo: 'incognita', condicionCierre: 'Cuando lo sepa.', afectaA: [hechoId] }, 'estudiante');
  await f.kb.confirm({ draftIds: [pregunta.id] });
  await assert.rejects(f.kb.retire({ id: hechoId }), (e: Error) => e.message.includes(pregunta.records[0]!.record.id));
  await f.kb.retire({ id: pregunta.records[0]!.record.id });
});

test('se retira también su Nacimiento y solo el suyo', async t => {
  const f = await setup(t);
  const id = await f.hecho(FACT, { unidadId: 'u1', chatId: 'c1' });
  const otro = await f.hecho(OTRO, { unidadId: 'u1' });
  assert.ok(f.store.getNacimiento(id));
  await f.kb.retire({ id });
  assert.equal(f.store.getNacimiento(id), null);
  assert.deepEqual(f.store.listNacimientos().map(n => n.id), [otro]);
});

test('si el Nacimiento no se puede mover a la papelera la Retirada ya hecha se da por buena: el registro no vuelve y el resultado se devuelve', async t => {
  const f = await setup(t, store => ({ ...store, trashNacimiento: () => { throw new Error('papelera no disponible'); } }));
  const id = await f.hecho(FACT, { unidadId: 'u1' });
  const r = await f.kb.retire({ id });
  assert.equal(f.repo.get(id), null);
  assert.match(f.log()[0]!, new RegExp(`^Retira el hecho ${id}`));
  assert.equal(r.commit, childProcess.execFileSync('git', ['rev-parse', 'HEAD'], { cwd: f.repo.config.kbDir, encoding: 'utf8' }).trim());
  assert.ok(f.store.getNacimiento(id), 'el Nacimiento queda huérfano, sin efecto: nada lo lee sin su registro');
});

test('las tareas e Intentos que declaraban el registro no se tocan y vuelven señalados; no bloquean la Retirada', async t => {
  const f = await setup(t);
  const id = await f.hecho();
  const otro = await f.hecho(OTRO);
  f.store.saveUnit(unit({ id: 'u1' }), null);
  f.store.saveTask(task({ id: 't1', unitId: 'u1', registros: [id, otro] }), null);
  f.store.saveTask(task({ id: 't2', unitId: 'u1', registros: [otro] }), null);
  f.store.saveAttempt(frozen('Respuesta.', { id: 'a1', unitId: 'u1', taskId: 't1' }), null);
  const antes = { tareas: f.store.listTasks(), intentos: f.store.listAttempts() };

  assert.deepEqual(f.kb.dependents({ id }).tareas, [{ id: 't1', unidadId: 'u1' }]);
  assert.equal(f.kb.dependents({ id }).retirable, true);
  const r = await f.kb.retire({ id });
  assert.deepEqual(r.tareas, [{ id: 't1', unidadId: 'u1' }]);
  assert.deepEqual({ tareas: f.store.listTasks(), intentos: f.store.listAttempts() }, antes, 'ni la tarea ni el Intento cambian');
  assert.deepEqual(f.store.getTask('t1')!.registros, [id, otro], 'la id retirada sigue en la tarea');
});

