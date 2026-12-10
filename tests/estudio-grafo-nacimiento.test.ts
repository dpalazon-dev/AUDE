/**
 * Índice de nacimiento (grafo «Conocimiento», fase 2): dónde nace cada registro, qué unidades se le relacionan y las
 * claves de contexto que alimentan las áreas.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test, type TestContext } from 'node:test';
import { crearEstudio } from '../src/estudio/estudio.ts';
import { createDocumentService, documentConfig } from '../src/estudio/documents/incorporar.ts';
import type { StudyDocument } from '../src/estudio/documents/types.ts';
import { contextosParaAreas, planesDeUnidad, separarContexto, unidadesRelacionadas, type Nacimiento } from '../src/estudio/grafo/nacimiento.ts';
import type { NodoGrafo } from '../src/estudio/grafo/modelo.ts';
import { createGrafoService } from '../src/estudio/grafo/servicio.ts';
import { createKbService } from '../src/estudio/kb/service.ts';
import { ORIGINAL_SHA, tempAlmacen } from './estudio-documents-fixtures.ts';
import { fakeKbol, tempKb } from './estudio-kb-fixtures.ts';
import { plan, tema, tempStore, unit } from './estudio-study-fixtures.ts';

const AT = '2026-11-11T11:00:00.000Z';
const FACT = { documentId: 'd1', page: 1, quote: 'road networks is hard', afirmacion: 'Predecir el tráfico en redes viales es difícil.' };

async function setup(t: TestContext) {
  fakeKbol(t);
  const { almacen, estructuraSha } = tempAlmacen(t);
  const store = tempStore(t);
  store.saveDocument({
    id: 'd1', revision: 1, title: 'ModeloA paper', path: 'C:/p.pdf', status: 'listo', error: null, startedAt: '2026-11-11T10:00:00.000Z', finishedAt: '2026-11-11T10:02:00.000Z',
    original: { sha256: ORIGINAL_SHA, bytes: 22 }, doclingSha256: null, estructuraSha256: estructuraSha, paginas: 2, contraste: { recuerdo: 0.99, respaldo: 0.99, paginasSinTexto: [] }, revisar: [], areaId: null,
  }, null);
  const documents = createDocumentService(store, { config: { ...documentConfig({} as NodeJS.ProcessEnv), almacen }, now: () => AT, newId: () => 'x', signal: new AbortController().signal, onChange: () => {} });
  const repo = await tempKb(t);
  return { store, repo, kb: createKbService(store, repo, documents, () => AT) };
}

const documento = (id: string, sha256: string | null): StudyDocument => ({
  id, revision: 1, title: id, path: `C:/${id}.pdf`, status: 'listo', error: null, startedAt: AT, finishedAt: AT,
  original: sha256 ? { sha256, bytes: 1 } : null, doclingSha256: null, estructuraSha256: null, paginas: 1, contraste: null, revisar: [], areaId: null,
});
const nodo = (id: string, citas: string[] = []): NodoGrafo => ({ id, tipo: 'hecho', titulo: id, texto: id, citas, anteriores: [], apoyaEn: [], discutidoPor: [], discutidoAntes: [] });
const nacido = (id: string, contexto: Nacimiento['contexto']): Nacimiento => ({ id, revision: 1, creadoEn: AT, contexto });

test('capturar con contexto guarda el nacimiento de cada registro de conocimiento del borrador, no el de las fuentes', async t => {
  const f = await setup(t);
  const draft = await f.kb.captureFact({ ...FACT, entidades: [{ nombre: 'ModeloA', clase_entidad: 'metodo' }] }, 'estudiante', { unidadId: 'U1', chatId: 'c1' });
  const hecho = draft.records.find(x => x.record.type === 'fact')!.record.id;
  assert.equal(f.store.getNacimiento(hecho)?.contexto.unidadId, 'U1');
  assert.equal(f.store.getNacimiento(hecho)?.contexto.chatId, 'c1');
  const nodos = draft.records.filter(x => x.record.type === 'fact' || x.record.type === 'entity').map(x => x.record.id).sort();
  assert.equal(nodos.length, 2, 'el borrador crea un hecho y una entidad nueva');
  assert.deepEqual(f.store.listNacimientos().map(n => n.id).sort(), nodos, 'las fuentes que crea el borrador no nacen en ningún contexto');
});

test('sin contexto no guarda nada, y un contexto vacío tampoco', async t => {
  const f = await setup(t);
  await f.kb.captureFact(FACT, 'estudiante');
  await f.kb.captureFact({ ...FACT, afirmacion: 'Otra afirmación distinta.' }, 'estudiante', {});
  assert.deepEqual(f.store.listNacimientos(), []);
});

test('una pregunta y una síntesis nacen con el contexto que se les pasa', async t => {
  const f = await setup(t);
  const hecho = await f.kb.captureFact(FACT, 'estudiante');
  await f.kb.confirm({ draftIds: [hecho.id] });
  const id = hecho.records.find(x => x.record.type === 'fact')!.record.id;
  const pregunta = await f.kb.addQuestion({ titulo: '¿Y si?', texto: 'No se sabe.', subtipo: 'incognita', condicionCierre: 'Se mide.', basadaEn: [id] }, 'estudiante', { cuadernoId: 'N1' });
  const sintesis = await f.kb.addSynthesis({ titulo: 'Resumen', texto: 'Texto.', dependencias: [id] }, 'tutor', { unidadId: 'U2' });
  assert.equal(f.store.getNacimiento(pregunta.records[0]!.record.id)?.contexto.cuadernoId, 'N1');
  assert.equal(f.store.getNacimiento(sintesis.records[0]!.record.id)?.contexto.unidadId, 'U2');
});

test('un contexto inválido no deja borrador ni nacimientos', async t => {
  const f = await setup(t);
  await assert.rejects(f.kb.captureFact(FACT, 'estudiante', { unidadId: 'con espacios' }), /unidadId/);
  assert.deepEqual(f.store.listDrafts(), []);
  assert.deepEqual(f.store.listNacimientos(), []);
});

test('entrada con contexto desconocido falla con INVALID_INPUT', () => {
  assert.throws(() => separarContexto({ ...FACT, contexto: { otro: 1 } }), (e: { code?: string }) => e.code === 'INVALID_INPUT');
  const { entrada, contexto } = separarContexto({ ...FACT, contexto: { unidadId: 'U1' } });
  assert.deepEqual(contexto, { unidadId: 'U1' });
  assert.ok(!('contexto' in (entrada as object)), 'el contexto no llega a los campos del registro');
});

test('la operación kb-capturar-hecho rechaza un contexto desconocido y acepta uno válido', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'estudio-nacimiento-op-'));
  const kbDir = fs.mkdtempSync(path.join(os.tmpdir(), 'estudio-nacimiento-kb-'));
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
  await assert.rejects(
    async () => estudio.operaciones['kb-capturar-hecho']!({ ...FACT, contexto: { otro: 1 } }),
    (e: { code?: string }) => e.code === 'INVALID_INPUT',
  );
  // Con un contexto válido llega hasta el documento, que aquí no existe: el contexto no es lo que falla.
  await assert.rejects(
    async () => estudio.operaciones['kb-capturar-hecho']!({ ...FACT, contexto: { unidadId: 'U1' } }),
    (e: { message?: string }) => !/contexto/.test(e.message ?? ''),
  );
});

test('unidades relacionadas incluyen las inferidas por cita', () => {
  const datos = {
    fuentes: [{ id: 'F-1', sha256: 'aaa' }, { id: 'F-2', sha256: 'bbb' }],
    documentos: [documento('d1', 'aaa'), documento('d2', 'bbb'), documento('d3', null)],
    unidades: [
      unit({ id: 'U2', sources: [{ path: 'documento:d1' }] }),
      unit({ id: 'U3', sources: [{ path: 'documento:d2' }] }),
      unit({ id: 'U4', sources: [{ path: 'https://ejemplo.org', locator: 'x' }] }),
    ],
  };
  assert.deepEqual(unidadesRelacionadas('HE-1', { ...datos, nacimiento: null, citas: ['F-1'] }), ['U2']);
  assert.deepEqual(unidadesRelacionadas('HE-1', { ...datos, nacimiento: nacido('HE-1', { unidadId: 'U1' }), citas: ['F-1', 'F-2'] }), ['U1', 'U2', 'U3'], 'nacimiento más inferidas, ordenadas');
  assert.deepEqual(unidadesRelacionadas('HE-1', { ...datos, nacimiento: nacido('HE-1', { unidadId: 'U2' }), citas: ['F-1'] }), ['U2'], 'sin duplicados');
  assert.deepEqual(unidadesRelacionadas('HE-1', { ...datos, nacimiento: null, citas: ['F-9'] }), [], 'una cita que no es una fuente original no relaciona nada');
});

test('planes de una unidad salen de los temas vinculados', () => {
  const planes = [
    plan({ id: 'p2', elementos: [tema('a', { unitId: 'U1' })] }),
    plan({ id: 'p1', elementos: [tema('b', { unitId: 'U1' }), tema('c')] }),
    plan({ id: 'p3', elementos: [tema('d', { unitId: 'U9' })] }),
  ];
  assert.deepEqual(planesDeUnidad('U1', planes), ['p1', 'p2']);
  assert.deepEqual(planesDeUnidad('U0', planes), []);
});

test('contextosParaAreas emite unidad y cuaderno, nunca plan', () => {
  const nodos = [nodo('HE-1'), nodo('HE-2', ['F-1']), nodo('HE-3')];
  const mapa = contextosParaAreas(nodos, {
    nacimientos: new Map([['HE-1', nacido('HE-1', { unidadId: 'U1', cuadernoId: 'N1', chatId: 'c1', documentoId: 'd1' })]]),
    fuentes: [{ id: 'F-1', sha256: 'aaa' }], documentos: [documento('d1', 'aaa')], unidades: [unit({ id: 'U2', sources: [{ path: 'documento:d1' }] })],
  });
  assert.deepEqual(mapa.get('HE-1'), ['cuaderno:N1', 'unidad:U1']);
  assert.deepEqual(mapa.get('HE-2'), ['unidad:U2']);
  assert.equal(mapa.has('HE-3'), false);
  assert.ok([...mapa.values()].flat().every(c => /^(unidad|cuaderno):/.test(c)), 'ninguna clave plan:, chat: ni documento:');
});

test('contextosParaAreas omite la clave presente en más de la mitad de los nodos, desde 20 nodos', () => {
  const crear = (total: number, conUnidad: number) => {
    const nodos = Array.from({ length: total }, (_, i) => nodo(`HE-${i}`));
    const nacimientos = new Map(nodos.map((n, i) => [n.id, nacido(n.id, i < conUnidad ? { unidadId: 'U1', cuadernoId: `N${i % 2}` } : { cuadernoId: `N${i % 2}` })] as const));
    return contextosParaAreas(nodos, { nacimientos, fuentes: [], documentos: [], unidades: [] });
  };
  // 20 nodos: U1 en 11 (más de la mitad) se omite; N0 y N1 en 10 cada uno (justo la mitad) se conservan.
  const filtrado = crear(20, 11);
  assert.ok([...filtrado.values()].flat().every(c => c !== 'unidad:U1'), 'la clave que está en más de la mitad no discrimina');
  assert.deepEqual(filtrado.get('HE-0'), ['cuaderno:N0']);
  // 20 nodos con U1 en exactamente la mitad: se conserva.
  assert.deepEqual(crear(20, 10).get('HE-0'), ['cuaderno:N0', 'unidad:U1']);
  // Con menos de 20 nodos no se filtra nada, aunque la clave esté en todos.
  assert.deepEqual(crear(19, 19).get('HE-0'), ['cuaderno:N0', 'unidad:U1']);
});

test('el grafo ignora nacimientos de ids que no están en la base', () => {
  const registros = Array.from({ length: 3 }, (_, i) => ({ path: `kb/HE-${i}.md`, header: { id: `HE-${i}`, type: 'fact', title: `HE-${i}`, description: 'x' }, body: '' }));
  const base = { listUnits: () => [], listDocuments: () => [], listTasks: () => [], listAttempts: () => [], getExposures: () => null, getHechos: () => null };
  const reloj = { now: () => '2026-11-11T10:00:00.000Z', timeZone: 'Europe/Madrid', sustituciones: () => new Map<string, string>() };
  const sin = createGrafoService({ registros: () => registros, store: { ...base, listNacimientos: () => [] }, ...reloj }).lectura();
  const con = createGrafoService({
    registros: () => registros,
    store: { ...base, listNacimientos: () => [nacido('HE-descartado', { unidadId: 'U1' }), nacido('HE-0', { unidadId: 'U1' })] },
    ...reloj,
  }).lectura();
  assert.deepEqual(con.nodos.map(n => n.id), ['HE-0', 'HE-1', 'HE-2']);
  assert.ok(!con.nodos.some(n => n.id === 'HE-descartado'), 'el borrador descartado no es un nodo');
  assert.deepEqual(con.areas.map(a => a.miembros), sin.areas.map(a => a.miembros), 'un nacimiento suelto no cambia las áreas');
});

test('la lectura lleva en cada nodo sus unidades relacionadas y el cuaderno donde nació', () => {
  const registros = [0, 1].map(i => ({ path: `kb/HE-${i}.md`, header: { id: `HE-${i}`, type: 'fact', title: `HE-${i}`, description: 'x' }, body: '' }));
  const unidad = unit({ id: 'U1', title: 'Vectores' });
  const base = { listUnits: () => [unidad], listDocuments: () => [], listTasks: () => [], listAttempts: () => [], getExposures: () => null, getHechos: () => null };
  const { nodos } = createGrafoService({
    registros: () => registros, store: { ...base, listNacimientos: () => [nacido('HE-0', { unidadId: 'U1', cuadernoId: 'N1' })] },
    now: () => '2026-11-11T10:00:00.000Z', timeZone: 'Europe/Madrid', sustituciones: () => new Map(),
  }).lectura();
  assert.deepEqual(nodos.map(n => [n.id, n.unidades, n.cuadernoId]), [['HE-0', ['U1'], 'N1'], ['HE-1', [], null]]);
});
