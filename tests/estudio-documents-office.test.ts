import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createDocumentService, documentConfig } from '../src/estudio/documents/incorporar.ts';
import { ORIGINAL_SHA, fakeDi, tempAlmacen } from './estudio-documents-fixtures.ts';
import { tempStore } from './estudio-study-fixtures.ts';
import { UV_FALSO } from './estudio-kb-fixtures.ts';

/* PowerPoint, Word, spreadsheets and HTML go through KBOL's Document Intelligence (`di add`, the external process faked here with
 * the output KBOL 0.13 prints for each format). A slide is a page; a Word file, a sheet and an HTML file are cited by the lines of
 * the Markdown their conversion produced. The files are synthetic. */

const sha = (bytes: Buffer | string) => createHash('sha256').update(bytes).digest('hex');
const MEMO = ['# Pump station memo', '', 'The station reports its flow every hour.', 'An alarm is raised when the flow drops below the', 'configured minimum for ten minutes.', '', '## Maintenance', '', 'Filters are replaced every quarter.'].join('\n') + '\n';
const SHEET = ['| Valve | Opening |', '| --- | --- |', '| V1 | 40 % |', '| V2 | 75 % |'].join('\n') + '\n';

interface Output { stdout: string; almacen: string; original: Buffer }

/** A DI store holding what `di add` leaves there for a Word file, a sheet or an HTML file, and the output it prints. */
function conversion(t: TestContext, extension: string, markdown: string, withDocling = extension !== '.html'): Output {
  const almacen = fs.mkdtempSync(path.join(os.tmpdir(), 'estudio-almacen-office-'));
  t.after(() => fs.rmSync(almacen, { recursive: true, force: true }));
  fs.mkdirSync(path.join(almacen, 'sha256'));
  const original = Buffer.from(`binary original of a ${extension} file`);
  for (const bytes of [original, Buffer.from(markdown)]) fs.writeFileSync(path.join(almacen, 'sha256', sha(bytes)), bytes);
  const out: Record<string, unknown> = {
    original: { sha256: sha(original), bytes: original.length },
    markdown: { sha256: sha(markdown), derived_from: withDocling ? 'b'.repeat(64) : sha(original), format: 'text/markdown', lines: markdown.split('\n').length },
    review: [extension === '.html' ? 'HTML converted with MarkItDown: no structure or folder; cited by lines of the Markdown' : `${extension}: no second reading to crosscheck against; review what you cite by eye`],
  };
  if (withDocling) Object.assign(out, { docling: { sha256: 'b'.repeat(64), pages: 1, version: '2.142.1' }, structure: { sha256: 'c'.repeat(64) } });
  else Object.assign(out, { processed: { sha256: null, processor: 'markitdown' } });
  return { stdout: JSON.stringify(out, null, 1), almacen, original };
}

function service(t: TestContext, almacen: string, stdout: string) {
  const calls = fakeDi(t, { stdout });
  const store = tempStore(t);
  const files = fs.mkdtempSync(path.join(os.tmpdir(), 'estudio-office-'));
  t.after(() => fs.rmSync(files, { recursive: true, force: true }));
  const kbol = fs.mkdtempSync(path.join(os.tmpdir(), 'estudio-kbol-'));
  t.after(() => fs.rmSync(kbol, { recursive: true, force: true }));
  fs.mkdirSync(path.join(kbol, 'tools', 'di', '.venv'), { recursive: true });
  fs.writeFileSync(path.join(kbol, 'tools', 'di', '.venv', 'pyvenv.cfg'), 'home = x');
  let n = 0;
  const documents = createDocumentService(store, {
    config: { ...documentConfig({} as NodeJS.ProcessEnv, 'C:/home'), uv: UV_FALSO, kbolDir: kbol, almacen },
    now: () => new Date(Date.UTC(2026, 10, 11, 10, n)).toISOString(), newId: () => `doc${++n}`, signal: new AbortController().signal, onChange: () => {},
  });
  const write = (name: string) => { const file = path.join(files, name); fs.writeFileSync(file, 'x'); return file; };
  return { store, documents, calls, write };
}

for (const [extension, markdown] of [['.docx', MEMO], ['.xlsx', SHEET]] as const) {
  test(`a ${extension} file is converted by Document Intelligence and read as numbered lines of its Markdown, flagged as a conversion`, async t => {
    const c = conversion(t, extension, markdown);
    const f = service(t, c.almacen, c.stdout);
    const file = f.write(`report${extension}`);
    const doc = f.documents.incorporate({ path: file });
    assert.equal(doc.status, 'procesando');
    await f.documents.idle();
    assert.deepEqual(f.calls[0]!.args, ['run', '--no-sync', 'python', '-m', 'di', 'add', file]);
    const ready = f.store.getDocument(doc.id)!;
    assert.equal(ready.status, 'listo');
    assert.deepEqual(ready.original, { sha256: sha(c.original), bytes: c.original.length });
    assert.deepEqual(ready.texto, { sha256: sha(markdown), markdown: true, lineas: markdown.trimEnd().split('\n').length });
    assert.deepEqual([ready.estructuraSha256, ready.contraste, ready.paginas], [null, null, null]);
    assert.deepEqual(ready.revisar, [`${extension}: no hay una segunda lectura con la que contrastar; revisa a ojo lo que cites`]);

    const view = f.documents.lines({ id: doc.id });
    assert.deepEqual([view.convertida, view.total, view.lines[0]], [true, markdown.trimEnd().split('\n').length, markdown.split('\n')[0]]);
    assert.deepEqual(view.indice.length > 0, extension === '.docx', 'a Word file has an index from its headings');
  });
}

test('a quote is cited by lines of the conversion with the three states, and the caution goes with a verified one', async t => {
  const c = conversion(t, '.docx', MEMO);
  const f = service(t, c.almacen, c.stdout);
  const doc = f.documents.incorporate({ path: f.write('memo.docx') });
  await f.documents.idle();
  const quote = 'an alarm is raised when the flow drops below the configured minimum';
  assert.deepEqual(f.documents.verify({ documentId: doc.id, lines: { start: 4, end: 5 }, quote }), { estado: 'resuelta', coincidencia: 'exacta', motivo: 'resuelta', convertida: true });
  assert.equal(f.documents.verify({ documentId: doc.id, lines: { start: 1, end: 3 }, quote }).estado, 'rota');
  // The conversion in the store is altered, or the original is gone: never reported as verified without the caution.
  fs.rmSync(path.join(c.almacen, 'sha256', sha(c.original)));
  assert.deepEqual([f.documents.verify({ documentId: doc.id, lines: { start: 4, end: 5 }, quote }).estado], ['no_comprobable']);
  fs.writeFileSync(path.join(c.almacen, 'sha256', sha(MEMO)), MEMO.replace('alarm', 'ALARM!'));
  assert.equal(f.documents.verify({ documentId: doc.id, lines: { start: 4, end: 5 }, quote }).estado, 'rota');
});

test('an HTML file, which has no structure, is read by lines of its Markdown too', async t => {
  const html = '# Release notes\n\nVersion 2 drops support for the legacy protocol.\n';
  const c = conversion(t, '.html', html);
  const f = service(t, c.almacen, c.stdout);
  const doc = f.documents.incorporate({ path: f.write('notes.html') });
  await f.documents.idle();
  const ready = f.store.getDocument(doc.id)!;
  assert.deepEqual([ready.status, ready.texto?.sha256, ready.doclingSha256, ready.estructuraSha256], ['listo', sha(html), null, null]);
  assert.deepEqual(ready.revisar, ['HTML convertido con MarkItDown: sin estructura ni carpeta; se cita por líneas del Markdown']);
  assert.equal(f.documents.verify({ documentId: doc.id, lines: { start: 3 }, quote: 'drops support for the legacy protocol' }).convertida, true);
  const htm = f.documents.incorporate({ path: f.write('old.htm') });
  await f.documents.idle();
  assert.equal(f.store.getDocument(htm.id)!.status, 'listo');
});

test('a conversion with no text, or one that is not UTF-8, leaves the document in error with a clear message', async t => {
  const empty = conversion(t, '.docx', '\n');
  const a = service(t, empty.almacen, empty.stdout);
  const none = a.documents.incorporate({ path: a.write('blank.docx') });
  await a.documents.idle();
  assert.deepEqual([a.store.getDocument(none.id)!.status, a.store.getDocument(none.id)!.error], ['error', 'El documento no tiene texto que leer']);

  const missing = conversion(t, '.xlsx', SHEET);
  fs.rmSync(path.join(missing.almacen, 'sha256', sha(SHEET)));
  const b = service(t, missing.almacen, missing.stdout);
  const gone = b.documents.incorporate({ path: b.write('sheet.xlsx') });
  await b.documents.idle();
  assert.match(b.store.getDocument(gone.id)!.error!, /no está en el almacén/);

  const noMarkdown = service(t, missing.almacen, JSON.stringify({ original: { sha256: sha(missing.original), bytes: 1 }, structure: { sha256: 'c'.repeat(64) } }));
  const lost = noMarkdown.documents.incorporate({ path: noMarkdown.write('lost.docx') });
  await noMarkdown.documents.idle();
  assert.match(noMarkdown.store.getDocument(lost.id)!.error!, /no devolvió el texto/);
});

test('a PowerPoint file is read and cited by slide as a page, with no caution and no contrast', async t => {
  const { almacen, estructuraSha } = tempAlmacen(t);
  const stdout = JSON.stringify({
    original: { sha256: ORIGINAL_SHA, bytes: 22 }, docling: { sha256: 'b'.repeat(64), pages: 2 }, structure: { sha256: estructuraSha },
    review: ['.pptx: no second reading to crosscheck against; review what you cite by eye'],
  });
  const f = service(t, almacen, stdout);
  const doc = f.documents.incorporate({ path: f.write('deck.pptx') });
  await f.documents.idle();
  const ready = f.store.getDocument(doc.id)!;
  assert.deepEqual([ready.status, ready.paginas, ready.contraste, ready.texto, ready.estructuraSha256], ['listo', 2, null, undefined, estructuraSha]);
  assert.equal(f.documents.page({ id: doc.id, page: 2 }).blocks[0]!.heading, '2 Method');
  assert.deepEqual(f.documents.verify({ documentId: doc.id, page: 1, quote: 'road networks' }), { estado: 'resuelta', coincidencia: 'exacta', motivo: 'resuelta' });
  assert.equal(f.documents.verify({ documentId: doc.id, page: 2, quote: 'road networks' }).estado, 'rota');
  assert.throws(() => f.documents.lines({ id: doc.id }), /por páginas/);
});

test('a PDF without any text layer is refused with a clear message, and one with some pages without it is only flagged', async t => {
  const { almacen, estructuraSha } = tempAlmacen(t);
  const output = (sinTexto: number[]) => JSON.stringify({
    original: { sha256: ORIGINAL_SHA, bytes: 22 }, docling: { sha256: 'b'.repeat(64), pages: 2 }, structure: { sha256: estructuraSha },
    crosscheck: { summary: { document_recall: 0, document_support: 0, pages_without_text_layer: sinTexto } },
  });
  const scanned = service(t, almacen, output([1, 2]));
  const a = scanned.documents.incorporate({ path: scanned.write('scan.pdf') });
  await scanned.documents.idle();
  assert.deepEqual([scanned.store.getDocument(a.id)!.status, scanned.store.getDocument(a.id)!.error], ['error', 'El PDF no tiene capa de texto (¿es un escaneo?): Aude solo lee PDF con texto']);
  const partial = service(t, almacen, output([2]));
  const b = partial.documents.incorporate({ path: partial.write('mixed.pdf') });
  await partial.documents.idle();
  assert.equal(partial.store.getDocument(b.id)!.status, 'listo');
});

test('formats out of scope are refused before anything runs, each with its reason', t => {
  const c = conversion(t, '.docx', MEMO);
  const f = service(t, c.almacen, c.stdout);
  const reasons: [string, RegExp][] = [
    ['photo.png', /imágenes no se incorporan/], ['scan.JPG', /imágenes no se incorporan/],
    ['talk.mp3', /audios no se incorporan/], ['clip.mp4', /vídeos no se incorporan/],
    ['table.parquet', /datos no se incorporan/], ['db.sqlite', /datos no se incorporan/],
    ['old.doc', /\.doc no se incorpora: guárdalo como \.docx/], ['old.xls', /\.xls no se incorpora: guárdalo como \.xlsx/], ['old.ppt', /\.ppt no se incorpora: guárdalo como \.pptx/],
  ];
  for (const [name, reason] of reasons) assert.throws(() => f.documents.incorporate({ path: f.write(name) }), reason, name);
  assert.equal(f.store.listDocuments().length, 0);
  assert.equal(f.calls.length, 0);
});

test('a file that is neither text nor a format Aude reads says what it does read', t => {
  const c = conversion(t, '.docx', MEMO);
  const f = service(t, c.almacen, c.stdout);
  const file = path.join(path.dirname(f.write('x.txt')), 'blob.bin');
  fs.writeFileSync(file, Buffer.from([0xff, 0xfe, 0x00, 0x01]));
  assert.throws(() => f.documents.incorporate({ path: file }), /no es un texto UTF-8 ni un documento que Aude lea \(PDF, PowerPoint, Word, hoja de cálculo o HTML\)/);
});
