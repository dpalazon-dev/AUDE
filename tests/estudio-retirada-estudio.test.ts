/**
 * Retirar un registro desde la fachada de Estudio (ticket 24): las operaciones de quien estudia, y qué pasa con lo que cuelga. El registro sale
 * de la búsqueda, del grafo y de lo que se entrega al generador; una id retirada en una tarea es inocua; el tutor no tiene herramienta para ello.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test, type TestContext } from 'node:test';
import { crearEstudio } from '../src/estudio/estudio.ts';
import { renderRecord } from '../src/estudio/kb/records.ts';
import { openKbRepo } from '../src/estudio/kb/repo.ts';
import { openStudyStore } from '../src/estudio/study/store.ts';
import { UV_FALSO, fakeKbol } from './estudio-kb-fixtures.ts';
import { NOW, unit } from './estudio-study-fixtures.ts';

const TAREA = { prompt: 'Explica la atención.', cues: ['c1', 'c2', 'c3', 'c4', 'c5'], reference: 'Actúa sobre los sensores.', rubric: ['Sensores'] };

const sintesis = (id: string, titulo: string, texto: string, dependencies: string[] = []) => ({
  id, type: 'synthesis', class: 'record', title: titulo, description: texto, scope: 'estudio', author: 'human:ana', events: [], sources: [], state: 'proposed', dependencies,
});

async function fachada(t: TestContext) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'estudio-retirada-'));
  const kbDir = fs.mkdtempSync(path.join(os.tmpdir(), 'estudio-retirada-kb-'));
  const previo = { kb: process.env.ESTUDIO_KB_DIR, kbol: process.env.ESTUDIO_KBOL_DIR };
  process.env.ESTUDIO_KB_DIR = kbDir;
  process.env.ESTUDIO_KBOL_DIR = kbDir;
  fakeKbol(t);
  const repo = openKbRepo({ kbDir, kbolDir: kbDir, uv: UV_FALSO }, () => NOW);
  await repo.ensureInitialized();
  await repo.commit([
    { path: 'kb/sintesis/S-flojo.md', text: renderRecord(sintesis('S-flojo', 'Atención flexible', 'Zarzaparrilla: lo que entiendo de la atención.') as never, '# Atención flexible') },
    { path: 'kb/sintesis/S-firme.md', text: renderRecord(sintesis('S-firme', 'Grafos estáticos', 'Mandarina: lo que entiendo de los grafos.') as never, '# Grafos estáticos') },
    { path: 'kb/sintesis/S-sobre.md', text: renderRecord(sintesis('S-sobre', 'Una síntesis sobre otra', 'Se apoya en la primera.', ['S-flojo']) as never, '# Una síntesis sobre otra') },
  ], 'Añade síntesis');
  const store = openStudyStore(path.join(root, 'data', 'study'));
  store.saveUnit(unit({ id: 'u1' }), null);
  store.saveNacimiento({ id: 'S-flojo', revision: 1, creadoEn: NOW, contexto: { unidadId: 'u1' } }, null);
  store.saveNacimiento({ id: 'S-firme', revision: 1, creadoEn: NOW, contexto: { unidadId: 'u1' } }, null);
  const prompts: string[] = [];
  const estudio = crearEstudio({
    dataDirectory: path.join(root, 'data'), signal: new AbortController().signal, avisar() {}, recomendacionesActivas: () => true,
    learning: { getSession: () => null, listSessions: () => [] },
    inference: {
      async catalog() { return { slots: { strong: { model: { provider: 'p', id: 'fuerte' } } } }; },
      async complete(r: { context: { messages: { content: string }[] } }) {
        prompts.push(r.context.messages.map(m => m.content).join('\n'));
        return { role: 'assistant', stopReason: 'stop', content: [{ type: 'text', text: JSON.stringify({ ...TAREA, registros: ['S-flojo', 'S-firme'] }) }] };
      },
    },
  } as unknown as Parameters<typeof crearEstudio>[0]);
  t.after(() => {
    estudio.detener();
    for (const [clave, valor] of [['ESTUDIO_KB_DIR', previo.kb], ['ESTUDIO_KBOL_DIR', previo.kbol]] as const) {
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
  return { estudio, store, repo, call, buscar, prompts };
}

test('las operaciones de la fachada listan los dependientes y rechazan la Retirada hasta resolverlos', async t => {
  const f = await fachada(t);
  const d = await f.call<{ registros: { id: string }[]; retirable: boolean }>('kb-dependientes', { id: 'S-flojo' });
  assert.deepEqual(d.registros.map(r => r.id), ['S-sobre']);
  assert.equal(d.retirable, false);
  await assert.rejects(f.call('kb-retirar', { id: 'S-flojo' }), /S-sobre/);
  assert.equal((await f.call<{ nodos: { id: string }[] }>('kb-grafo')).nodos.length, 3);
  await f.call('kb-retirar', { id: 'S-sobre' });
  const r = await f.call<{ commit: string }>('kb-retirar', { id: 'S-flojo' });
  assert.match(r.commit, /^[0-9a-f]{40}$/);
  assert.deepEqual((await f.call<{ nodos: { id: string }[] }>('kb-grafo')).nodos.map(n => n.id), ['S-firme']);
});

test('lo retirado sale de la búsqueda, del grafo y de lo que se entrega al generador; la tarea que lo declaraba sigue como estaba', async t => {
  const f = await fachada(t);
  await f.call('kb-retirar', { id: 'S-sobre' });
  assert.match(await f.buscar('zarzaparrilla'), /S-flojo/);
  const { attempt } = await f.call<{ attempt: { id: string; taskId: string } }>('empezar', { unitId: 'u1', confidence: 60 });
  assert.match(f.prompts[0]!, /- S-flojo: .*Zarzaparrilla/);
  const tarea = f.store.getTask(attempt.taskId)!;
  assert.deepEqual(tarea.registros, ['S-flojo', 'S-firme']);
  await f.call('abandonar', { attemptId: attempt.id });
  const intentoAntes = f.store.getAttempt(attempt.id);

  const r = await f.call<{ tareas: { id: string; unidadId: string }[] }>('kb-retirar', { id: 'S-flojo' });
  assert.deepEqual(r.tareas, [{ id: tarea.id, unidadId: 'u1' }], 'la tarea se señala');

  assert.doesNotMatch(await f.buscar('zarzaparrilla'), /S-flojo/);
  assert.match(await f.buscar('mandarina'), /S-firme/);
  const grafo = await f.call<{ nodos: { id: string; peldano: string }[] }>('kb-grafo');
  assert.deepEqual(grafo.nodos.map(n => n.id), ['S-firme']);
  assert.equal(await f.call('kb-nodo', { id: 'S-flojo' }), null);
  assert.deepEqual(f.store.getTask(tarea.id), tarea, 'la tarea no se toca');
  assert.deepEqual(f.store.getAttempt(attempt.id), intentoAntes, 'el Intento no se toca');

  // Una referencia colgante en la tarea no estorba: se genera otra tarea y el retirado no se entrega.
  await f.call('empezar', { unitId: 'u1', confidence: 60 });
  assert.doesNotMatch(f.prompts[1]!, /S-flojo|Zarzaparrilla/);
  assert.match(f.prompts[1]!, /- S-firme: .*Mandarina/);
});

test('el tutor no tiene ninguna herramienta de retirada', async t => {
  const f = await fachada(t);
  for (const agent of ['prober', 'teacher', 'practice'] as const) {
    const nombres = f.estudio.herramientas({ chatId: 'chat-1', agent }).map(x => x.name);
    assert.deepEqual(nombres.filter(n => /retir|retire|borr|elimin|delete|remove|dependient/i.test(n)), []);
  }
});

test('la lectura del intento señala, derivado y sin tocar nada, los registros de la tarea que ya no están en la base (retirados) o tienen sucesor (sustituidos)', async t => {
  const f = await fachada(t);
  const { attempt } = await f.call<{ attempt: { id: string; taskId: string } }>('empezar', { unitId: 'u1', confidence: 60 });
  type Lectura = { registrosSinVigencia: { id: string; estado: string; sustituidoEl: string | null }[] };
  const lee = () => f.call<Lectura>('intento', { attemptId: attempt.id }).then(l => l.registrosSinVigencia);
  assert.deepEqual(await lee(), [], 'con todo vigente no hay nada que señalar');
  const tarea = f.store.getTask(attempt.taskId)!;
  const intentoAntes = f.store.getAttempt(attempt.id);

  // Un sucesor de S-firme entra por git; retirar S-sobre (que nada más cita) refresca la lectura de la base.
  const nueva = { ...sintesis('S-nueva', 'Grafos dinámicos', 'Kiwi: lo que entiendo ahora de los grafos.'), supersedes: ['S-firme'] };
  await f.repo.commit([{ path: 'kb/sintesis/S-nueva.md', text: renderRecord(nueva as never, '# Grafos dinámicos') }], 'Confirma una síntesis\n\nSustituye S-firme por S-nueva');
  await f.call('kb-retirar', { id: 'S-sobre' });
  const sustituido = await lee();
  assert.deepEqual(sustituido.map(r => [r.id, r.estado]), [['S-firme', 'sustituido']]);
  assert.match(sustituido[0]!.sustituidoEl!, /^\d{4}-\d{2}-\d{2}T/, 'con la fecha del commit de la Sustitución');

  await f.call('kb-retirar', { id: 'S-flojo' });
  assert.deepEqual((await lee()).map(r => [r.id, r.estado, r.sustituidoEl === null]), [['S-flojo', 'retirado', true], ['S-firme', 'sustituido', false]]);
  assert.deepEqual(f.store.getTask(tarea.id), tarea, 'la tarea no se toca');
  assert.deepEqual(f.store.getAttempt(attempt.id), intentoAntes, 'el Intento no se toca');
});
