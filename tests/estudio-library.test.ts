import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createUploadService, safeName } from '../src/estudio/documents/subidas.ts';

function uploads(t: TestContext) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'estudio-subidas-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const incorporated: { file: string; title: string }[] = [];
  let n = 0;
  const service = createUploadService({
    partsDir: path.join(root, 'subidas'), libraryDir: path.join(root, 'biblioteca'), newId: () => `00000000-0000-4000-8000-00000000000${++n}`,
    incorporate: (file, title) => { incorporated.push({ file, title }); return { id: 'doc1', title, status: 'procesando' }; },
  });
  /** Lo que hace la Biblioteca del armazón (`subirArchivo`): inicio, trozos en orden, fin; si algo falla, cancela. */
  async function subir(file: File, onProgress: (sent: number) => void) {
    const { uploadId, chunkBytes } = service.start({ name: file.name, bytes: file.size }) as { uploadId: string; chunkBytes: number };
    try {
      for (let index = 0, offset = 0; offset < file.size; index++, offset += chunkBytes) {
        const bytes = Buffer.from(await file.slice(offset, Math.min(offset + chunkBytes, file.size)).arrayBuffer());
        service.chunk({ uploadId, index, data: bytes.toString('base64') });
        onProgress(Math.min(offset + chunkBytes, file.size));
      }
      return service.finish({ uploadId });
    } catch (error) {
      try { service.cancel({ uploadId }); } catch { /* ya no existe */ }
      throw error;
    }
  }
  return { root, service, subir, incorporated };
}

test('a PDF larger than one chunk arrives whole, is kept in the library and handed to Document Intelligence', async t => {
  const u = uploads(t);
  const bytes = Buffer.concat([Buffer.from('%PDF-1.7\n'), Buffer.alloc(5 * 1024 * 1024, 7)]);
  const progress: number[] = [];
  const doc = await u.subir(new File([bytes], 'Deep Learning: libro.pdf'), sent => progress.push(sent));
  assert.equal((doc as { id: string }).id, 'doc1');
  assert.equal(progress.length, 2);
  assert.equal(progress.at(-1), bytes.length);
  const { file, title } = u.incorporated[0]!;
  assert.equal(title, 'Deep Learning: libro');
  assert.equal(path.basename(file), '00000000-Deep Learning_ libro.pdf');
  assert.ok(fs.readFileSync(file).equals(bytes));
  assert.deepEqual(fs.readdirSync(path.join(u.root, 'subidas')), []);
});

test('a text, Markdown or code file is kept under its own extension and handed over without a PDF check', async t => {
  const u = uploads(t);
  await u.subir(new File(['# Notas\n'], 'Notas: scheduler.MD'), () => {});
  await u.subir(new File(['print(1)\n'], 'queue.py'), () => {});
  await u.subir(new File(['sin extensión\n'], 'LEEME'), () => {});
  assert.deepEqual(u.incorporated.map(i => [path.basename(i.file), i.title]), [
    ['00000000-Notas_ scheduler.md', 'Notas: scheduler'], ['00000000-queue.py', 'queue'], ['00000000-LEEME.txt', 'LEEME'],
  ]);
  assert.equal(fs.readFileSync(u.incorporated[1]!.file, 'utf8'), 'print(1)\n');
});

test('Word, a spreadsheet, PowerPoint and HTML are kept under their extension and handed to Document Intelligence; the office ones must be a zip', async t => {
  const u = uploads(t);
  const zip = (extra: string) => Buffer.from(`PK${extra}`, 'latin1');
  for (const name of ['memo.DOCX', 'hoja.xlsx', 'deck.pptx']) await u.subir(new File([zip(name)], name), () => {});
  await u.subir(new File(['<html><body><p>Hola</p></body></html>'], 'pagina.HTML'), () => {});
  assert.deepEqual(u.incorporated.map(i => [path.basename(i.file), i.title]), [
    ['00000000-memo.docx', 'memo'], ['00000000-hoja.xlsx', 'hoja'], ['00000000-deck.pptx', 'deck'], ['00000000-pagina.html', 'pagina'],
  ]);
  // A text that says it is a Word file is not one.
  await assert.rejects(u.subir(new File(['solo texto'], 'falso.docx'), () => {}), /no es un archivo .docx/);
  assert.equal(u.incorporated.length, 4);
  assert.deepEqual(fs.readdirSync(path.join(u.root, 'subidas')), []);
  assert.deepEqual(fs.readdirSync(path.join(u.root, 'biblioteca')).length, 4, 'a refused file is not kept');
  // They are converted, not read whole, so the 5 MiB cap of a text does not apply to them.
  assert.doesNotThrow(() => u.service.start({ name: 'libro.docx', bytes: 20 * 1024 * 1024 }));
});

test('audio, video, images, binary data and the old Office formats are refused when the upload starts, each with its reason', t => {
  const u = uploads(t);
  for (const [name, reason] of [['voz.mp3', /audios/], ['clip.mov', /vídeos/], ['foto.JPG', /imágenes/], ['datos.parquet', /datos no se incorporan/], ['viejo.doc', /guárdalo como .docx/]] as const) {
    assert.throws(() => u.service.start({ name, bytes: 4 }), reason, name);
  }
  assert.deepEqual(fs.readdirSync(path.join(u.root, 'subidas')), []);
});

test('a file the document service refuses is not left in the library', t => {
  const u = uploads(t);
  const refusing = createUploadService({
    partsDir: path.join(u.root, 'p2'), libraryDir: path.join(u.root, 'l2'), newId: () => '00000000-0000-4000-8000-000000000009',
    incorporate: () => { throw new Error('no es un texto UTF-8'); },
  });
  const { uploadId } = refusing.start({ name: 'a.bin', bytes: 2 });
  refusing.chunk({ uploadId, index: 0, data: Buffer.from([0xff, 0xfe]).toString('base64') });
  assert.throws(() => refusing.finish({ uploadId }), /no es un texto UTF-8/);
  assert.deepEqual(fs.readdirSync(path.join(u.root, 'l2')), []);
  assert.deepEqual(fs.readdirSync(path.join(u.root, 'p2')), []);
});

test('an upload that is not a PDF though it says so, a format out of scope, or one out of order, is refused and leaves nothing behind', async t => {
  const u = uploads(t);
  await assert.rejects(u.subir(new File(['hola'], 'notas.pdf'), () => {}), /no es un PDF/);
  assert.throws(() => u.service.start({ name: 'foto.png', bytes: 4 }), /imágenes no se incorporan/);
  assert.throws(() => u.service.start({ name: 'notas.txt', bytes: 6 * 1024 * 1024 }), /supera 5 MiB/);
  const { uploadId } = u.service.start({ name: 'a.pdf', bytes: 10 });
  assert.throws(() => u.service.chunk({ uploadId, index: 1, data: 'AAAA' }), /Se esperaba el trozo 0/);
  assert.throws(() => u.service.chunk({ uploadId, index: 0, data: Buffer.alloc(11).toString('base64') }), /no cuadra/);
  assert.deepEqual(fs.readdirSync(path.join(u.root, 'subidas')), []);
  assert.deepEqual(u.incorporated, []);
  // `path.basename` es el del anfitrión: en Windows quita la ruta; en POSIX la barra invertida no separa y se sanea como un carácter más.
  assert.equal(safeName('C:\\x\\..\\con:fuso?.PDF'), process.platform === 'win32' ? 'con_fuso_.pdf' : 'C__x_.._con_fuso_.pdf');
});
