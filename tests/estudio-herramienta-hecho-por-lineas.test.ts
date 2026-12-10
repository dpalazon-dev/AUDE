/**
 * El tutor puede proponer un hecho de una fuente de texto: `estudio_proponer_hecho` pide la página o, como alternativa, las líneas
 * (`lines: { start, end }`), igual que la captura de quien estudia. La cita se comprueba en `kb.captureFact`, que ya admitía las dos.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test, type TestContext } from 'node:test';
import { validateToolArguments } from '@earendil-works/pi-ai';
import { crearEstudio } from '../src/estudio/estudio.ts';
import { HERRAMIENTAS } from '../src/estudio/aporta.ts';

function herramienta(t: TestContext) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'estudio-hecho-lineas-'));
  const kbDir = fs.mkdtempSync(path.join(os.tmpdir(), 'estudio-hecho-lineas-kb-'));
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
  return estudio.herramientas({ chatId: 'chat-1', agent: 'teacher' }).find(x => x.name === 'estudio_proponer_hecho')!;
}

const COMUN = { documentId: 'd1', quote: 'a literal quote', afirmacion: 'Lo que dice la fuente.' };

test('la herramienta acepta la página o las líneas y no exige ninguna de las dos en el esquema', t => {
  const tool = herramienta(t);
  const esquema = tool.parameters as { required: string[]; properties: Record<string, { type: string; properties?: Record<string, { type: string; minimum?: number }>; required?: string[] }> };
  assert.equal(esquema.required.includes('page'), false);
  assert.equal(esquema.required.includes('lines'), false);
  assert.deepEqual([esquema.properties.page!.type, esquema.properties.lines!.type, esquema.properties.lines!.required], ['integer', 'object', ['start']]);
  assert.deepEqual(Object.keys(esquema.properties.lines!.properties!), ['start', 'end']);
  assert.match(tool.description, /page.*lines|lines.*page/is);
});

test('los argumentos con líneas, con una sola línea o con página validan; un rango sin inicio, con inicio cero o con un campo ajeno, no', t => {
  const tool = herramienta(t);
  const valida = (args: Record<string, unknown>) => validateToolArguments(tool as never, { type: 'toolCall', id: 'c', name: tool.name, arguments: args } as never);
  assert.deepEqual(valida({ ...COMUN, lines: { start: 3, end: 5 } }).lines, { start: 3, end: 5 });
  assert.deepEqual(valida({ ...COMUN, lines: { start: 3 } }).lines, { start: 3 });
  assert.equal(valida({ ...COMUN, page: 2 }).page, 2);
  assert.throws(() => valida({ ...COMUN, lines: { end: 5 } }));
  assert.throws(() => valida({ ...COMUN, lines: { start: 0 } }));
  assert.throws(() => valida({ ...COMUN, lines: { start: 1, final: 2 } }));
});

test('la frase en español de la herramienta dice que la cita lleva página o líneas', () => {
  assert.match(HERRAMIENTAS.estudio_proponer_hecho!, /página o sus líneas/);
});
