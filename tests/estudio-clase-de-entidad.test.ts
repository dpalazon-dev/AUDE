/**
 * La clase de entidad es una etiqueta abierta: la herramienta del tutor ya no la restringe y le muestra las clases en uso
 * para que reutilice una antes de inventar otra.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test, type TestContext } from 'node:test';
import { crearEstudio } from '../src/estudio/estudio.ts';
import { entidad } from '../src/estudio/kb/builder.ts';
import { openStudyStore } from '../src/estudio/study/store.ts';

const AT = '2026-11-11T11:00:00.000Z';

function fixture(t: TestContext) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'estudio-clase-'));
  const kbDir = fs.mkdtempSync(path.join(os.tmpdir(), 'estudio-clase-kb-'));
  const previo = process.env.ESTUDIO_KB_DIR;
  process.env.ESTUDIO_KB_DIR = kbDir;
  const dataDirectory = path.join(root, 'data');
  const estudio = crearEstudio({
    dataDirectory, signal: new AbortController().signal, avisar() {}, recomendacionesActivas: () => true,
    learning: { getSession: () => null, listSessions: () => [] },
    inference: { async catalog() { return { slots: {} }; }, async complete() { throw new Error('sin modelo'); } },
  } as unknown as Parameters<typeof crearEstudio>[0]);
  t.after(() => {
    estudio.detener();
    if (previo === undefined) delete process.env.ESTUDIO_KB_DIR; else process.env.ESTUDIO_KB_DIR = previo;
    fs.rmSync(root, { recursive: true, force: true });
    fs.rmSync(kbDir, { recursive: true, force: true });
  });
  /** Una captura que espera a quien estudia, con una entidad de esa clase. */
  const pendiente = (id: string, clase: string) => {
    const { record, body } = entidad({ nombre: `Entidad ${id}`, clase_entidad: clase });
    openStudyStore(path.join(dataDirectory, 'study')).saveDraft({ id, revision: 1, kind: 'hecho', summary: id, origin: 'tutor', records: [{ record, body }], status: 'pendiente', createdAt: AT, commit: null }, null);
  };
  /** El parámetro `clase_entidad` de `estudio_proponer_hecho` tal y como lo ve el tutor en este turno. */
  const claseDeLaHerramienta = () => {
    const tool = estudio.herramientas({ chatId: 'chat-1', agent: 'teacher' }).find(x => x.name === 'estudio_proponer_hecho')!;
    const entidades = (tool.parameters as { properties: { entidades: { items: { properties: { clase_entidad: { enum?: string[]; description?: string } } } } } }).properties.entidades;
    return entidades.items.properties.clase_entidad;
  };
  return { pendiente, claseDeLaHerramienta };
}

test('el esquema de la herramienta del tutor no restringe la clase de entidad', t => {
  const f = fixture(t);
  assert.equal('enum' in f.claseDeLaHerramienta(), false);
});

test('el tutor recibe las clases en uso, sin repetir y sin acentos, y la lista sigue a la base', t => {
  const f = fixture(t);
  assert.match(f.claseDeLaHerramienta().description!, /ninguna|none/i, 'sin entidades no hay clases que mostrar');
  f.pendiente('b1', 'protocolo');
  f.pendiente('b2', 'metodo');
  f.pendiente('b3', 'protocolo');
  const description = f.claseDeLaHerramienta().description!;
  assert.match(description, /protocolo, metodo|metodo, protocolo/);
  assert.equal(description.split('protocolo').length, 2, 'cada clase se lista una vez');
});
