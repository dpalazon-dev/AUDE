import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createDocumentService, documentConfig } from '../src/estudio/documents/incorporar.ts';
import type { StudyDocument } from '../src/estudio/documents/types.ts';
import { createKbService } from '../src/estudio/kb/service.ts';
import type { KbFact, KbSourceDerived, KbSourceOriginal } from '../src/estudio/kb/types.ts';
import { ORIGINAL, ORIGINAL_SHA, estructura } from './estudio-documents-fixtures.ts';
import { fakeKbol, tempKb } from './estudio-kb-fixtures.ts';
import { tempStore } from './estudio-study-fixtures.ts';

/* Facts cited from a Word file, a spreadsheet, an HTML file or a PowerPoint file. A Word file, a sheet and an HTML file are cited by
 * lines of the Markdown their conversion produced: `lines-v1` with a `representation_id` naming that Markdown as a derived source, whose
 * quality says nobody compared it with the original. A PowerPoint file is cited by slide, as a page, against its structure. */

const sha = (bytes: Buffer | string) => createHash('sha256').update(bytes).digest('hex');
const MEMO = ['# Pump station memo', '', 'The station reports its flow every hour.', 'An alarm is raised when the flow drops below the', 'configured minimum for ten minutes.', '', '## Maintenance', '', 'Filters are replaced every quarter.'].join('\n') + '\n';
const QUOTE = 'an alarm is raised when the flow drops below the configured minimum';
const FACT = { documentId: 'w1', lines: { start: 4, end: 5 }, quote: QUOTE, afirmacion: 'Se avisa si el caudal baja del mínimo configurado durante diez minutos.' };

async function setup(t: TestContext, extension: 'docx' | 'xlsx' | 'html' | 'pptx' = 'docx') {
  fakeKbol(t);
  const almacen = fs.mkdtempSync(path.join(os.tmpdir(), 'estudio-almacen-kb-office-'));
  t.after(() => fs.rmSync(almacen, { recursive: true, force: true }));
  fs.mkdirSync(path.join(almacen, 'sha256'));
  const put = (bytes: Buffer | string) => { const b = Buffer.from(bytes); fs.writeFileSync(path.join(almacen, 'sha256', sha(b)), b); return sha(b); };
  const store = tempStore(t);
  const base: Omit<StudyDocument, 'original' | 'estructuraSha256' | 'paginas' | 'contraste'> = { id: 'w1', revision: 1, title: 'Pump memo', path: `C:/docs/memo.${extension}`, status: 'listo', error: null, startedAt: '2026-11-11T10:00:00.000Z', finishedAt: '2026-11-11T10:01:00.000Z', doclingSha256: null, revisar: [], areaId: null };
  let doc: StudyDocument;
  let estructuraSha: string | null = null;
  if (extension === 'pptx') {
    estructuraSha = put(JSON.stringify(estructura()));
    put(ORIGINAL);
    doc = { ...base, original: { sha256: ORIGINAL_SHA, bytes: ORIGINAL.length }, estructuraSha256: estructuraSha, paginas: 2, contraste: null };
  } else {
    const original = Buffer.from(`binary original of a ${extension} file`);
    put(original);
    doc = { ...base, original: { sha256: sha(original), bytes: original.length }, estructuraSha256: null, paginas: null, contraste: null, texto: { sha256: put(MEMO), markdown: true, lineas: 9 } };
  }
  store.saveDocument(doc, null);
  const documents = createDocumentService(store, { config: { ...documentConfig({} as NodeJS.ProcessEnv), almacen }, now: () => '2026-11-11T11:00:00.000Z', newId: () => 'x', signal: new AbortController().signal, onChange: () => {} });
  const repo = await tempKb(t);
  const kb = createKbService(store, repo, documents, () => '2026-11-11T11:00:00.000Z');
  return { store, repo, kb, almacen, doc, estructuraSha, put };
}

test('a fact cited from a Word file drafts the fact with an original source and the Markdown as a derived source nobody compared with the original', async t => {
  const f = await setup(t);
  const draft = await f.kb.captureFact(FACT, 'estudiante');
  assert.deepEqual(draft.records.map(x => x.record.type), ['fact', 'source', 'source']);
  const fact = draft.records[0]!.record as KbFact;
  const original = draft.records[1]!.record as KbSourceOriginal;
  const derived = draft.records[2]!.record as KbSourceDerived;
  assert.deepEqual(fact.sources, [{ id: 's1', resource: original.id, representation_id: derived.id, hash: f.doc.original!.sha256, anchor: 'lines-v1:4-5', context: QUOTE }]);
  assert.deepEqual(fact.based_on, [original.id]);
  assert.deepEqual([original.subtype, original.format, original.sha256], ['original', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', f.doc.original!.sha256]);
  assert.match(original.description, /Word/);
  assert.deepEqual([derived.subtype, derived.format, derived.sha256, derived.location, derived.derived_from], ['derived', 'text/markdown', sha(MEMO), `store:sha256/${sha(MEMO)}`, [original.id]]);
  assert.deepEqual(derived.quality, { fidelity_to_original: 'not_evaluated', reading_order: 'not_evaluated' });
  assert.match(derived.description, /Markdown/);
  assert.match(draft.records[0]!.body, /`lines-v1:4-5`: «an alarm/);
});

test('a spreadsheet and an HTML file are registered the same way, each with the format of its original', async t => {
  const sheet = await setup(t, 'xlsx');
  const sources = await sheet.kb.registerDocument({ documentId: 'w1' });
  assert.equal(sheet.repo.get(sources.original)!.header.format, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  assert.equal(sheet.repo.get(sources.derivada!)!.header.format, 'text/markdown');
  const html = await setup(t, 'html');
  const registered = await html.kb.registerDocument({ documentId: 'w1' });
  assert.equal(html.repo.get(registered.original)!.header.format, 'text/html');
  assert.deepEqual(html.repo.get(registered.derivada!)!.header.quality, { fidelity_to_original: 'not_evaluated', reading_order: 'not_evaluated' });
  assert.deepEqual(await html.kb.registerDocument({ documentId: 'w1' }), registered, 'registered once');
});

test('confirming writes the fact with both sources, and checks the quote against the conversion again', async t => {
  const f = await setup(t);
  const draft = await f.kb.captureFact(FACT, 'tutor');
  await f.kb.confirm({ draftIds: [draft.id] });
  const stored = f.repo.get(draft.records[0]!.record.id)!;
  const source = (stored.header.sources as { anchor: string; representation_id: string }[])[0]!;
  assert.equal(source.anchor, 'lines-v1:4-5');
  assert.ok(f.repo.get(source.representation_id), 'the Markdown source is committed with the fact');

  const second = await f.kb.captureFact({ ...FACT, lines: { start: 9 }, quote: 'Filters are replaced every quarter', afirmacion: 'Los filtros se cambian cada trimestre.' }, 'estudiante');
  assert.deepEqual(second.records.map(x => x.record.type), ['fact'], 'the sources already exist');
  fs.writeFileSync(path.join(f.almacen, 'sha256', sha(MEMO)), MEMO.replace('quarter', 'month'));
  await assert.rejects(f.kb.confirm({ draftIds: [second.id] }), /ya no se verifica: el texto del almacén no coincide con la huella/);
  assert.equal(f.kb.drafts().length, 1, 'the draft stays pending');
});

test('a quote that is not in the lines of the conversion blocks the fact', async t => {
  const f = await setup(t);
  await assert.rejects(f.kb.captureFact({ ...FACT, lines: { start: 1, end: 3 } }, 'estudiante'), /La cita no se verifica: la cita literal no aparece en l\. 1–3/);
  assert.deepEqual(f.kb.drafts(), []);
});

test('a conversion incorporated again with other text gets a new derived source; the citations already written keep the old one', async t => {
  const f = await setup(t);
  const first = await f.kb.registerDocument({ documentId: 'w1' });
  const next = MEMO.replace('hour', 'day');
  f.store.saveDocument({ ...f.doc, revision: 2, texto: { sha256: f.put(next), markdown: true, lineas: 9 } }, 1);
  const again = await f.kb.registerDocument({ documentId: 'w1' });
  assert.equal(again.original, first.original);
  assert.notEqual(again.derivada, first.derivada);
});

test('a PowerPoint slide is cited as a page against its structure, whose contrast is recorded as not evaluated', async t => {
  const f = await setup(t, 'pptx');
  const draft = await f.kb.captureFact({ documentId: 'w1', page: 1, quote: 'road networks', afirmacion: 'El tráfico en redes viarias es difícil de prever.' }, 'estudiante');
  const fact = draft.records[0]!.record as KbFact;
  const original = draft.records.find(x => (x.record as KbSourceOriginal).subtype === 'original')!.record as KbSourceOriginal;
  const derived = draft.records.find(x => (x.record as KbSourceDerived).subtype === 'derived')!.record as KbSourceDerived;
  assert.equal(fact.sources[0]!.anchor, 'pdf-v1:p=1');
  assert.equal(fact.sources[0]!.representation_id, derived.id);
  assert.equal(original.format, 'application/vnd.openxmlformats-officedocument.presentationml.presentation');
  assert.match(original.description, /PowerPoint.*2 diapositivas/);
  assert.deepEqual([derived.format, derived.sha256, derived.quality], ['application/json', f.estructuraSha, { crosscheck_with_pypdf: 'not_evaluated', reading_order: 'not_evaluated' }]);
  await f.kb.confirm({ draftIds: [draft.id] });
});
