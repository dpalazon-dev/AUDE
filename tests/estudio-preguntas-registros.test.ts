import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { crearEstudio } from '../src/estudio/estudio.ts';
import { FOLDER } from '../src/estudio/kb/types.ts';
import { renderRecord } from '../src/estudio/kb/records.ts';
import { openStudyStore } from '../src/estudio/study/store.ts';
import { estructura, ORIGINAL_SHA, tempAlmacen } from './estudio-documents-fixtures.ts';
import { NOW, unit } from './estudio-study-fixtures.ts';

// El cableado de `registros` del generador de preguntas en `crearEstudio`: qué registros KBOL llegan al modelo.
test('el generador recibe los hechos que citan la fuente original del documento y las síntesis de la unidad', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'estudio-preguntas-reg-'));
  const kbDir = fs.mkdtempSync(path.join(os.tmpdir(), 'estudio-preguntas-kb-'));
  const { almacen, estructuraSha } = tempAlmacen(t);
  const previo = { kb: process.env.ESTUDIO_KB_DIR, almacen: process.env.KBOL_ALMACEN };
  process.env.ESTUDIO_KB_DIR = kbDir;
  process.env.KBOL_ALMACEN = almacen;

  const escribir = (header: Record<string, unknown>) => {
    const dir = path.join(kbDir, 'kb', FOLDER[header.type as keyof typeof FOLDER]);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, `${header.id}.md`), renderRecord({ ...header, title: header.title ?? header.id, description: header.description ?? header.id } as never, `# ${header.id}`));
  };
  escribir({ id: 'SRC-orig', type: 'source', subtype: 'original', sha256: ORIGINAL_SHA });
  escribir({ id: 'SRC-otra', type: 'source', subtype: 'original', sha256: 'f'.repeat(64) });
  escribir({ id: 'H-citado', type: 'fact', title: 'Citado', claim: 'La atención actúa sobre los sensores', based_on: ['SRC-orig'] });
  escribir({ id: 'H-ajeno', type: 'fact', title: 'Ajeno', claim: 'Otro documento', based_on: ['SRC-otra'] });
  escribir({ id: 'S-unidad', type: 'synthesis', title: 'De la unidad', description: 'Síntesis nacida en la unidad', dependencies: [] });
  escribir({ id: 'S-otra', type: 'synthesis', title: 'De otra unidad', description: 'Síntesis ajena', dependencies: [] });

  const store = openStudyStore(path.join(root, 'data', 'study'));
  store.saveDocument({
    id: 'd1', revision: 1, title: 'ModeloA paper', path: 'C:/p.pdf', status: 'listo', error: null, startedAt: NOW, finishedAt: NOW,
    original: { sha256: ORIGINAL_SHA, bytes: 22 }, doclingSha256: null, estructuraSha256: estructuraSha, paginas: 2, contraste: null, revisar: [], areaId: null,
  } as never, null);
  store.saveUnit(unit({ id: 'u1', sources: [{ path: 'documento:d1' }] }), null);
  store.saveUnit(unit({ id: 'u2', title: 'Otra' }), null);
  store.saveHechos({ id: 'u1', revision: 1, hechos: [{ tipo: 'fuente-trabajada', fecha: '2026-11-10T09:00:00.000Z', documentoId: 'd1', capturas: 1 }, { tipo: 'cierre-bloque', fecha: '2026-11-10T10:00:00.000Z', chatId: null }] } as never, null);
  store.saveNacimiento({ id: 'S-unidad', revision: 1, creadoEn: NOW, contexto: { unidadId: 'u1' } }, null);
  store.saveNacimiento({ id: 'S-otra', revision: 1, creadoEn: NOW, contexto: { unidadId: 'u2' } }, null);

  const prompts: string[] = [];
  const estudio = crearEstudio({
    dataDirectory: path.join(root, 'data'), signal: new AbortController().signal, avisar() {}, recomendacionesActivas: () => true,
    learning: { getSession: () => null, listSessions: () => [] },
    inference: {
      async catalog() { return { slots: { strong: { model: { provider: 'p', id: 'fuerte' } } } }; },
      async complete(r: { context: { messages: { content: string }[] } }) {
        prompts.push(r.context.messages.map(m => m.content).join('\n'));
        return { role: 'assistant', stopReason: 'stop', content: [{ type: 'text', text: JSON.stringify({ preguntas: [{ pregunta: '¿Qué?', respuesta: 'Eso', registros: ['H-citado', 'H-ajeno'] }] }) }] };
      },
    },
  } as unknown as Parameters<typeof crearEstudio>[0]);
  t.after(() => {
    estudio.detener();
    for (const [k, v] of [['ESTUDIO_KB_DIR', previo.kb], ['KBOL_ALMACEN', previo.almacen]] as const) if (v === undefined) delete process.env[k]; else process.env[k] = v;
    fs.rmSync(root, { recursive: true, force: true });
    fs.rmSync(kbDir, { recursive: true, force: true });
  });

  const { cuaderno } = await estudio.operaciones['generar-preguntas']!({ unitId: 'u1', documentId: 'd1' }) as { cuaderno: { blocks: { registros?: string[] }[] } };
  const bloque = prompts[0]!.match(/<registros>\n([\s\S]*?)\n<\/registros>/)![1]!;
  assert.deepEqual(bloque.split('\n').map(l => l.split(':')[0]), ['- H-citado', '- S-unidad']);
  assert.deepEqual(cuaderno.blocks.map(b => b.registros), [['H-citado']], 'un id que el modelo cita pero no se entregó se descarta');
});

test('el generador no recibe un hecho sustituido, solo su versión vigente, y el id del anterior que el modelo cite se descarta', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'estudio-preguntas-sust-'));
  const kbDir = fs.mkdtempSync(path.join(os.tmpdir(), 'estudio-preguntas-sust-kb-'));
  const { almacen, estructuraSha } = tempAlmacen(t);
  const previo = { kb: process.env.ESTUDIO_KB_DIR, almacen: process.env.KBOL_ALMACEN };
  process.env.ESTUDIO_KB_DIR = kbDir;
  process.env.KBOL_ALMACEN = almacen;
  const escribir = (header: Record<string, unknown>) => {
    const dir = path.join(kbDir, 'kb', FOLDER[header.type as keyof typeof FOLDER]);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, `${header.id}.md`), renderRecord({ ...header, title: header.title ?? header.id, description: header.description ?? header.id } as never, `# ${header.id}`));
  };
  escribir({ id: 'SRC-orig', type: 'source', subtype: 'original', sha256: ORIGINAL_SHA });
  escribir({ id: 'H-viejo', type: 'fact', title: 'Viejo', claim: 'El umbral es fijo', based_on: ['SRC-orig'] });
  escribir({ id: 'H-nuevo', type: 'fact', title: 'Nuevo', claim: 'El umbral se adapta', based_on: ['SRC-orig'], supersedes: ['H-viejo'] });
  const store = openStudyStore(path.join(root, 'data', 'study'));
  store.saveDocument({
    id: 'd1', revision: 1, title: 'ModeloA paper', path: 'C:/p.pdf', status: 'listo', error: null, startedAt: NOW, finishedAt: NOW,
    original: { sha256: ORIGINAL_SHA, bytes: 22 }, doclingSha256: null, estructuraSha256: estructuraSha, paginas: 2, contraste: null, revisar: [], areaId: null,
  } as never, null);
  store.saveUnit(unit({ id: 'u1', sources: [{ path: 'documento:d1' }] }), null);
  store.saveHechos({ id: 'u1', revision: 1, hechos: [{ tipo: 'fuente-trabajada', fecha: '2026-11-10T09:00:00.000Z', documentoId: 'd1', capturas: 1 }, { tipo: 'cierre-bloque', fecha: '2026-11-10T10:00:00.000Z', chatId: null }] } as never, null);

  const prompts: string[] = [];
  const estudio = crearEstudio({
    dataDirectory: path.join(root, 'data'), signal: new AbortController().signal, avisar() {}, recomendacionesActivas: () => true,
    learning: { getSession: () => null, listSessions: () => [] },
    inference: {
      async catalog() { return { slots: { strong: { model: { provider: 'p', id: 'fuerte' } } } }; },
      async complete(r: { context: { messages: { content: string }[] } }) {
        prompts.push(r.context.messages.map(m => m.content).join('\n'));
        return { role: 'assistant', stopReason: 'stop', content: [{ type: 'text', text: JSON.stringify({ preguntas: [{ pregunta: '¿Qué?', respuesta: 'Eso', registros: ['H-viejo', 'H-nuevo'] }] }) }] };
      },
    },
  } as unknown as Parameters<typeof crearEstudio>[0]);
  t.after(() => {
    estudio.detener();
    for (const [k, v] of [['ESTUDIO_KB_DIR', previo.kb], ['KBOL_ALMACEN', previo.almacen]] as const) if (v === undefined) delete process.env[k]; else process.env[k] = v;
    fs.rmSync(root, { recursive: true, force: true });
    fs.rmSync(kbDir, { recursive: true, force: true });
  });

  const { cuaderno } = await estudio.operaciones['generar-preguntas']!({ unitId: 'u1', documentId: 'd1' }) as { cuaderno: { blocks: { registros?: string[] }[] } };
  const bloque = prompts[0]!.match(/<registros>\n([\s\S]*?)\n<\/registros>/)![1]!;
  assert.deepEqual(bloque.split('\n').map(l => l.split(':')[0]), ['- H-nuevo']);
  assert.deepEqual(cuaderno.blocks.map(b => b.registros), [['H-nuevo']]);
});
