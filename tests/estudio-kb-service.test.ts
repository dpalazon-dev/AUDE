import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import childProcess from 'node:child_process';
import { createDocumentService, documentConfig } from '../src/estudio/documents/incorporar.ts';
import { escapeBody, quoteContext } from '../src/estudio/kb/builder.ts';
import { createKbSearch } from '../src/estudio/kb/corpus.ts';
import { createKbService } from '../src/estudio/kb/service.ts';
import { openStudyStore } from '../src/estudio/study/store.ts';
import { StudyError } from '../src/estudio/study/types.ts';
import { ORIGINAL_SHA, tempAlmacen } from './estudio-documents-fixtures.ts';
import { fakeKbol, tempKb } from './estudio-kb-fixtures.ts';
import { tempStore } from './estudio-study-fixtures.ts';

async function setup(t: TestContext) {
  fakeKbol(t);
  const { almacen, estructuraSha } = tempAlmacen(t);
  const store = tempStore(t);
  store.saveDocument({
    id: 'd1', revision: 1, title: 'ModeloA paper', path: 'C:/p.pdf', status: 'listo', error: null, startedAt: '2026-11-11T10:00:00.000Z', finishedAt: '2026-11-11T10:02:00.000Z',
    original: { sha256: ORIGINAL_SHA, bytes: 22 }, doclingSha256: null, estructuraSha256: estructuraSha, paginas: 2, contraste: { recuerdo: 0.99, respaldo: 0.99, paginasSinTexto: [] }, revisar: [], areaId: null,
  }, null);
  const documents = createDocumentService(store, { config: { ...documentConfig({} as NodeJS.ProcessEnv), almacen }, now: () => '2026-11-11T11:00:00.000Z', newId: () => 'x', signal: new AbortController().signal, onChange: () => {} });
  const repo = await tempKb(t);
  const kb = createKbService(store, repo, documents, () => '2026-11-11T11:00:00.000Z');
  const log = () => childProcess.execFileSync('git', ['log', '--format=%s'], { cwd: repo.config.kbDir, encoding: 'utf8' }).trim().split('\n');
  return { store, repo, kb, log };
}

const FACT = { documentId: 'd1', page: 1, quote: 'road networks is hard', afirmacion: 'Predecir el tráfico en redes viales es difícil.' };

test('discard waits for a confirmation already committing the same draft', async t => {
  const f = await setup(t);
  const draft = await f.kb.captureFact(FACT, 'estudiante');
  const commits = f.log().length;
  const commit = f.repo.commit.bind(f.repo);
  let start!: () => void, resume!: () => void;
  const started = new Promise<void>(resolve => { start = resolve; });
  const resumed = new Promise<void>(resolve => { resume = resolve; });
  t.mock.method(f.repo, 'commit', async (...args: Parameters<typeof commit>) => {
    start();
    await resumed;
    return commit(...args);
  });
  const confirming = f.kb.confirm({ draftIds: [draft.id] });
  await started;
  const discarding = Promise.allSettled([f.kb.discard({ draftId: draft.id })]);
  resume();
  const sha = await confirming;
  const [result] = await discarding;
  assert.equal(result.status, 'rejected');
  assert.match(String(result.reason), /ya se confirmó/);
  const saved = openStudyStore(f.store.root).getDraft(draft.id)!;
  assert.deepEqual([saved.status, saved.commit], ['confirmado', sha]);
  assert.equal(f.log().length, commits + 1);
  assert.ok(f.repo.get(draft.records[0]!.record.id));
});

test('confirmation queued behind discard leaves the fact out of Git', async t => {
  const f = await setup(t);
  const draft = await f.kb.captureFact(FACT, 'estudiante');
  const commits = f.log().length;
  const discarding = f.kb.discard({ draftId: draft.id });
  const confirming = f.kb.confirm({ draftIds: [draft.id] });
  await Promise.all([discarding, assert.rejects(confirming, /no está pendiente/)]);
  const saved = openStudyStore(f.store.root).getDraft(draft.id)!;
  assert.deepEqual([saved.status, saved.commit], ['descartado', null]);
  assert.equal(f.log().length, commits);
  assert.equal(f.repo.get(draft.records[0]!.record.id), null);
});

test('registering a paper commits its two source records once', async t => {
  const f = await setup(t);
  const first = await f.kb.registerDocument({ documentId: 'd1' });
  const again = await f.kb.registerDocument({ documentId: 'd1' });
  assert.deepEqual(again, first);
  assert.equal(f.repo.get(first.derivada!)?.header.derived_from instanceof Array, true);
  assert.equal(f.log().filter(m => m.startsWith('Registra el documento')).length, 1);
});

test('capturing a fact verifies the quote and leaves one draft with the fact, the paper sources and new entities; nothing is committed', async t => {
  const f = await setup(t);
  const draft = await f.kb.captureFact({ ...FACT, entidades: [{ nombre: 'AlphaSet', clase_entidad: 'dataset', alias: ['Alpha Set Benchmark'] }] }, 'tutor');
  assert.equal(draft.status, 'pendiente');
  assert.deepEqual(draft.records.map(x => x.record.type), ['fact', 'source', 'source', 'entity']);
  const [hecho, , , ent] = draft.records;
  assert.equal(f.log().some(m => m.startsWith('Registra el documento')), false, 'the tutor commits nothing');
  assert.equal(hecho!.record.type, 'fact');
  assert.equal((hecho!.record as { sources: { anchor: string }[] }).sources[0]!.anchor, 'pdf-v1:p=1');
  assert.equal(ent!.record.type, 'entity');
  assert.deepEqual((hecho!.record as { affects: string[] }).affects, [ent!.record.id]);
  assert.equal(f.repo.get(hecho!.record.id), null, 'nothing is written before confirmation');
});

test('a quote that does not verify blocks the fact', async t => {
  const f = await setup(t);
  await assert.rejects(f.kb.captureFact({ ...FACT, page: 2 }, 'estudiante'), /no se verifica/);
  assert.deepEqual(f.kb.drafts(), []);
});

test('an entity named again by an alias, case or accents is reused, not duplicated', async t => {
  const f = await setup(t);
  const first = await f.kb.captureFact({ ...FACT, entidades: [{ nombre: 'Predicción de tráfico', clase_entidad: 'tarea', alias: ['Traffic forecasting'] }] }, 'estudiante');
  const entityId = first.records.find(x => x.record.type === 'entity')!.record.id;
  const second = await f.kb.captureFact({ ...FACT, entidades: [{ nombre: 'TRAFFIC FORECASTING', clase_entidad: 'tarea' }, { nombre: 'prediccion de trafico', clase_entidad: 'tarea' }] }, 'tutor');
  assert.equal(second.records.length, 1);
  assert.deepEqual((second.records[0]!.record as { affects: string[] }).affects, [entityId]);
});

test('a class outside the historical six is accepted, normalized, reaches KBOL and is found by search', async t => {
  const f = await setup(t);
  const draft = await f.kb.captureFact({ ...FACT, entidades: [{ nombre: 'Consenso Raft', clase_entidad: '  Protocolo de Consenso ' }] }, 'estudiante');
  const entity = draft.records.find(x => x.record.type === 'entity')!.record as { id: string; entity_class: string };
  assert.equal(entity.entity_class, 'protocolo de consenso');
  await f.kb.confirm({ draftIds: [draft.id] });
  assert.equal(f.repo.get(entity.id)!.header.entity_class, 'protocolo de consenso');
  const search = createKbSearch({ records: () => f.repo.list(), documents: () => [], almacen: tempAlmacen(t).almacen });
  assert.equal(search.search('protocolo consenso').hits.some(h => h.id === entity.id), true);
});

test('a class of exactly 100 characters is accepted and normalized; one of 101 is refused naming the field', async t => {
  const f = await setup(t);
  const draft = await f.kb.captureFact({ ...FACT, entidades: [{ nombre: 'Clase larga', clase_entidad: 'A'.repeat(100) }] }, 'estudiante');
  assert.equal((draft.records.find(x => x.record.type === 'entity')!.record as { entity_class: string }).entity_class, 'a'.repeat(100));
  await assert.rejects(
    f.kb.captureFact({ ...FACT, entidades: [{ nombre: 'Clase demasiado larga', clase_entidad: 'a'.repeat(101) }] }, 'estudiante'),
    (e: unknown) => e instanceof StudyError && e.code === 'INVALID_INPUT' && e.message.includes('entidades[0].clase_entidad') && e.message.includes('100'),
  );
});

test('an entity without a class is born concepto; a blank class counts as none', async t => {
  const f = await setup(t);
  await f.kb.captureFact({ ...FACT, entidades: [{ nombre: 'Latencia' }, { nombre: 'Jitter', clase_entidad: '  ' }] }, 'estudiante');
  assert.deepEqual(f.kb.entities().map(e => [e.nombre, e.clase]), [['Latencia', 'concepto'], ['Jitter', 'concepto']]);
});

test('the same class written with another case or accents is the same class, so it is no conflict for a known name', async t => {
  const f = await setup(t);
  await f.kb.captureFact({ ...FACT, entidades: [{ nombre: 'Raft', clase_entidad: 'Protocolo' }, { nombre: 'Paxos', clase_entidad: 'método' }] }, 'estudiante');
  assert.deepEqual(f.kb.entities().map(e => e.clase), ['protocolo', 'metodo']);
  const again = await f.kb.captureFact({ ...FACT, afirmacion: 'Otra afirmación distinta.', entidades: [{ nombre: 'raft', clase_entidad: 'PROTOCOLO' }, { nombre: 'paxos', clase_entidad: 'metodo' }] }, 'tutor');
  assert.equal(again.records.length, 1);
  assert.equal(f.kb.entities().length, 2);
});

test('confirming writes every record of the drafts in one commit; discarding writes nothing', async t => {
  const f = await setup(t);
  const a = await f.kb.captureFact({ ...FACT, entidades: [{ nombre: 'AlphaSet', clase_entidad: 'dataset' }] }, 'estudiante');
  const b = await f.kb.addSynthesis({ titulo: 'Nota de lectura', texto: 'El problema es difícil por el desequilibrio.', dependencias: [a.records[0]!.record.id] }, 'estudiante');
  const c = await f.kb.addQuestion({ titulo: '¿Comparable?', texto: 'Otro paper da otra cifra.', subtipo: 'discrepancia', condicionCierre: 'Comparar protocolos.', afectaA: [a.records[0]!.record.id] }, 'estudiante');
  await f.kb.discard({ draftId: c.id });
  const sha = await f.kb.confirm({ draftIds: [a.id, b.id] });
  assert.match(sha, /^[0-9a-f]{40}$/);
  for (const r of [...a.records, ...b.records]) assert.ok(f.repo.get(r.record.id), r.record.id);
  assert.equal(f.repo.get(c.records[0]!.record.id), null);
  assert.equal(f.log()[0], 'Confirma 2 registros de estudio');
  assert.deepEqual(f.kb.drafts(), []);
  await assert.rejects(f.kb.confirm({ draftIds: [a.id] }), /no está pendiente/);
});

test('una síntesis sin dependencias es válida', async t => {
  const f = await setup(t);
  const draft = await f.kb.addSynthesis({ titulo: 'T', texto: 'X', dependencias: [] }, 'estudiante');
  assert.equal(draft.records.length, 1);
  await f.kb.confirm({ draftIds: [draft.id] });
  assert.ok(f.repo.get(draft.records[0]!.record.id), 'la síntesis debe quedar escrita');
});

test('questions are owned by the learner\'s role and references must exist', async t => {
  const f = await setup(t);
  const q = await f.kb.addQuestion({ titulo: '¿Qué umbral?', texto: 'No dice el umbral.', subtipo: 'incognita', condicionCierre: 'Encontrarlo.' }, 'estudiante');
  assert.equal((q.records[0]!.record as { owner: string }).owner, f.repo.owner().rol);
  await assert.rejects(f.kb.addSynthesis({ titulo: 'x', texto: 'y', dependencias: ['FACT-nope'] }, 'estudiante'), /no existe/);
});

test('a year or a month becomes that period\'s first day with the matching precision, as KBOL requires', async t => {
  const f = await setup(t);
  const year = await f.kb.captureFact({ ...FACT, fecha: '2025' }, 'estudiante');
  const month = await f.kb.captureFact({ ...FACT, fecha: '2025-03' }, 'estudiante');
  const h = (d: typeof year) => d.records[0]!.record as { date: string; precision: string };
  assert.deepEqual([h(year).date, h(year).precision], ['2025-01-01', 'year']);
  assert.deepEqual([h(month).date, h(month).precision], ['2025-03-01', 'month']);
});

test('the citation hash is the original PDF\'s, which is what kbol citations compares with the source', async t => {
  const f = await setup(t);
  const draft = await f.kb.captureFact(FACT, 'estudiante');
  assert.equal((draft.records[0]!.record as { sources: { hash: string }[] }).sources[0]!.hash, ORIGINAL_SHA);
});

test('two confirmations of the same draft commit once and leave the records in place', async t => {
  const f = await setup(t);
  const a = await f.kb.captureFact({ ...FACT, entidades: [{ nombre: 'AlphaSet', clase_entidad: 'dataset' }] }, 'estudiante');
  const [first, second] = await Promise.allSettled([f.kb.confirm({ draftIds: [a.id] }), f.kb.confirm({ draftIds: [a.id] })]);
  assert.equal(first.status, 'fulfilled');
  assert.equal(second.status, 'rejected');
  assert.match(String((second as PromiseRejectedResult).reason), /no está pendiente/);
  for (const r of a.records) assert.ok(f.repo.get(r.record.id), r.record.id);
});

test('a draft that reuses records of another pending draft cannot be confirmed alone, nor the other discarded', async t => {
  const f = await setup(t);
  const a = await f.kb.captureFact({ ...FACT, entidades: [{ nombre: 'AlphaSet', clase_entidad: 'dataset' }] }, 'estudiante');
  const b = await f.kb.captureFact({ ...FACT, afirmacion: 'Otra afirmación.', entidades: [{ nombre: 'alphaset' }] }, 'tutor');
  assert.equal(b.records.length, 1, 'sources and entity come from the first draft');
  await assert.rejects(f.kb.confirm({ draftIds: [b.id] }), /confírmalos juntos/);
  await assert.rejects(f.kb.discard({ draftId: a.id }), /usa registros de este/);
  await f.kb.confirm({ draftIds: [a.id, b.id] });
  assert.ok(f.repo.get(b.records[0]!.record.id));
});

test('a question rests only on sources and facts, and a known name with another class is refused', async t => {
  const f = await setup(t);
  const a = await f.kb.captureFact({ ...FACT, entidades: [{ nombre: 'Transformer', clase_entidad: 'concepto' }] }, 'estudiante');
  const entityId = a.records.find(x => x.record.type === 'entity')!.record.id;
  await assert.rejects(f.kb.addQuestion({ titulo: 'x', texto: 'y', subtipo: 'incognita', condicionCierre: 'z', basadaEn: [entityId] }, 'estudiante'), /solo admite fuente o hecho/);
  await assert.rejects(f.kb.captureFact({ ...FACT, entidades: [{ nombre: 'transformer', clase_entidad: 'familia_modelo' }] }, 'estudiante'), /ya existe como concepto/);
  await assert.rejects(f.kb.captureFact({ ...FACT, entidades: [{ nombre: 'transformer', clase_entidad: 'Arquitectura' }] }, 'estudiante'), /ya existe como concepto/);
});

test('confirmation checks the quote again: a paper incorporated with another structure blocks it', async t => {
  const f = await setup(t);
  const a = await f.kb.captureFact(FACT, 'estudiante');
  const doc = f.store.getDocument('d1')!;
  f.store.saveDocument({ ...doc, revision: doc.revision + 1, estructuraSha256: 'f'.repeat(64) }, doc.revision);
  await assert.rejects(f.kb.confirm({ draftIds: [a.id] }), /ya no se puede comprobar/);
});

test('free text cannot open KBOL markup, and a quote keeps the form kbol citations compares', () => {
  assert.equal(escapeBody('<clause id="C1">\nver <fact ref="x">y</fact>'), '\\<clause id="C1">\nver \\<fact ref="x">y\\</fact>');
  assert.equal(quoteContext('detection of infor-\n  mation  flows\nin plants'), 'detection of information flows in plants');
});
