import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createDocumentService, documentConfig } from '../src/estudio/documents/incorporar.ts';
import { createKbService } from '../src/estudio/kb/service.ts';
import type { KbFact, KbSourceOriginal } from '../src/estudio/kb/types.ts';
import { fakeKbol, tempKb } from './estudio-kb-fixtures.ts';
import { tempStore } from './estudio-study-fixtures.ts';

/* A fact cited by lines of a text document: the quote must be in the lines when it is captured and again when it is confirmed.
 * The citation is `lines-v1` against the original (KBOL's `resolve_lines`), so there is one source record and no derived one. */

const SPEC = [
  '# Retry policy', '', 'A client retries a failed request at most three times.', 'Between attempts it waits twice as long as before,',
  'starting from one hundred milliseconds.', '', 'A request that is not idempotent is never retried.',
].join('\n') + '\n';
const sha = (s: string) => createHash('sha256').update(s).digest('hex');

async function setup(t: TestContext) {
  fakeKbol(t);
  const almacen = fs.mkdtempSync(path.join(os.tmpdir(), 'estudio-almacen-kb-lineas-'));
  const files = fs.mkdtempSync(path.join(os.tmpdir(), 'estudio-kb-lineas-'));
  t.after(() => { fs.rmSync(almacen, { recursive: true, force: true }); fs.rmSync(files, { recursive: true, force: true }); });
  const store = tempStore(t);
  const documents = createDocumentService(store, { config: { ...documentConfig({} as NodeJS.ProcessEnv), almacen }, now: () => '2026-11-11T11:00:00.000Z', newId: () => 'd1', signal: new AbortController().signal, onChange: () => {} });
  const file = path.join(files, 'retry-policy.md');
  fs.writeFileSync(file, SPEC);
  documents.incorporate({ path: file });
  const repo = await tempKb(t);
  const kb = createKbService(store, repo, documents, () => '2026-11-11T11:00:00.000Z');
  return { store, repo, kb, almacen, stored: path.join(almacen, 'sha256', sha(SPEC)) };
}

const FACT = { documentId: 'd1', lines: { start: 3, end: 5 }, quote: 'waits twice as long as before, starting from one hundred milliseconds', afirmacion: 'Entre intentos espera el doble que antes, desde cien milisegundos.' };

test('a fact cited by lines drafts the fact and one source, the original, with a lines-v1 anchor and the original\'s hash', async t => {
  const f = await setup(t);
  const draft = await f.kb.captureFact(FACT, 'estudiante');
  assert.deepEqual(draft.records.map(x => x.record.type), ['fact', 'source']);
  const fact = draft.records[0]!.record as KbFact;
  const original = draft.records[1]!.record as KbSourceOriginal;
  assert.deepEqual(fact.sources, [{ id: 's1', resource: original.id, hash: sha(SPEC), anchor: 'lines-v1:3-5', context: FACT.quote }]);
  assert.deepEqual(fact.based_on, [original.id]);
  assert.deepEqual([original.subtype, original.format, original.sha256, original.location], ['original', 'text/markdown', sha(SPEC), `store:sha256/${sha(SPEC)}`]);
  assert.match(draft.records[0]!.body, /`lines-v1:3-5`: «waits twice/);
  assert.equal(f.repo.get(fact.id), null, 'nothing is written before confirmation');
});

test('a quote that is not in those lines blocks the fact, and so does naming both a page and lines', async t => {
  const f = await setup(t);
  await assert.rejects(f.kb.captureFact({ ...FACT, lines: { start: 7 } }, 'estudiante'), /La cita no se verifica: la cita literal no aparece en l\. 7/);
  assert.throws(() => f.kb.captureFact({ ...FACT, page: 1 }, 'estudiante'), /either page or lines/);
  assert.deepEqual(f.kb.drafts(), []);
});

test('confirming writes the fact and the source in one commit, and the source is registered once', async t => {
  const f = await setup(t);
  const first = await f.kb.captureFact(FACT, 'estudiante');
  const second = await f.kb.captureFact({ ...FACT, lines: { start: 7 }, quote: 'is never retried', afirmacion: 'Lo no idempotente no se reintenta.' }, 'tutor');
  assert.equal(second.records.length, 1, 'the original comes from the first draft');
  await f.kb.confirm({ draftIds: [first.id, second.id] });
  const stored = f.repo.get(first.records[0]!.record.id)!;
  assert.equal((stored.header.sources as { anchor: string }[])[0]!.anchor, 'lines-v1:3-5');
  assert.ok(f.repo.get(first.records[1]!.record.id));
});

test('registering a text commits its original source only; there is no derived source', async t => {
  const f = await setup(t);
  const registered = await f.kb.registerDocument({ documentId: 'd1' });
  assert.equal(registered.derivada, null);
  assert.equal(f.repo.get(registered.original)!.header.subtype, 'original');
  assert.deepEqual(await f.kb.registerDocument({ documentId: 'd1' }), registered);
});

test('the quote is checked again at confirmation: a text altered or gone since the capture refuses it', async t => {
  const f = await setup(t);
  const altered = await f.kb.captureFact(FACT, 'estudiante');
  fs.writeFileSync(f.stored, SPEC.replace('twice', 'thrice'));
  await assert.rejects(f.kb.confirm({ draftIds: [altered.id] }), /ya no se verifica: el texto del almacén no coincide con la huella/);
  assert.equal(f.repo.get(altered.records[0]!.record.id), null);
  fs.rmSync(f.stored);
  await assert.rejects(f.kb.confirm({ draftIds: [altered.id] }), /ya no se verifica: el texto no está en el almacén/);
  assert.equal(f.kb.drafts().length, 1, 'the draft stays pending: nothing was lost');
});

test('a citation by lines of a document that is no longer incorporated cannot be confirmed', async t => {
  const f = await setup(t);
  const draft = await f.kb.captureFact(FACT, 'estudiante');
  f.store.saveDocument({ ...f.store.getDocument('d1')!, revision: 2, status: 'error', error: 'x' }, 1);
  await assert.rejects(f.kb.confirm({ draftIds: [draft.id] }), /ya no se puede comprobar/);
});
