/**
 * Estudiar un texto o un programa de punta a punta, por las operaciones de Estudio: se sube, se lee numerado por líneas, se comprueba
 * la cita, se anota el pasaje y se abre el tutor sobre él. Con Estudio construido y sin modelo; el almacén de Document Intelligence
 * es una carpeta temporal.
 */
import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { crearEstudio } from '../src/estudio/estudio.ts';

const PROGRAMA = ['def retry(request, attempts=3):', '    """Retry a failed request, doubling the wait each time."""', '    wait = 0.1', '    for _ in range(attempts):', '        ...', ''].join('\n');

function fixture(t: TestContext) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'estudio-texto-fachada-'));
  const previo = process.env.KBOL_ALMACEN;
  process.env.KBOL_ALMACEN = path.join(root, 'almacen');
  const deps = {
    dataDirectory: path.join(root, 'data'), signal: new AbortController().signal, avisar: () => {}, recomendacionesActivas: () => true,
    learning: { getSession: () => null, listSessions: () => [] },
    inference: { async catalog() { return { slots: {} }; }, async complete() { throw new Error('sin modelo en estas pruebas'); } },
  } as unknown as Parameters<typeof crearEstudio>[0];
  const estudio = crearEstudio(deps);
  t.after(() => {
    estudio.detener();
    if (previo === undefined) delete process.env.KBOL_ALMACEN; else process.env.KBOL_ALMACEN = previo;
    fs.rmSync(root, { recursive: true, force: true });
  });
  const call = async <T>(name: string, input?: unknown) => await estudio.operaciones[name]!(input) as T;
  return { call, root };
}

test('un programa se sube, se lee numerado, se verifica por líneas, se anota y se pregunta al tutor por su pasaje', async t => {
  const f = fixture(t);
  const bytes = Buffer.from(PROGRAMA);
  const { uploadId } = await f.call<{ uploadId: string }>('subir-inicio', { name: 'retry.py', bytes: bytes.length });
  await f.call('subir-trozo', { uploadId, index: 0, data: bytes.toString('base64') });
  const doc = await f.call<{ id: string; status: string; title: string; texto: { lineas: number } }>('subir-fin', { uploadId });
  assert.deepEqual([doc.status, doc.title, doc.texto.lineas], ['listo', 'retry', 5]);

  const vista = await f.call<{ total: number; lines: string[]; indice: unknown[] }>('lineas', { id: doc.id });
  assert.deepEqual([vista.total, vista.lines[2], vista.indice], [5, '    wait = 0.1', []]);

  const quote = 'doubling the wait each time';
  assert.equal((await f.call<{ estado: string }>('verificar-cita', { documentId: doc.id, lines: { start: 1, end: 2 }, quote })).estado, 'resuelta');
  assert.equal((await f.call<{ estado: string }>('verificar-cita', { documentId: doc.id, lines: { start: 3, end: 5 }, quote })).estado, 'rota');

  const nota = await f.call<{ blocks: { locator: string; quote: string }[] }>('anotar-pasaje', { documentId: doc.id, lines: { start: 2 }, quote });
  assert.deepEqual(nota.blocks.map(b => b.locator), ['l. 2']);
  const contexto = await f.call<{ details: { titulo: string } }>('contexto-conversacion', { chatId: 'chat-1', tipo: 'pasaje', documentId: doc.id, lines: { start: 1, end: 2 }, quote });
  assert.equal(contexto.details.titulo, 'retry, l. 1–2');
});

test('una dirección de red no se incorpora como fuente', async t => {
  const f = fixture(t);
  await assert.rejects(async () => f.call('incorporar-documento', { path: 'https://example.org/spec.html' }), /archivos locales, no direcciones de red/);
});
