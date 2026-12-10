/**
 * Sustituir un hecho confirmado (ticket 22): un hecho nuevo, con su propia cita verificada, declara que sustituye a otro y se
 * confirma por el mismo Borrador. El anterior no se edita ni se borra; la relación se escribe como `supersedes` y se lee en el grafo.
 */
import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import childProcess from 'node:child_process';
import { createDocumentService, documentConfig } from '../src/estudio/documents/incorporar.ts';
import { modeloGrafo } from '../src/estudio/grafo/modelo.ts';
import { createGrafoService } from '../src/estudio/grafo/servicio.ts';
import { renderRecord } from '../src/estudio/kb/records.ts';
import { createKbService } from '../src/estudio/kb/service.ts';
import { ORIGINAL_SHA, tempAlmacen } from './estudio-documents-fixtures.ts';
import { fakeKbol, tempKb } from './estudio-kb-fixtures.ts';
import { tempStore } from './estudio-study-fixtures.ts';

const AT = '2026-11-11T11:00:00.000Z';
const FACT = { documentId: 'd1', page: 1, quote: 'road networks is hard', afirmacion: 'Predecir el tráfico en redes viales es difícil.' };
const OTRO = { ...FACT, afirmacion: 'Predecir el tráfico es difícil por la dependencia espaciotemporal.' };

async function setup(t: TestContext) {
  fakeKbol(t);
  const { almacen, estructuraSha } = tempAlmacen(t);
  const store = tempStore(t);
  store.saveDocument({
    id: 'd1', revision: 1, title: 'ModeloA paper', path: 'C:/p.pdf', status: 'listo', error: null, startedAt: '2026-11-11T10:00:00.000Z', finishedAt: '2026-11-11T10:02:00.000Z',
    original: { sha256: ORIGINAL_SHA, bytes: 22 }, doclingSha256: null, estructuraSha256: estructuraSha, paginas: 2, contraste: { recuerdo: 0.99, respaldo: 0.99, paginasSinTexto: [] }, revisar: [], areaId: null,
  }, null);
  const documents = createDocumentService(store, { config: { ...documentConfig({} as NodeJS.ProcessEnv), almacen }, now: () => AT, newId: () => 'x', signal: new AbortController().signal, onChange: () => {} });
  const repo = await tempKb(t);
  const kb = createKbService(store, repo, documents, () => AT);
  const log = () => childProcess.execFileSync('git', ['log', '--format=%B%x00'], { cwd: repo.config.kbDir, encoding: 'utf8' }).split('\0').map(m => m.trim()).filter(Boolean);
  /** Captura y confirma un hecho; devuelve su id. */
  const confirmado = async (input: Record<string, unknown> = FACT, origin: 'estudiante' | 'tutor' = 'estudiante') => {
    const draft = await kb.captureFact(input, origin);
    await kb.confirm({ draftIds: [draft.id] });
    return draft.records[0]!.record.id;
  };
  return { store, repo, kb, log, confirmado };
}

const supersedes = (draft: { records: { record: unknown }[] }) => (draft.records[0]!.record as { supersedes?: string[] }).supersedes;

test('un hecho confirmado se sustituye por otro con su propia cita: queda escrito, el anterior intacto, y el grafo lo lee', async t => {
  const f = await setup(t);
  const viejo = await f.confirmado();
  const antes = f.repo.get(viejo)!;
  const draft = await f.kb.captureFact({ ...OTRO, sustituyeA: [viejo] }, 'estudiante');
  assert.deepEqual(supersedes(draft), [viejo]);
  await f.kb.confirm({ draftIds: [draft.id] });
  const nuevo = draft.records[0]!.record.id;
  assert.deepEqual(f.repo.get(nuevo)!.header.supersedes, [viejo]);
  assert.deepEqual(f.repo.get(viejo), antes, 'un hecho confirmado no se edita nunca');
  const { nodos } = modeloGrafo(f.repo.list());
  const hechos = nodos.filter(n => n.tipo === 'hecho');
  assert.deepEqual(hechos.map(n => [n.id, n.anteriores]), [[nuevo, [viejo]]], 'el nuevo es el vigente y el anterior queda como anterior');
});

test('la Sustitución se registra en el commit, con el anterior y el nuevo', async t => {
  const f = await setup(t);
  const viejo = await f.confirmado();
  const draft = await f.kb.captureFact({ ...OTRO, sustituyeA: [viejo] }, 'estudiante');
  await f.kb.confirm({ draftIds: [draft.id] });
  const nuevo = draft.records[0]!.record.id;
  assert.match(f.log()[0]!, new RegExp(`Sustituye ${viejo} por ${nuevo}`));
  const sin = await f.kb.captureFact({ ...FACT, afirmacion: 'Un hecho sin relación.' }, 'estudiante');
  await f.kb.confirm({ draftIds: [sin.id] });
  assert.doesNotMatch(f.log()[0]!, /Sustituye/);
});

test('un hecho puede sustituir a varios anteriores (fusión), pero uno ya sustituido no puede tener otro sucesor', async t => {
  const f = await setup(t);
  const a = await f.confirmado();
  const b = await f.confirmado({ ...FACT, afirmacion: 'Un duplicado del primero.' });
  const fusion = await f.kb.captureFact({ ...OTRO, sustituyeA: [a, b] }, 'estudiante');
  await f.kb.confirm({ draftIds: [fusion.id] });
  assert.deepEqual(f.repo.get(fusion.records[0]!.record.id)!.header.supersedes, [a, b]);
  await assert.rejects(f.kb.captureFact({ ...OTRO, afirmacion: 'Otra versión.', sustituyeA: [a] }, 'estudiante'), /ya tiene sucesor/);
});

test('se rechaza sustituir lo que no existe, lo no confirmado y lo que no es un hecho; no queda ningún borrador', async t => {
  const f = await setup(t);
  await assert.rejects(f.kb.captureFact({ ...OTRO, sustituyeA: ['FACT-nope'] }, 'estudiante'), /no existe/);
  const pendiente = await f.kb.captureFact({ ...FACT, entidades: [{ nombre: 'AlphaSet', clase_entidad: 'dataset' }] }, 'estudiante');
  await assert.rejects(f.kb.captureFact({ ...OTRO, sustituyeA: [pendiente.records[0]!.record.id] }, 'estudiante'), /no está confirmado/);
  await f.kb.confirm({ draftIds: [pendiente.id] });
  const entidad = pendiente.records.find(x => x.record.type === 'entity')!.record.id;
  const fuente = pendiente.records.find(x => x.record.type === 'source')!.record.id;
  await assert.rejects(f.kb.captureFact({ ...OTRO, sustituyeA: [entidad] }, 'estudiante'), /solo se sustituye un hecho/);
  await assert.rejects(f.kb.captureFact({ ...OTRO, sustituyeA: [fuente] }, 'estudiante'), /solo se sustituye un hecho/);
  assert.deepEqual(f.kb.drafts(), []);
});

test('un sucesor pendiente cuenta: no se abre una segunda sustitución del mismo hecho, y se puede de nuevo al descartar la primera', async t => {
  const f = await setup(t);
  const viejo = await f.confirmado();
  const primera = await f.kb.captureFact({ ...OTRO, sustituyeA: [viejo] }, 'estudiante');
  await assert.rejects(f.kb.captureFact({ ...OTRO, afirmacion: 'Otra.', sustituyeA: [viejo] }, 'tutor'), /ya tiene sucesor/);
  await f.kb.discard({ draftId: primera.id });
  const segunda = await f.kb.captureFact({ ...OTRO, afirmacion: 'Otra.', sustituyeA: [viejo] }, 'tutor');
  assert.equal(segunda.status, 'pendiente');
});

test('el sustituto necesita su propia cita verificada', async t => {
  const f = await setup(t);
  const viejo = await f.confirmado();
  await assert.rejects(f.kb.captureFact({ ...OTRO, page: 2, sustituyeA: [viejo] }, 'estudiante'), /no se verifica/);
  const { quote: _quote, ...sinCita } = OTRO;
  assert.throws(() => f.kb.captureFact({ ...sinCita, sustituyeA: [viejo] }, 'estudiante'), /quote/);
  assert.deepEqual(f.kb.drafts(), []);
});

test('al confirmar se vuelve a comprobar: otro sucesor confirmado entre medias bloquea el borrador', async t => {
  const f = await setup(t);
  const viejo = await f.confirmado();
  const draft = await f.kb.captureFact({ ...OTRO, sustituyeA: [viejo] }, 'estudiante');
  // Un sucesor que otra vía (el repositorio a mano) escribió después de crear el borrador.
  const otro = await f.confirmado({ ...FACT, afirmacion: 'Ajeno.' });
  const header = f.repo.get(otro)!;
  await f.repo.commit([{ path: header.path, text: renderRecord({ ...header.header, supersedes: [viejo] } as never, header.body) }], 'a mano');
  await assert.rejects(f.kb.confirm({ draftIds: [draft.id] }), /ya tiene sucesor/);
});

test('una entidad no admite supersedes (KBOL no lo declara en ella) y un ciclo se rechaza al confirmar', async t => {
  const f = await setup(t);
  const viejo = await f.confirmado();
  const conEntidad = await f.kb.captureFact({ ...OTRO, entidades: [{ nombre: 'AlphaSet', clase_entidad: 'dataset' }] }, 'estudiante');
  const entidad = conEntidad.records.find(x => x.record.type === 'entity')!;
  f.store.saveDraft({ ...conEntidad, revision: conEntidad.revision + 1, records: conEntidad.records.map(x => (x === entidad ? { ...x, record: { ...x.record, supersedes: [viejo] } as never } : x)) }, conEntidad.revision);
  await assert.rejects(f.kb.confirm({ draftIds: [conEntidad.id] }), /solo un hecho puede sustituir/);

  // Dos hechos del mismo lote que se sustituyen entre sí: la comprobación de seguridad, que no se espera en uso normal.
  const x = await f.kb.captureFact({ ...OTRO, afirmacion: 'X.' }, 'estudiante');
  const y = await f.kb.captureFact({ ...OTRO, afirmacion: 'Y.' }, 'estudiante');
  const idX = x.records[0]!.record.id, idY = y.records[0]!.record.id;
  const con = (d: typeof x, otro: string) => f.store.saveDraft({ ...d, revision: d.revision + 1, records: d.records.map((r, i) => (i === 0 ? { ...r, record: { ...r.record, supersedes: [otro] } as never } : r)) }, d.revision);
  con(x, idY); con(y, idX);
  await assert.rejects(f.kb.confirm({ draftIds: [x.id, y.id] }), /ciclo/);
});

test('una referencia de sustitución colgante bloquea la confirmación', async t => {
  const f = await setup(t);
  const draft = await f.kb.captureFact(FACT, 'estudiante');
  f.store.saveDraft({ ...draft, revision: draft.revision + 1, records: draft.records.map((r, i) => (i === 0 ? { ...r, record: { ...r.record, supersedes: ['FACT-fantasma'] } as never } : r)) }, draft.revision);
  await assert.rejects(f.kb.confirm({ draftIds: [draft.id] }), /ya no existe/);
});

test('la fecha de una Sustitución sale del commit que la escribió; una sustitución a mano, sin mensaje, no tiene fecha', async t => {
  const f = await setup(t);
  const viejo = await f.confirmado();
  assert.equal(f.repo.sustituciones().size, 0);
  const draft = await f.kb.captureFact({ ...OTRO, sustituyeA: [viejo] }, 'estudiante');
  await f.kb.confirm({ draftIds: [draft.id] });
  const fechas = f.repo.sustituciones();
  assert.deepEqual([...fechas.keys()], [viejo]);
  assert.match(fechas.get(viejo)!, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/);
  // El grafo lo dice con esa fecha, y un hecho confirmado después sin Sustitución no entra en el mapa.
  const otro = await f.kb.captureFact({ ...FACT, afirmacion: 'Un hecho sin relación.' }, 'estudiante');
  await f.kb.confirm({ draftIds: [otro.id] });
  assert.deepEqual([...f.repo.sustituciones().keys()], [viejo]);
  const sustituido = createGrafoService({
    registros: () => f.repo.list(), sustituciones: () => f.repo.sustituciones(), now: () => AT, timeZone: 'Europe/Madrid',
    store: { listUnits: () => [], listDocuments: () => [], listNacimientos: () => [], listTasks: () => [], listAttempts: () => [], getExposures: () => null, getHechos: () => null },
  }).nodo(draft.records[0]!.record.id)!;
  assert.deepEqual(sustituido.anteriores.map(a => [a.id, a.sustituidoEl]), [[viejo, fechas.get(viejo)]]);
});
