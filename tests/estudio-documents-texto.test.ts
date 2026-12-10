import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createDocumentService, documentConfig } from '../src/estudio/documents/incorporar.ts';
import { parseLinesAnchor } from '../src/estudio/documents/lineas.ts';
import { createKbSearch } from '../src/estudio/kb/corpus.ts';
import { tempStore } from './estudio-study-fixtures.ts';

/* Texts, Markdown and code are incorporated without Document Intelligence: the file itself, stored by its hash, is what is
 * read and cited by lines (KBOL `lines-v1` against the original). The files are synthetic. */

const NOTES = [
  '# Toy scheduler', '', 'The scheduler keeps a ready queue ordered by deadline.', 'A task that misses its deadline is moved to the', 'late queue and reported once.',
  '', '## Tracing', '', '```', '# not a heading', '```', '', 'Every state change is traced with a monotonic clock.',
].join('\n') + '\n';
const CODE = ['def next_task(queue):', '    """Return the task with the nearest deadline."""', '    return min(queue, key=lambda t: t.deadline)', ''].join('\n');
const sha = (bytes: Buffer | string) => createHash('sha256').update(bytes).digest('hex');

function setup(t: TestContext) {
  const almacen = fs.mkdtempSync(path.join(os.tmpdir(), 'estudio-almacen-texto-'));
  const files = fs.mkdtempSync(path.join(os.tmpdir(), 'estudio-texto-'));
  t.after(() => { fs.rmSync(almacen, { recursive: true, force: true }); fs.rmSync(files, { recursive: true, force: true }); });
  const store = tempStore(t);
  let n = 0;
  const service = createDocumentService(store, {
    config: { ...documentConfig({} as NodeJS.ProcessEnv, 'C:/home'), almacen }, now: () => new Date(Date.UTC(2026, 10, 11, 10, n)).toISOString(),
    newId: () => `doc${++n}`, signal: new AbortController().signal, onChange: () => {},
  });
  const write = (name: string, content: string | Buffer) => { const file = path.join(files, name); fs.writeFileSync(file, content); return file; };
  return { store, service, almacen, write, files };
}

test('a text, a Markdown and a code file are incorporated at once, stored by their hash and read as numbered lines', t => {
  const f = setup(t);
  const md = f.service.incorporate({ path: f.write('scheduler.md', NOTES) });
  const code = f.service.incorporate({ path: f.write('queue.py', CODE), title: 'Queue helpers' });
  const txt = f.service.incorporate({ path: f.write('plain.txt', 'one\ntwo\n') });
  assert.deepEqual([md.status, code.status, txt.status], ['listo', 'listo', 'listo']);
  assert.equal(code.title, 'Queue helpers');
  assert.deepEqual(md.original, { sha256: sha(NOTES), bytes: Buffer.byteLength(NOTES) });
  assert.deepEqual(md.texto, { sha256: sha(NOTES), markdown: true, lineas: 13 });
  assert.deepEqual([code.texto?.markdown, txt.texto?.markdown], [false, false]);
  assert.equal(fs.readFileSync(path.join(f.almacen, 'sha256', sha(NOTES)), 'utf8'), NOTES);
  assert.deepEqual(f.store.getDocument(md.id)!.texto, md.texto, 'the record is persisted');

  const view = f.service.lines({ id: md.id });
  assert.equal(view.total, 13);
  assert.equal(view.lines[2], 'The scheduler keeps a ready queue ordered by deadline.');
  assert.equal(view.convertida, false);
  assert.deepEqual(f.service.lines({ id: code.id }).lines, ['def next_task(queue):', '    """Return the task with the nearest deadline."""', '    return min(queue, key=lambda t: t.deadline)']);
});

test('only Markdown has an index, from its headings; a heading inside a code fence is not one', t => {
  const f = setup(t);
  const md = f.service.incorporate({ path: f.write('scheduler.md', NOTES) });
  assert.deepEqual(f.service.lines({ id: md.id }).indice, [{ titulo: 'Toy scheduler', nivel: 1, linea: 1 }, { titulo: 'Tracing', nivel: 2, linea: 7 }]);
  const py = f.service.incorporate({ path: f.write('queue.py', '# a comment, not a heading\nx = 1\n') });
  assert.deepEqual(f.service.lines({ id: py.id }).indice, []);
});

test('the same file incorporated twice shares one stored object', t => {
  const f = setup(t);
  f.service.incorporate({ path: f.write('a.txt', 'same\n') });
  f.service.incorporate({ path: f.write('b.txt', 'same\n') });
  assert.deepEqual(fs.readdirSync(path.join(f.almacen, 'sha256')), [sha('same\n')]);
});

test('a network address is refused as a source, a missing file, an empty one or one that is not text too', t => {
  const f = setup(t);
  for (const url of ['https://example.org/spec.html', 'http://example.org/notes.md', 'ftp://example.org/x.txt']) {
    assert.throws(() => f.service.incorporate({ path: url }), /archivos locales.*guarda/s, url);
  }
  assert.throws(() => f.service.incorporate({ path: '//server/share/notes.md' }), /rutas de red/);
  assert.throws(() => f.service.incorporate({ path: path.join(f.files, 'missing.md') }), /No existe/);
  assert.throws(() => f.service.incorporate({ path: f.write('empty.md', '') }), /vacío/);
  assert.throws(() => f.service.incorporate({ path: f.write('image.png', Buffer.from([0x89, 0x50, 0x4e, 0x47, 0xff, 0xfe, 0x00])) }), /no es un texto UTF-8/);
  assert.throws(() => f.service.incorporate({ path: f.write('latin1.txt', Buffer.from([0x63, 0x61, 0x66, 0xe9])) }), /no es un texto UTF-8/);
  assert.equal(f.store.listDocuments().length, 0, 'a refused file leaves no record behind');
});

test('Word, spreadsheets, PowerPoint and HTML are not text sources yet and say so', t => {
  const f = setup(t);
  for (const name of ['a.docx', 'a.xlsx', 'a.pptx', 'a.html', 'a.htm']) {
    assert.throws(() => f.service.incorporate({ path: f.write(name, 'x') }), /aún no se incorpora/, name);
  }
});

test('a quote is resolved in its lines, and broken in others, past the end, or when the text or its hash was altered', t => {
  const f = setup(t);
  const doc = f.service.incorporate({ path: f.write('scheduler.md', NOTES) });
  const quote = 'a task that misses its DEADLINE is moved to the late queue';
  assert.deepEqual(f.service.verify({ documentId: doc.id, lines: { start: 3, end: 5 }, quote }), { estado: 'resuelta', coincidencia: 'exacta', motivo: 'resuelta' });
  assert.equal(f.service.verify({ documentId: doc.id, lines: { start: 4, end: 5 }, quote }).estado, 'resuelta');
  assert.equal(f.service.verify({ documentId: doc.id, lines: { start: 3 }, quote: 'ready queue ordered' }).estado, 'resuelta', 'a single line');
  assert.equal(f.service.verify({ documentId: doc.id, lines: { start: 5, end: 5 }, quote }).estado, 'rota');
  assert.match(f.service.verify({ documentId: doc.id, lines: { start: 3, end: 40 }, quote }).motivo, /fuera del texto \(13 líneas\)/);
  assert.equal(f.service.verify({ documentId: doc.id, lines: { start: 3, end: 3 }, quote: ' ' }).estado, 'no_comprobable');
  assert.throws(() => f.service.verify({ documentId: doc.id, page: 1, quote }), /se cita por líneas/);
  assert.throws(() => f.service.verify({ documentId: doc.id, quote }), /either page or lines/);

  // The stored text is altered: it no longer has the fingerprint of the source.
  fs.writeFileSync(path.join(f.almacen, 'sha256', sha(NOTES)), NOTES.replace('deadline', 'DEADLINE'));
  const altered = f.service.verify({ documentId: doc.id, lines: { start: 3, end: 5 }, quote });
  assert.equal(altered.estado, 'rota');
  assert.match(altered.motivo, /no coincide con su huella|huella/);
});

test('without the text in the store the quote cannot be checked, which is not a failure', t => {
  const f = setup(t);
  const doc = f.service.incorporate({ path: f.write('scheduler.md', NOTES) });
  fs.rmSync(path.join(f.almacen, 'sha256', sha(NOTES)));
  const check = f.service.verify({ documentId: doc.id, lines: { start: 3, end: 3 }, quote: 'ready queue' });
  assert.equal(check.estado, 'no_comprobable');
  assert.match(check.motivo, /no está en el almacén/);
  assert.throws(() => f.service.lines({ id: doc.id }), /no está en el almacén/);
});

test('a text derived from the original (a conversion) is checked against its own hash and the original\'s, and flags the missing contrast', t => {
  const f = setup(t);
  const original = Buffer.from('binary original of a word document');
  const markdown = '# Memo\n\nThe pump station reports hourly.\n';
  fs.mkdirSync(path.join(f.almacen, 'sha256'), { recursive: true });
  for (const bytes of [original, Buffer.from(markdown)]) fs.writeFileSync(path.join(f.almacen, 'sha256', sha(bytes)), bytes);
  f.store.saveDocument({
    id: 'conv', revision: 1, title: 'Memo', path: 'C:/memo.docx', status: 'listo', error: null, startedAt: '2026-11-11T10:00:00.000Z', finishedAt: '2026-11-11T10:01:00.000Z',
    original: { sha256: sha(original), bytes: original.length }, doclingSha256: null, estructuraSha256: null, paginas: null, contraste: null, revisar: [], areaId: null,
    texto: { sha256: sha(markdown), markdown: true, lineas: 3 },
  }, null);
  const quote = { documentId: 'conv', lines: { start: 3 }, quote: 'pump station reports hourly' };
  assert.deepEqual(f.service.verify(quote), { estado: 'resuelta', coincidencia: 'exacta', motivo: 'resuelta', convertida: true });
  assert.equal(f.service.lines({ id: 'conv' }).convertida, true);
  fs.rmSync(path.join(f.almacen, 'sha256', sha(original)));
  assert.deepEqual([f.service.verify(quote).estado, f.service.verify(quote).motivo], ['no_comprobable', 'texto conforme; original no disponible']);
  fs.writeFileSync(path.join(f.almacen, 'sha256', sha(original)), 'tampered');
  assert.equal(f.service.verify(quote).estado, 'rota');
});

test('the text feeds the tutor and the practice by lines: the whole text, or the range a locator names', t => {
  const f = setup(t);
  const doc = f.service.incorporate({ path: f.write('scheduler.md', NOTES) });
  assert.match(f.service.excerpt(doc.id, undefined, 1000), /Toy scheduler[\s\S]*monotonic clock/);
  assert.equal(f.service.excerpt(doc.id, 'l. 3–3', 1000), 'The scheduler keeps a ready queue ordered by deadline.');
  assert.equal(f.service.excerpt(doc.id, 'l. 4-5', 1000), 'A task that misses its deadline is moved to the\nlate queue and reported once.');
  assert.equal(f.service.excerpt(doc.id, undefined, 10).endsWith('[…]'), true);
  assert.deepEqual(f.service.fullText(doc.id, 'l. 3', 1000), { text: 'The scheduler keeps a ready queue ordered by deadline.', truncated: false });
  assert.equal(f.service.fullText(doc.id, undefined, 10).truncated, true);
  assert.throws(() => f.service.excerpt(doc.id, 'l. 40', 1000), /fuera del texto/);
  assert.throws(() => f.service.excerpt(doc.id, 'p. 2', 1000), /«l\. 12–18»/);
  assert.doesNotThrow(() => f.service.checkLocator(doc.id, 'l. 1–13'));
  assert.throws(() => f.service.checkLocator(doc.id, 'l. 1–14'), /fuera del texto/);
  assert.throws(() => f.service.checkLocator(doc.id, '2.1'), /«l\. 12–18»/);
});

test('a text is searchable in chunks that name their lines, so a hit can be cited and opened', t => {
  const f = setup(t);
  const long = Array.from({ length: 120 }, (_, i) => ((i + 1) % 4 === 0 ? '' : `Line ${i + 1} describes the zorblax-${i + 1} handler of the queue and what it guarantees.`)).join('\n');
  const doc = f.service.incorporate({ path: f.write('handlers.md', `# Handlers\n\n${long}\n`) });
  const search = createKbSearch({ records: () => [], documents: () => [doc], almacen: f.almacen });
  const { hits, cobertura } = search.search('zorblax 77');
  assert.equal(cobertura.documentosNoListos, 0);
  const range = parseLinesAnchor(hits[0]!.locator!)!;
  assert.ok(range.start <= 79 && 79 <= range.end, `line 79 (the 77th of the body) is in ${hits[0]!.locator}`);
  assert.ok(range.end - range.start < 40, 'a hit is a chunk, not the whole text');
  assert.equal(hits[0]!.id, `documento:${doc.id}#lines-v1:${range.start}-${range.end}`);
  assert.equal(f.service.verify({ documentId: doc.id, lines: range, quote: 'describes the zorblax-77 handler of the queue' }).estado, 'resuelta');
});

test('a text document has no pages: asking for one says how it is read', t => {
  const f = setup(t);
  const doc = f.service.incorporate({ path: f.write('scheduler.md', NOTES) });
  assert.throws(() => f.service.page({ id: doc.id, page: 1 }), /se lee por líneas/);
  const detail = f.service.detail({ id: doc.id });
  assert.deepEqual([detail.document.id, detail.secciones, detail.avisos], [doc.id, [], []]);
});
