/**
 * Editar entidades, preguntas y síntesis en el sitio (ticket 26): el nombre, los alias y la clase de una entidad y el texto de una pregunta o
 * síntesis. Sin `supersedes`; cada edición es un commit y git guarda la versión anterior; las ids no cambian, así que las referencias siguen
 * resolviendo. Con el KBOL falso, que solo sustituye a `uv`; git corre de verdad.
 */
import assert from 'node:assert/strict';
import childProcess from 'node:child_process';
import { test, type TestContext } from 'node:test';
import { createDocumentService, documentConfig } from '../src/estudio/documents/incorporar.ts';
import { createKbService } from '../src/estudio/kb/service.ts';
import { ORIGINAL_SHA, tempAlmacen } from './estudio-documents-fixtures.ts';
import { fakeKbol, tempKb } from './estudio-kb-fixtures.ts';
import { tempStore } from './estudio-study-fixtures.ts';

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
  const kb = createKbService(store, repo, documents, () => AT);
  const git = (...args: string[]) => childProcess.execFileSync('git', args, { cwd: repo.config.kbDir, encoding: 'utf8' });
  const log = () => git('log', '--format=%B%x00').split('\0').map(m => m.trim()).filter(Boolean);
  const confirmar = async (draft: { id: string }) => { await kb.confirm({ draftIds: [draft.id] }); };
  /** Un hecho que afecta a una entidad; devuelve ambas ids. */
  const hechoConEntidad = async (entidad: Record<string, unknown> = { nombre: 'AlphaSet', clase_entidad: 'dataset', alias: ['alfa'] }) => {
    const draft = await kb.captureFact({ ...FACT, entidades: [entidad] }, 'estudiante');
    await confirmar(draft);
    const hecho = draft.records[0]!.record.id;
    return { hecho, entidad: (repo.get(hecho)!.header.affects as string[])[0]! };
  };
  return { store, repo, kb, git, log, confirmar, hechoConEntidad };
}

test('se edita el nombre, los alias y la clase de una entidad; la clase se normaliza y la id no cambia', async t => {
  const f = await setup(t);
  const { hecho, entidad: id } = await f.hechoConEntidad();
  const antes = f.log().length;
  const { commit } = await f.kb.edit({ id, nombre: 'AlphaSet v2', alias: ['alfa', 'Alfa Dos'], clase_entidad: '  Conjunto de Datos ' });
  const h = f.repo.get(id)!.header;
  assert.equal(h.name, 'AlphaSet v2');
  assert.equal(h.title, 'AlphaSet v2');
  assert.deepEqual(h.aliases, ['alfa', 'Alfa Dos']);
  assert.equal(h.entity_class, 'conjunto de datos');
  assert.equal(h.description, 'AlphaSet v2 (conjunto de datos).');
  assert.deepEqual(f.repo.get(hecho)!.header.affects, [id], 'el hecho sigue apuntando a la entidad');
  assert.deepEqual(f.kb.entities().find(e => e.id === id), { id, nombre: 'AlphaSet v2', alias: ['alfa', 'Alfa Dos'], clase: 'conjunto de datos' });
  assert.equal(f.log().length, antes + 1);
  assert.match(f.log()[0]!, new RegExp(`^Edita la entidad ${id}`));
  assert.equal(f.git('rev-parse', 'HEAD').trim(), commit);
  assert.equal(f.git('status', '--porcelain').trim(), '', 'el árbol queda limpio');
  // La versión anterior se recupera de git.
  assert.match(f.git('show', `HEAD~1:kb/entidades/${id}.md`), /name: AlphaSet\n/);
});

test('lo que no se manda no cambia: solo la clase, solo los alias', async t => {
  const f = await setup(t);
  const { entidad: id } = await f.hechoConEntidad();
  await f.kb.edit({ id, clase_entidad: '' });
  assert.equal(f.repo.get(id)!.header.entity_class, 'concepto', 'una clase en blanco es concepto, como al capturar');
  assert.equal(f.repo.get(id)!.header.name, 'AlphaSet');
  await f.kb.edit({ id, alias: [] });
  assert.deepEqual(f.repo.get(id)!.header.aliases, []);
  assert.equal(f.repo.get(id)!.header.entity_class, 'concepto');
  assert.deepEqual(f.kb.editable({ id }), { id, tipo: 'entidad', nombre: 'AlphaSet', alias: [], clase: 'concepto' });
});

test('el texto de una pregunta y de una síntesis se edita; lo que apuntan y su estado no cambian', async t => {
  const f = await setup(t);
  const { hecho } = await f.hechoConEntidad();
  const p = await f.kb.addQuestion({ titulo: '¿Y si…?', texto: 'Una duda.\n\nCon dos párrafos.', subtipo: 'incognita', condicionCierre: 'Cuando lo sepa.', afectaA: [hecho], basadaEn: [hecho] }, 'estudiante');
  await f.confirmar(p);
  const s = await f.kb.addSynthesis({ titulo: 'Tráfico', texto: 'Lo que entiendo.', dependencias: [hecho] }, 'estudiante');
  await f.confirmar(s);
  const pid = p.records[0]!.record.id, sid = s.records[0]!.record.id;
  const antes = { p: f.repo.get(pid)!.header, s: f.repo.get(sid)!.header };

  assert.deepEqual(f.kb.editable({ id: pid }), { id: pid, tipo: 'pregunta', titulo: '¿Y si…?', texto: 'Una duda.\n\nCon dos párrafos.' });
  assert.deepEqual(f.kb.editable({ id: sid }), { id: sid, tipo: 'sintesis', titulo: 'Tráfico', texto: 'Lo que entiendo.' });

  const n = f.log().length;
  await f.kb.edit({ id: pid, texto: 'Una duda mejor dicha.' });
  await f.kb.edit({ id: sid, titulo: 'Tráfico en redes', texto: 'Lo que entiendo ahora.' });
  assert.equal(f.log().length, n + 2, 'un commit por edición');
  assert.match(f.log()[1]!, new RegExp(`^Edita la pregunta ${pid}`));
  assert.match(f.log()[0]!, new RegExp(`^Edita la síntesis ${sid}`));

  const hp = f.repo.get(pid)!, hs = f.repo.get(sid)!;
  assert.equal(hp.header.title, '¿Y si…?', 'el título no se tocó');
  assert.equal(hp.header.description, 'Una duda mejor dicha.');
  assert.deepEqual(f.kb.editable({ id: pid }), { id: pid, tipo: 'pregunta', titulo: '¿Y si…?', texto: 'Una duda mejor dicha.' });
  assert.equal(hs.header.title, 'Tráfico en redes');
  assert.deepEqual(f.kb.editable({ id: sid }), { id: sid, tipo: 'sintesis', titulo: 'Tráfico en redes', texto: 'Lo que entiendo ahora.' });
  // Referencias, estado y resto de campos intactos; sin `supersedes`.
  const { title: _t, description: _d, ...restoP } = hp.header, { title: _t0, description: _d0, ...antesP } = antes.p;
  const { title: _t1, description: _d1, ...restoS } = hs.header, { title: _t2, description: _d2, ...antesS } = antes.s;
  assert.deepEqual(restoP, antesP);
  assert.deepEqual(restoS, antesS);
  assert.equal('supersedes' in hp.header || 'supersedes' in hs.header, false);
  assert.match(f.git('show', `HEAD~2:kb/preguntas/${pid}.md`), /Una duda\.\n\nCon dos párrafos\./);
});

test('un nombre o alias que colisiona con otra entidad de otra clase se rechaza, y nada cambia', async t => {
  const f = await setup(t);
  const { entidad: a } = await f.hechoConEntidad({ nombre: 'AlphaSet', clase_entidad: 'dataset', alias: ['alfa'] });
  const draft = await f.kb.captureFact({ ...FACT, afirmacion: 'Otra cosa distinta sobre el tráfico.', entidades: [{ nombre: 'BetaNet', clase_entidad: 'metodo' }] }, 'estudiante');
  await f.confirmar(draft);
  const b = (f.repo.get(draft.records[0]!.record.id)!.header.affects as string[])[0]!;
  const antes = f.log();

  await assert.rejects(f.kb.edit({ id: b, nombre: 'ALFA' }), (e: Error) => e.message.includes('metodo') === false && e.message.includes(a) && /dataset/.test(e.message));
  await assert.rejects(f.kb.edit({ id: b, alias: ['alphaset'] }), (e: Error) => e.message.includes(a));
  assert.deepEqual(f.log(), antes, 'no hay commit');
  assert.equal(f.repo.get(b)!.header.name, 'BetaNet');

  // Con la misma clase no es una colisión de clases (fusionar duplicadas queda fuera: se permite, no se fusiona).
  await f.kb.edit({ id: b, clase_entidad: 'dataset', nombre: 'alfa' });
  assert.equal(f.repo.get(b)!.header.name, 'alfa');
  // Cambiar la clase de una entidad cuyo nombre otra comparte también choca.
  await assert.rejects(f.kb.edit({ id: b, clase_entidad: 'metodo' }), (e: Error) => e.message.includes(a));
  assert.equal(f.repo.get(b)!.header.entity_class, 'dataset');
});

test('una entidad que espera en un Borrador cuenta para la colisión', async t => {
  const f = await setup(t);
  const { entidad: a } = await f.hechoConEntidad();
  await f.kb.captureFact({ ...FACT, afirmacion: 'Un hecho por confirmar.', entidades: [{ nombre: 'Gamma', clase_entidad: 'metrica' }] }, 'estudiante');
  await assert.rejects(f.kb.edit({ id: a, nombre: 'gamma' }), /metrica/);
});

test('solo se editan entidades, preguntas y síntesis, y solo los campos de cada una', async t => {
  const f = await setup(t);
  const { hecho, entidad } = await f.hechoConEntidad();
  const s = await f.kb.addSynthesis({ titulo: 'S', texto: 'Texto.', dependencias: [hecho] }, 'estudiante');
  await f.confirmar(s);
  const sid = s.records[0]!.record.id;
  const fuente = f.repo.list().find(r => r.header.type === 'source')!.header.id as string;
  assert.throws(() => f.kb.edit({ id: hecho, afirmacion: 'otra' }), /not allowed/);
  await assert.rejects(f.kb.edit({ id: hecho, titulo: 'x' }), /un hecho confirmado no se edita/);
  await assert.rejects(f.kb.edit({ id: fuente, titulo: 'x' }), /fuente/);
  await assert.rejects(f.kb.edit({ id: f.repo.owner().persona, titulo: 'x' }), /persona/);
  await assert.rejects(f.kb.edit({ id: 'ENT-nope', nombre: 'x' }), /no existe/);
  await assert.rejects(f.kb.edit({ id: entidad, titulo: 'x' }), /not allowed/);
  await assert.rejects(f.kb.edit({ id: sid, nombre: 'x' }), /not allowed/);
  assert.throws(() => f.kb.edit({ id: sid, dependencias: [] }), /not allowed/);
  await assert.rejects(f.kb.edit({ id: entidad, nombre: '  ' }), /must not be empty/);
  await assert.rejects(f.kb.edit({ id: sid, texto: '' }), /must not be empty/);
  await assert.rejects(f.kb.edit({ id: entidad }), /nada que cambiar/);
  await assert.rejects(f.kb.edit({ id: entidad, nombre: 'AlphaSet', clase_entidad: 'Dataset' }), /nada que cambiar/);
  assert.throws(() => f.kb.edit({ otro: 1 }), /not allowed/);
  assert.throws(() => f.kb.editable({ id: 'FACT-nope' }), /no existe/);
  assert.throws(() => f.kb.editable({ id: hecho }), /un hecho/);
});

test('si KBOL rechaza la versión editada, el registro queda como estaba y no hay commit', async t => {
  const f = await setup(t);
  const { entidad: id } = await f.hechoConEntidad();
  const antes = f.log();
  const texto = f.git('show', `HEAD:kb/entidades/${id}.md`);
  await assert.rejects(f.kb.edit({ id, nombre: 'INVALIDO' }), /KBOL rechaza/);
  assert.deepEqual(f.log(), antes);
  assert.equal(f.git('show', `HEAD:kb/entidades/${id}.md`), texto);
  assert.equal(f.git('status', '--porcelain').trim(), '');
  assert.equal(f.repo.get(id)!.header.name, 'AlphaSet');
});
