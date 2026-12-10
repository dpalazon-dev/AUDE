/**
 * Discutido (ticket 25): fuentes que discrepan conviven sin ocultar ninguna. «Discutido» no es una operación ni un estado guardado: es una lectura
 * derivada por regla de los registros que afecta una pregunta de discrepancia abierta (ADR 0012). La pregunta la escribe quien estudia, se retira con
 * la Retirada, y el flujo de sustituir un hecho discutido la ofrece. El tutor no tiene herramienta para abrirla ni propone sustituir por discrepancia.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test, type TestContext } from 'node:test';
import { crearEstudio } from '../src/estudio/estudio.ts';
import type { DetalleNodo, LecturaGrafo } from '../src/estudio/grafo/servicio.ts';
import { renderRecord } from '../src/estudio/kb/records.ts';
import { openKbRepo } from '../src/estudio/kb/repo.ts';
import { UV_FALSO, fakeKbol } from './estudio-kb-fixtures.ts';
import { NOW } from './estudio-study-fixtures.ts';

const hecho = (id: string, texto: string, extra: Record<string, unknown> = {}) => ({
  id, type: 'fact', class: 'record', title: texto, description: texto, scope: 'estudio', author: 'human:ana', events: [], sources: [], state: 'proposed', claim: texto, ...extra,
});

async function fachada(t: TestContext) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'estudio-discutido-'));
  const kbDir = fs.mkdtempSync(path.join(os.tmpdir(), 'estudio-discutido-kb-'));
  const previo = { kb: process.env.ESTUDIO_KB_DIR, kbol: process.env.ESTUDIO_KBOL_DIR, uv: process.env.ESTUDIO_UV };
  process.env.ESTUDIO_KB_DIR = kbDir;
  process.env.ESTUDIO_KBOL_DIR = kbDir;
  process.env.ESTUDIO_UV = UV_FALSO;
  fakeKbol(t);
  const repo = openKbRepo({ kbDir, kbolDir: kbDir, uv: UV_FALSO }, () => NOW);
  await repo.ensureInitialized();
  const escribe = (registros: ReturnType<typeof hecho>[], mensaje: string) =>
    repo.commit(registros.map(r => ({ path: `kb/hechos/${r.id}.md`, text: renderRecord(r as never, `# ${r.title}`) })), mensaje);
  await escribe([hecho('F-a', 'El umbral es 0,5.'), hecho('F-b', 'El umbral es 0,7.'), hecho('F-c', 'Otro hecho sin relación.')], 'Añade hechos');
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
  /** Quien estudia escribe una pregunta y la confirma: el camino de siempre, sin operación nueva. */
  const pregunta = async (subtipo: 'discrepancia' | 'incognita', afectaA: string[], titulo = '¿Qué umbral vale?') => {
    const draft = await call<{ id: string; records: { record: { id: string } }[] }>('kb-pregunta', { titulo, texto: 'Dos lecturas distintas.', subtipo, condicionCierre: 'Cuando decida cuál sostengo.', afectaA });
    await call('kb-confirmar', { draftIds: [draft.id] });
    return draft.records[0]!.record.id;
  };
  const nodo = (id: string) => call<DetalleNodo | null>('kb-nodo', { id });
  return { estudio, repo, escribe, call, pregunta, nodo };
}

test('una pregunta de discrepancia abierta que afecta a dos hechos los muestra discutidos, sin tocarlos y sin ocultar ninguno', async t => {
  const f = await fachada(t);
  const antes = { a: f.repo.get('F-a'), b: f.repo.get('F-b') };
  const q = await f.pregunta('discrepancia', ['F-a', 'F-b']);
  const grafo = await f.call<LecturaGrafo>('kb-grafo');
  const discutido = Object.fromEntries(grafo.nodos.map(n => [n.id, n.discutidoPor]));
  assert.deepEqual(discutido, { 'F-a': [q], 'F-b': [q], 'F-c': [], [q]: [] });
  assert.deepEqual((await f.nodo('F-a'))!.discutidoPor, [{ id: q, titulo: '¿Qué umbral vale?' }]);
  assert.deepEqual(f.repo.get('F-a'), antes.a, 'es una lectura: el registro no cambia');
  assert.deepEqual(f.repo.get('F-b'), antes.b);
  assert.deepEqual(f.repo.get(q)!.header.affects, ['F-a', 'F-b'], 'la pregunta conserva lo que afecta');
});

test('una incógnita no marca nada como discutido', async t => {
  const f = await fachada(t);
  await f.pregunta('incognita', ['F-a']);
  assert.deepEqual((await f.nodo('F-a'))!.discutidoPor, []);
});

test('al sustituir un hecho discutido se ofrece retirar la pregunta; el otro hecho sigue discutido y la Retirada resuelve la discusión', async t => {
  const f = await fachada(t);
  const q = await f.pregunta('discrepancia', ['F-a', 'F-b']);
  await f.escribe([hecho('F-a2', 'El umbral es 0,6.', { supersedes: ['F-a'] })], 'Sustituye F-a por F-a2');
  const nuevo = (await f.nodo('F-a2'))!;
  assert.deepEqual([nuevo.discutidoPor, nuevo.discutidoAntes], [[], [{ id: q, titulo: '¿Qué umbral vale?' }]], 'el sucesor ofrece retirar la pregunta que discutía al anterior');
  assert.equal((await f.nodo('F-b'))!.discutidoPor.length, 1, 'entre fuentes que discrepan no se sustituye: el otro hecho sigue discutido');

  assert.equal((await f.call<{ retirable: boolean }>('kb-dependientes', { id: q })).retirable, true);
  const { commit } = await f.call<{ commit: string }>('kb-retirar', { id: q });
  assert.match(commit, /^[0-9a-f]{40}$/);
  assert.deepEqual([(await f.nodo('F-a2'))!.discutidoAntes, (await f.nodo('F-b'))!.discutidoPor], [[], []]);
});

test('el tutor no tiene herramienta para abrir la pregunta de discrepancia y se le dice que no sustituya entre fuentes que discrepan', async t => {
  const f = await fachada(t);
  for (const agent of ['prober', 'teacher', 'practice'] as const) {
    const tools = f.estudio.herramientas({ chatId: 'chat-1', agent });
    assert.deepEqual(tools.map(x => x.name).filter(n => /pregunta|question|discrep|dispute/i.test(n)), []);
    const proponer = tools.find(x => x.name === 'estudio_proponer_hecho');
    if (proponer) assert.match(JSON.stringify(proponer.parameters), /Do not use it for sources that disagree/);
  }
});
