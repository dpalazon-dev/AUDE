/**
 * Editar entidades, preguntas y síntesis desde la fachada de Estudio (ticket 26): las operaciones de quien estudia, y qué lee el resto tras la
 * edición. La búsqueda y el grafo leen el texto nuevo; el tutor no tiene herramienta para editar.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test, type TestContext } from 'node:test';
import { crearEstudio } from '../src/estudio/estudio.ts';
import { renderRecord } from '../src/estudio/kb/records.ts';
import { openKbRepo } from '../src/estudio/kb/repo.ts';
import { UV_FALSO, fakeKbol } from './estudio-kb-fixtures.ts';
import { NOW } from './estudio-study-fixtures.ts';

const registro = (id: string, type: string, extra: Record<string, unknown>) => ({
  id, type, class: 'record', scope: 'estudio', author: 'human:ana', events: [], sources: [], ...extra,
});
const entidad = registro('E-red', 'entity', { title: 'Red', description: 'Red (concepto).', state: 'proposed', name: 'Red', aliases: [], entity_class: 'concepto' });
const sintesis = registro('S-uno', 'synthesis', { title: 'Atención', description: 'Zarzaparrilla: lo que entiendo.', state: 'draft', dependencies: ['E-red'], evaluations: [] });

async function fachada(t: TestContext) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'estudio-edicion-'));
  const kbDir = fs.mkdtempSync(path.join(os.tmpdir(), 'estudio-edicion-kb-'));
  const previo = { kb: process.env.ESTUDIO_KB_DIR, kbol: process.env.ESTUDIO_KBOL_DIR, uv: process.env.ESTUDIO_UV };
  process.env.ESTUDIO_KB_DIR = kbDir;
  process.env.ESTUDIO_KBOL_DIR = kbDir;
  process.env.ESTUDIO_UV = UV_FALSO;
  fakeKbol(t);
  const repo = openKbRepo({ kbDir, kbolDir: kbDir, uv: UV_FALSO }, () => NOW);
  await repo.ensureInitialized();
  await repo.commit([
    { path: 'kb/entidades/E-red.md', text: renderRecord(entidad as never, '# Red') },
    { path: 'kb/sintesis/S-uno.md', text: renderRecord(sintesis as never, '# Atención\n\nZarzaparrilla: lo que entiendo.') },
  ], 'Añade registros');
  const estudio = crearEstudio({
    dataDirectory: path.join(root, 'data'), signal: new AbortController().signal, avisar() {}, recomendacionesActivas: () => true,
    learning: { getSession: () => null, listSessions: () => [] },
    inference: { async catalog() { return { slots: {} }; }, async complete() { throw new Error('sin inferencia'); } },
  } as unknown as Parameters<typeof crearEstudio>[0]);
  t.after(() => {
    estudio.detener();
    for (const [clave, valor] of [['ESTUDIO_KB_DIR', previo.kb], ['ESTUDIO_KBOL_DIR', previo.kbol], ['ESTUDIO_UV', previo.uv]] as const) {
      if (valor === undefined) delete process.env[clave]; else process.env[clave] = valor;
    }
    fs.rmSync(root, { recursive: true, force: true });
    fs.rmSync(kbDir, { recursive: true, force: true });
  });
  const call = async <T>(name: string, input?: unknown) => await estudio.operaciones[name]!(input) as T;
  const buscar = async (consulta: string) => {
    const tool = estudio.herramientas({ chatId: 'chat-1', agent: 'teacher' }).find(x => x.name === 'estudio_buscar')!;
    const r = await tool.execute('t', { consulta }, undefined as never) as { content: { text: string }[] };
    return r.content.map(c => c.text).join('\n');
  };
  return { estudio, call, buscar };
}

test('las operaciones de la fachada leen lo editable y editan; la búsqueda y el grafo leen lo nuevo y la referencia sigue resolviendo', async t => {
  const f = await fachada(t);
  assert.deepEqual(await f.call('kb-editable', { id: 'S-uno' }), { id: 'S-uno', tipo: 'sintesis', titulo: 'Atención', texto: 'Zarzaparrilla: lo que entiendo.' });
  assert.match(await f.buscar('zarzaparrilla'), /S-uno/);

  const r = await f.call<{ commit: string }>('kb-editar', { id: 'S-uno', texto: 'Mandarina: ahora lo entiendo mejor.' });
  assert.match(r.commit, /^[0-9a-f]{40}$/);
  assert.doesNotMatch(await f.buscar('zarzaparrilla'), /S-uno/);
  assert.match(await f.buscar('mandarina'), /S-uno/);

  await f.call('kb-editar', { id: 'E-red', nombre: 'Red neuronal', clase_entidad: 'Método' });
  const grafo = await f.call<{ nodos: { id: string; titulo: string }[]; aristas: { desde: string; hacia: string }[] }>('kb-grafo');
  assert.equal(grafo.nodos.find(n => n.id === 'E-red')!.titulo, 'Red neuronal');
  assert.ok(grafo.aristas.some(a => a.desde === 'S-uno' && a.hacia === 'E-red'), 'la síntesis sigue apuntando a la entidad');
  assert.deepEqual(await f.call('kb-entidades'), [{ id: 'E-red', nombre: 'Red neuronal', alias: [], clase: 'metodo' }]);
  await assert.rejects(f.call('kb-editar', { id: 'S-uno', texto: '' }), /must not be empty/);
});

test('el tutor no tiene ninguna herramienta de edición', async t => {
  const f = await fachada(t);
  for (const agent of ['prober', 'teacher', 'practice'] as const) {
    const nombres = f.estudio.herramientas({ chatId: 'chat-1', agent }).map(x => x.name);
    assert.deepEqual(nombres.filter(n => /edit|editar|modific|actualiz|renombr|update|rename/i.test(n)), []);
  }
});
