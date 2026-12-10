/**
 * El tutor puede proponer una Sustitución (ticket 22): `estudio_proponer_hecho` admite el campo opcional del hecho al que sustituye,
 * y no gana ninguna herramienta para retirar ni editar lo confirmado.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test, type TestContext } from 'node:test';
import { crearEstudio } from '../src/estudio/estudio.ts';

function herramientas(t: TestContext) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'estudio-sustitucion-'));
  const kbDir = fs.mkdtempSync(path.join(os.tmpdir(), 'estudio-sustitucion-kb-'));
  const previo = process.env.ESTUDIO_KB_DIR;
  process.env.ESTUDIO_KB_DIR = kbDir;
  const estudio = crearEstudio({
    dataDirectory: path.join(root, 'data'), signal: new AbortController().signal, avisar() {}, recomendacionesActivas: () => true,
    learning: { getSession: () => null, listSessions: () => [] },
    inference: { async catalog() { return { slots: {} }; }, async complete() { throw new Error('sin modelo'); } },
  } as unknown as Parameters<typeof crearEstudio>[0]);
  t.after(() => {
    estudio.detener();
    if (previo === undefined) delete process.env.ESTUDIO_KB_DIR; else process.env.ESTUDIO_KB_DIR = previo;
    fs.rmSync(root, { recursive: true, force: true });
    fs.rmSync(kbDir, { recursive: true, force: true });
  });
  return estudio.herramientas({ chatId: 'chat-1', agent: 'teacher' });
}

test('estudio_proponer_hecho admite sustituyeA, opcional y como lista de ids', t => {
  const tool = herramientas(t).find(x => x.name === 'estudio_proponer_hecho')!;
  const schema = tool.parameters as { required: string[]; properties: { sustituyeA?: { type: string; items: { type: string } } } };
  assert.deepEqual([schema.properties.sustituyeA?.type, schema.properties.sustituyeA?.items.type], ['array', 'string']);
  assert.equal(schema.required.includes('sustituyeA'), false);
});

test('el tutor no tiene herramienta para retirar ni editar un hecho confirmado: solo propone hechos, también para sustituir', t => {
  const nombres = herramientas(t).map(x => x.name).filter(n => /hecho|retir|edit|sustitu|correg/.test(n));
  assert.deepEqual(nombres, ['estudio_proponer_hecho']);
});
