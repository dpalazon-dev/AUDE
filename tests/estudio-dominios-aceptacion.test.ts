/**
 * A new Domain needs no change (ticket 45, spec «Testing Decisions»). Three Domains walk the same eight steps through the Estudio facade, with
 * the model simulated, a temporary data folder and KBOL faked at its boundary: the one the app already served (technical and research), a
 * second one of distributed systems (a PDF article, an HTML page, code) and a third one, the grammar of a language and the learner's written
 * production of it (a reference with no article structure, procedural knowledge, a correction judged by the model).
 *
 * Nothing here is configured per Domain: no class list, no instruction, no option. If a Domain only passed by changing the app, it would be a
 * finding, not something to patch in the test. The steps: need, consulting what exists, sources, concepts, structures, validation, persisting
 * and correcting afterwards.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test, type TestContext } from 'node:test';
import { crearEstudio } from '../src/estudio/estudio.ts';
import { STUDY_INSTRUCTIONS, TEACH_INSTRUCTIONS } from '../src/estudio/instructions.ts';
import { openKbRepo } from '../src/estudio/kb/repo.ts';
import { DOMINIOS, fakeExternos, prepararFuente, type Dominio, type Fuente, type Sitio } from './estudio-dominios-fixtures.ts';
import { UV_FALSO } from './estudio-kb-fixtures.ts';

const AT = '2026-11-11T11:00:00.000Z';
const TAREA = { prompt: 'Escribe cinco pasados.', cues: ['c1', 'c2', 'c3', 'c4', 'c5'], reference: 'La referencia.', rubric: ['Aplica la regla'], registros: [] };
const JUICIO = { fidelity: 2, failureType: 'precision', rationale: 'Aplica la regla, pero falla en los irregulares.' };

interface Llamada { system: string; user: string }

async function fachada(t: TestContext, dominio: Dominio) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'estudio-dominios-'));
  const kbDir = path.join(root, 'kb');
  const kbolDir = path.join(root, 'kbol');
  const almacen = path.join(root, 'almacen');
  fs.mkdirSync(kbDir);
  fs.mkdirSync(path.join(kbolDir, 'tools', 'di', '.venv'), { recursive: true });
  fs.writeFileSync(path.join(kbolDir, 'tools', 'di', '.venv', 'pyvenv.cfg'), 'home = x');
  const previo = Object.fromEntries(['ESTUDIO_KB_DIR', 'ESTUDIO_KBOL_DIR', 'ESTUDIO_UV', 'KBOL_ALMACEN'].map(k => [k, process.env[k]]));
  Object.assign(process.env, { ESTUDIO_KB_DIR: kbDir, ESTUDIO_KBOL_DIR: kbolDir, ESTUDIO_UV: UV_FALSO, KBOL_ALMACEN: almacen });

  const conversiones = new Map<string, string>();
  const rutas = new Map<Fuente, string>();
  for (const fuente of dominio.fuentes) {
    const preparada = prepararFuente(fuente, root, almacen);
    rutas.set(fuente, preparada.ruta);
    if (preparada.stdout) conversiones.set(preparada.ruta, preparada.stdout);
  }
  fakeExternos(t, file => conversiones.get(file));

  const llamadas: Llamada[] = [];
  const estudio = crearEstudio({
    dataDirectory: path.join(root, 'data'), signal: new AbortController().signal, avisar() {}, recomendacionesActivas: () => true,
    learning: { getSession: () => null, listSessions: () => [] },
    inference: {
      async catalog() { return { slots: { strong: { model: { provider: 'test', id: 'strong' } } } }; },
      async complete(request: { context: { systemPrompt: string; messages: { content: unknown }[] } }) {
        const system = request.context.systemPrompt;
        llamadas.push({ system, user: String(request.context.messages[0]?.content) });
        const json = system.includes('generador de tareas') ? TAREA : JUICIO;
        return { stopReason: 'stop', content: [{ type: 'text', text: JSON.stringify(json) }] };
      },
    },
  } as unknown as Parameters<typeof crearEstudio>[0]);
  t.after(() => {
    estudio.detener();
    for (const [clave, valor] of Object.entries(previo)) { if (valor === undefined) delete process.env[clave]; else process.env[clave] = valor; }
    fs.rmSync(root, { recursive: true, force: true });
  });

  const call = async <T>(name: string, input?: unknown) => await estudio.operaciones[name]!(input) as T;
  const tool = (name: string) => estudio.herramientas({ chatId: 'chat-1', agent: 'teacher' }).find(x => x.name === name)!;
  const ejecutar = async (name: string, input: Record<string, unknown>) => await tool(name).execute('call', input as never) as { content: { text: string }[]; details: { draftId?: string }; isError?: boolean };
  const repo = () => openKbRepo({ kbDir, kbolDir, uv: UV_FALSO }, () => AT);

  /** Incorporates every source and waits until they are all ready: the app does it in the background. */
  const incorporar = async () => {
    const ids = new Map<Fuente, string>();
    for (const fuente of dominio.fuentes) ids.set(fuente, (await call<{ id: string }>('incorporar-documento', { path: rutas.get(fuente), title: fuente.titulo })).id);
    for (let i = 0; i < 400; i++) {
      const documentos = await call<{ status: string; error: string | null }[]>('documentos');
      const fallido = documentos.find(d => d.status === 'error');
      if (fallido) assert.fail(`a source did not incorporate: ${fallido.error}`);
      if (documentos.length === ids.size && documentos.every(d => d.status === 'listo')) return ids;
      await new Promise(resolve => setTimeout(resolve, 25));
    }
    return assert.fail('the sources were not incorporated in time');
  };
  /** The tutor proposes a fact of `fuente` (the `entidad` of its fact unless others are given); returns the tool's answer and its draft. */
  const proponer = async (ids: Map<Fuente, string>, fuente: Fuente, extra: Record<string, unknown> = {}) => {
    const { entidad, afirmacion, quote, page, lines } = fuente.hecho;
    return await ejecutar('estudio_proponer_hecho', {
      documentId: ids.get(fuente), quote, afirmacion, ...(page ? { page } : {}), ...(lines ? { lines } : {}),
      entidades: [{ nombre: entidad.nombre, clase_entidad: entidad.clase, ...(entidad.alias ? { alias: entidad.alias } : {}) }], ...extra,
    });
  };
  const confirmar = async (...draftIds: string[]) => await call('kb-confirmar', { draftIds });
  const borradores = async () => (await call<{ borradores: { id: string }[] }>('por-decidir')).borradores;
  return { estudio, call, tool, ejecutar, repo, incorporar, proponer, confirmar, borradores, llamadas };
}
type F = Awaited<ReturnType<typeof fachada>>;

const draftId = (r: { details: { draftId?: string } }) => r.details.draftId!;
const sitio = (s: Sitio) => s.page ? `page ${s.page}` : `lines ${s.lines!.start}${s.lines!.end ? `-${s.lines!.end}` : ''}`;
/** What the tutor reads about the class of an entity in the tool that proposes a fact. */
const claseEntidad = (f: F) => (f.tool('estudio_proponer_hecho').parameters as { properties: { entidades: { items: { properties: { clase_entidad: { description: string; enum?: string[] } } } } } }).properties.entidades.items.properties.clase_entidad;
const claseDescripcion = (f: F) => claseEntidad(f).description;
/** The class a tutor's entity is stored with once confirmed. */
const claseGuardada = (f: F, nombre: string) => f.repo().list().map(r => r.header).find(h => h.type === 'entity' && h.name === nombre)?.entity_class;

for (const dominio of DOMINIOS) {
  const [principal] = dominio.fuentes as [Fuente, ...Fuente[]];

  test(`${dominio.nombre}: the need becomes a unit, and consulting before incorporating finds nothing`, async t => {
    const f = await fachada(t, dominio);
    // 1. Identify the need: a plan, a tema and the unit that works on it, with its Capacidad and Criterio; what the learner decides.
    const plan = await f.call<{ id: string; revision: number }>('crear-plan', { goal: dominio.objetivo });
    await f.call('cambiar-plan', { id: plan.id, expectedRevision: plan.revision, ops: [{ op: 'add', tipo: 'tema', titulo: dominio.tema }] });
    const tema = (await f.call<{ plans: { elementos: { id: string }[] }[] }>('estado')).plans[0]!.elementos[0]!;
    const unidad = await f.call<{ id: string; revision: number }>('trabajar-tema', { planId: plan.id, elementoId: tema.id });
    await f.call('editar-unidad', { id: unidad.id, expectedRevision: unidad.revision, ...dominio.unidad });
    const leida = await f.call<{ tipo: string; practica: string; capacidad: string }>('unidad', { id: unidad.id });
    assert.deepEqual([leida.tipo, leida.practica, leida.capacidad], [dominio.unidad.kind, dominio.unidad.policy, dominio.unidad.capability]);

    // 2. Consult what already exists: the tutor reads the plan and searches; an empty base says so and shows no class to reuse.
    assert.match((await f.ejecutar('estudio_estado', {})).content[0]!.text, new RegExp(dominio.tema));
    assert.match((await f.ejecutar('estudio_buscar', { consulta: principal.hecho.quote })).content[0]!.text, /empty/);
    assert.match(claseDescripcion(f), /In use: none yet/);
  });

  test(`${dominio.nombre}: every source is incorporated and read, and the tutor's facts cite it by page or by lines`, async t => {
    const f = await fachada(t, dominio);
    const ids = await f.incorporar();

    // 3. Incorporate the sources: each format is read the way it is cited, and the search finds its text.
    const lineas = dominio.fuentes.filter(x => x.hecho.lines);
    for (const fuente of lineas) {
      const lectura = await f.call<{ total: number; lines: string[] }>('lineas', { id: ids.get(fuente) });
      assert.ok(lectura.lines.some(l => l.includes(fuente.hecho.quote.split(' ').slice(0, 3).join(' '))), `${fuente.titulo} is read by lines`);
    }
    for (const fuente of dominio.fuentes.filter(x => x.hecho.page)) assert.ok((await f.call<{ blocks: unknown[] }>('pagina', { id: ids.get(fuente), page: fuente.hecho.page })).blocks.length > 0);
    for (const fuente of dominio.fuentes) assert.doesNotMatch((await f.ejecutar('estudio_buscar', { consulta: fuente.hecho.quote })).content[0]!.text, /empty|No matches/, `${fuente.formato}: its text is searchable`);

    // 4. Extract concepts: the tutor proposes a fact per source with an entity of a class nobody declared; the quote is verified where it is cited.
    const pendientes: string[] = [];
    for (const fuente of dominio.fuentes) {
      const r = await f.proponer(ids, fuente);
      assert.equal(r.isError, undefined, `${fuente.formato}: ${r.content[0]!.text}`);
      pendientes.push(draftId(r));
    }
    const lista = await f.borradores();
    assert.deepEqual(lista.map(b => b.id).sort(), [...pendientes].sort(), 'one draft per source, nothing written yet');
    assert.deepEqual(f.repo().list(), [], 'the knowledge base is still empty');
    const guardadas = (await f.call<{ nombre: string; clase: string }[]>('kb-entidades'));
    for (const fuente of dominio.fuentes) assert.equal(guardadas.find(e => e.nombre === fuente.hecho.entidad.nombre)?.clase, fuente.hecho.entidad.guardada, 'the class is a free label, normalized');
    // The tutor is told the classes in use, to reuse one before inventing another.
    const descripcion = claseDescripcion(f);
    assert.equal('enum' in claseEntidad(f), false, 'the schema of the tool restricts no class');
    for (const fuente of dominio.fuentes) assert.match(descripcion, new RegExp(fuente.hecho.entidad.guardada));
  });

  test(`${dominio.nombre}: a quote that is not where it is cited is refused in each format, and a name with another class too`, async t => {
    const f = await fachada(t, dominio);
    const ids = await f.incorporar();

    // 6. Validate: the citation is a rule, per format: the literal is in those lines or on that page, or the fact is not even drafted.
    for (const fuente of dominio.fuentes) {
      const r = await f.proponer(ids, fuente, { ...fuente.fuera });
      const en = sitio(fuente.fuera);
      assert.equal(r.isError, true, `${fuente.formato}: a quote that is not at ${en} is refused`);
      assert.match(r.content[0]!.text, /^Refused: La cita no se verifica/);
    }
    assert.deepEqual(await f.borradores(), [], 'a refused fact leaves no draft');

    // The same name with another class is refused instead of silently merged; with the same class, or none, the entity is reused.
    const { entidad } = principal.hecho;
    const primero = await f.proponer(ids, principal);
    assert.equal(primero.isError, undefined);
    const otraClase = await f.proponer(ids, principal, { entidades: [{ nombre: entidad.nombre, clase_entidad: 'otra clase' }] });
    assert.equal(otraClase.isError, true);
    assert.match(otraClase.content[0]!.text, /ya existe como/);
    const sinClase = await f.proponer(ids, principal, { entidades: [{ nombre: entidad.nombre }] });
    assert.equal(sinClase.isError, undefined, 'without a class the existing entity is reused');
    assert.equal((await f.call<unknown[]>('kb-entidades')).length, 1, 'one entity, however many facts name it');
    assert.equal((await f.borradores()).length, 2);
  });

  test(`${dominio.nombre}: a Requisito between units is saved, a cycle is refused, and the tutor's Capacidad waits for the learner`, async t => {
    const f = await fachada(t, dominio);

    // 5. Instantiate the structures: Capacidad and Criterio proposed by the tutor, a Requisito declared and proposed.
    const a = await f.call<{ id: string }>('crear-unidad', { title: dominio.tema, ...dominio.unidad });
    const b = await f.call<{ id: string }>('crear-unidad', { title: dominio.otraUnidad });
    const lee = (id: string) => f.call<{ revision: number; capacidad: string; requiere: { id: string }[]; propuestaRequisito: { requiere: { id: string }[] } | null }>('unidad', { id });
    const propuesta = await f.ejecutar('estudio_proponer_capacidad', { unitId: b.id, capability: dominio.unidad.capability, criterion: dominio.unidad.criterion });
    assert.equal(propuesta.isError, undefined);
    assert.equal((await lee(b.id)).capacidad, '', 'a suggestion changes nothing until it is accepted');
    await f.call('aceptar-sugerencia', { id: b.id, expectedRevision: (await f.call<{ revision: number }>('unidad', { id: b.id })).revision });
    assert.equal((await lee(b.id)).capacidad, dominio.unidad.capability);

    await f.call('editar-unidad', { id: b.id, expectedRevision: (await lee(b.id)).revision, requiere: [a.id] });
    assert.deepEqual((await lee(b.id)).requiere.map(r => r.id), [a.id]);
    await assert.rejects(f.call('editar-unidad', { id: a.id, expectedRevision: (await lee(a.id)).revision, requiere: [b.id] }), /cerraría un ciclo/);
    const ciclo = await f.ejecutar('estudio_proponer_requisito', { unitId: a.id, requiere: [b.id] });
    assert.equal(ciclo.isError, true, 'the tutor cannot propose what would close a cycle either');
    assert.match(ciclo.content[0]!.text, /ciclo/);
    assert.deepEqual((await lee(a.id)).requiere, [], 'what was refused is not saved');
  });

  test(`${dominio.nombre}: confirming writes the facts with their citations, and the graph reads them`, async t => {
    const f = await fachada(t, dominio);
    const ids = await f.incorporar();

    // 7. Persist: the learner confirms; KBOL validates the proposal and the records are written with their citation and the class as given.
    const drafts = [];
    for (const fuente of dominio.fuentes) drafts.push(draftId(await f.proponer(ids, fuente)));
    await f.confirmar(...drafts);
    assert.deepEqual(await f.borradores(), []);
    const registros = f.repo().list().map(r => r.header);
    const hechos = registros.filter(h => h.type === 'fact');
    assert.equal(hechos.length, dominio.fuentes.length);
    for (const fuente of dominio.fuentes) {
      assert.equal(claseGuardada(f, fuente.hecho.entidad.nombre), fuente.hecho.entidad.guardada);
      const hecho = hechos.find(h => h.claim === fuente.hecho.afirmacion || h.title === fuente.hecho.afirmacion)!;
      const ancla = (hecho.sources as { anchor: string; context: string }[])[0]!;
      assert.match(ancla.anchor, fuente.hecho.page ? /^pdf-v1:p=\d+$/ : /^lines-v1:\d+(-\d+)?$/, `${fuente.formato} is cited ${fuente.hecho.page ? 'by page' : 'by lines'}`);
      assert.ok(ancla.context.length > 0, 'the literal quote travels with the citation');
    }
    const grafo = await f.call<{ nodos: { tipo: string }[] }>('kb-grafo');
    assert.equal(grafo.nodos.filter(n => n.tipo === 'hecho').length, dominio.fuentes.length);
    assert.equal(grafo.nodos.filter(n => n.tipo === 'entidad').length, dominio.fuentes.length);
    assert.deepEqual((await f.call<unknown[]>('kb-entidades')).length, dominio.fuentes.length);
  });

  test(`${dominio.nombre}: a fact the learner confirmed is replaced, an entity is edited and the records are retired`, async t => {
    const f = await fachada(t, dominio);
    const ids = await f.incorporar();
    const { entidad } = principal.hecho;
    const viejo = await f.proponer(ids, principal);
    await f.confirmar(draftId(viejo));
    const idViejo = f.repo().list().map(r => r.header).find(h => h.type === 'fact')!.id as string;

    // 8. Correct what was confirmed. A Sustitución: a new fact with its own verified citation names the old one; the old one is not edited.
    const antes = f.repo().get(idViejo);
    const nuevo = await f.proponer(ids, principal, { afirmacion: `${principal.hecho.afirmacion} (matizado)`, sustituyeA: [idViejo] });
    assert.equal(nuevo.isError, undefined, nuevo.content[0]!.text);
    await f.confirmar(draftId(nuevo));
    assert.deepEqual(f.repo().get(idViejo), antes, 'a confirmed fact is never edited');
    const idNuevo = f.repo().list().map(r => r.header).find(h => h.type === 'fact' && Array.isArray(h.supersedes))!.id as string;
    assert.deepEqual(f.repo().get(idNuevo)!.header.supersedes, [idViejo]);
    const vigente = (await f.call<{ nodos: { id: string; tipo: string; anteriores: string[] }[] }>('kb-grafo')).nodos.filter(n => n.tipo === 'hecho');
    assert.deepEqual(vigente.map(n => [n.id, n.anteriores]), [[idNuevo, [idViejo]]], 'the graph reads the new one as the current one');

    // An edit: the class of the entity is relabelled in place, normalized; the id does not change so the references keep resolving.
    const idEntidad = f.repo().list().map(r => r.header).find(h => h.type === 'entity')!.id as string;
    await f.call('kb-editar', { id: idEntidad, nombre: entidad.nombre, clase_entidad: '  Clase Nueva ' });
    assert.equal(claseGuardada(f, entidad.nombre), 'clase nueva');
    assert.deepEqual(f.repo().get(idNuevo)!.header.affects, [idEntidad]);

    // A Retirada: refused while something cites the record, allowed once nothing does.
    assert.equal((await f.call<{ retirable: boolean }>('kb-dependientes', { id: idEntidad })).retirable, false);
    await assert.rejects(f.call('kb-retirar', { id: idEntidad }), /No se puede retirar/);
    assert.equal((await f.call<{ retirable: boolean }>('kb-dependientes', { id: idViejo })).retirable, false, 'the replaced fact is cited by its successor');
    await f.call('kb-retirar', { id: idNuevo });
    await f.call('kb-retirar', { id: idViejo });
    await f.call('kb-retirar', { id: idEntidad });
    assert.deepEqual(f.repo().list().filter(r => ['fact', 'entity'].includes(String(r.header.type))), []);
  });
}

test('the instructions the tutor receives name no subject, so a Domain needs none of its own', () => {
  // The words of the three Domains, and of any subject: a fixed text that named one would have to change for the next.
  for (const texto of [STUDY_INSTRUCTIONS, TEACH_INSTRUCTIONS]) {
    for (const palabra of ['dataset', 'metodo', 'protocolo', 'regla', 'gramática', 'grammar', 'lease', 'tráfico']) assert.doesNotMatch(texto, new RegExp(palabra, 'i'));
  }
});

test('the grammar of a language: the learner writes, and the model judges it against the source it was linked to', async t => {
  const dominio = DOMINIOS.find(d => d.produccion)!;
  const f = await fachada(t, dominio);
  const ids = await f.incorporar();
  const [fuente] = dominio.fuentes as [Fuente];
  const unidad = await f.call<{ id: string; revision: number }>('crear-unidad', { title: dominio.tema, ...dominio.unidad });
  await f.call('vincular-documento', { unitId: unidad.id, expectedRevision: unidad.revision, documentId: ids.get(fuente) });

  // The task is asked of the model grounded on the source's text, even if it has no abstract or conclusions, and by the kind of knowledge.
  const abierto = await f.call<{ attempt: { id: string } }>('empezar', { unitId: unidad.id, confidence: 40 });
  const generacion = f.llamadas.find(l => l.system.includes('generador de tareas'))!;
  assert.match(generacion.user, /Es un procedimiento: la tarea pide ejecutarlo/);
  assert.match(generacion.user, /drop the final -ir of the infinitive/, 'the excerpt is the text of the reference');
  assert.match(generacion.user, new RegExp(dominio.unidad.criterion));

  // The production is judged by the model: a contrast that informs, which the learner then grades himself.
  await f.call('guardar-respuesta', { attemptId: abierto.attempt.id, answer: dominio.produccion });
  const congelado = await f.call<{ attempt: { id: string; judgments: unknown[] } }>('congelar', { attemptId: abierto.attempt.id });
  assert.equal(congelado.attempt.judgments.length, 1, 'the contrast came with the freeze');
  const juicio = f.llamadas.find(l => l.system.includes('contraste'))!;
  assert.ok(juicio.user.includes(dominio.produccion!), 'the model is given the production as it was written');
  assert.match(juicio.user, /drop the final -ir of the infinitive/, 'and the source, which prevails over the reference');
  const cerrado = await f.call<{ attempt: { judgment?: { rationale: string } | null; modelJudgment?: unknown } }>('intento', { attemptId: abierto.attempt.id });
  assert.match(JSON.stringify(cerrado), /falla en los irregulares/);
});

test('two concepts that share a name across Spaces: the Borrador says where the existing entity was born, and confirming still reuses it', async t => {
  // «Modelo» means one thing in distributed systems and another in a grammar. The entity is reused by name (KBOL is not split by Space), so the
  // draft of the second Space tells the learner, who confirms the reuse or discards the draft to name it otherwise.
  const [sistemas, gramatica] = [DOMINIOS[1]!, DOMINIOS[2]!];
  const f = await fachada(t, { ...sistemas, fuentes: [...sistemas.fuentes, ...gramatica.fuentes] });
  const ids = await f.incorporar();
  const espacio = async (name: string) => {
    const { id } = await f.call<{ id: string }>('crear-espacio', { name });
    await f.call('activar-espacio', { areaId: id });
  };
  const unidad = async (dominio: Dominio) => (await f.call<{ id: string }>('crear-unidad', { title: dominio.tema, ...dominio.unidad })).id;
  const capturar = async (fuente: Fuente, contexto: Record<string, string> | undefined, entidad = { nombre: 'Modelo', clase_entidad: 'concepto' }) => (await f.call<{ id: string }>('kb-capturar-hecho', {
    documentId: ids.get(fuente), quote: fuente.hecho.quote, afirmacion: fuente.hecho.afirmacion, ...(fuente.hecho.page ? { page: fuente.hecho.page } : { lines: fuente.hecho.lines }),
    entidades: [entidad], ...(contexto ? { contexto } : {}),
  })).id;
  const homonimos = async (draftId: string) => {
    const { surface } = (await f.call<{ surface: { createSurface: { components: { homonimos?: unknown }[] } } }>('superficie', { componente: 'BorradorDeConocimiento', id: draftId }));
    return surface.createSurface.components[0]!.homonimos;
  };

  await espacio('Sistemas');
  const enSistemas = await unidad(sistemas);
  const primero = await capturar(sistemas.fuentes[0]!, { unidadId: enSistemas });
  assert.equal(await homonimos(primero), undefined, 'a new entity is not a homonym of anything');
  await f.confirmar(primero);

  // The same Space: the same name is the same concept, nothing to say.
  assert.equal(await homonimos(await capturar(sistemas.fuentes[1]!, { unidadId: enSistemas })), undefined);

  // Another Space: the entity was born in «Sistemas», and the draft says so.
  await espacio('Gramática');
  const enGramatica = await unidad(gramatica);
  const segundo = await capturar(gramatica.fuentes[0]!, { unidadId: enGramatica });
  assert.deepEqual(await homonimos(segundo), [{ entidad: 'Modelo', espacio: 'Sistemas' }]);

  // A draft that does not know where it was born cannot be compared, so it says nothing.
  assert.equal(await homonimos(await capturar(gramatica.fuentes[1]!, undefined)), undefined);

  // A suggestion, not a gate: confirming reuses the entity, and the graph keeps one node for the two facts.
  await f.confirmar(segundo);
  const grafo = await f.call<{ nodos: { tipo: string }[] }>('kb-grafo');
  assert.equal(grafo.nodos.filter(n => n.tipo === 'entidad').length, 1);
  assert.equal(grafo.nodos.filter(n => n.tipo === 'hecho').length, 2);

  // An entity with no Nacimiento (born before they were kept) is not reported either.
  const presupuesto = { nombre: 'Presupuesto de lectura', clase_entidad: 'metrica' };
  await f.confirmar(await capturar(sistemas.fuentes[2]!, undefined, presupuesto));
  assert.equal(await homonimos(await capturar(gramatica.fuentes[0]!, { unidadId: enGramatica }, presupuesto)), undefined);
});

test("the Space an entity was born in is found through its notebook, its document or its conversation, not only through a unit", async t => {
  const [sistemas, gramatica] = [DOMINIOS[1]!, DOMINIOS[2]!];
  const f = await fachada(t, { ...sistemas, fuentes: [...sistemas.fuentes, ...gramatica.fuentes] });
  const espacio = async (name: string) => {
    const { id } = await f.call<{ id: string }>("crear-espacio", { name });
    await f.call("activar-espacio", { areaId: id });
  };
  const capturar = async (fuente: Fuente, contexto: Record<string, string>, nombre: string) => (await f.call<{ id: string }>("kb-capturar-hecho", {
    documentId: ids.get(fuente), quote: fuente.hecho.quote, afirmacion: fuente.hecho.afirmacion, ...(fuente.hecho.page ? { page: fuente.hecho.page } : { lines: fuente.hecho.lines }),
    entidades: [{ nombre, clase_entidad: "concepto" }], contexto,
  })).id;
  const homonimos = async (draftId: string) => {
    const { surface } = (await f.call<{ surface: { createSurface: { components: { homonimos?: unknown }[] } } }>("superficie", { componente: "BorradorDeConocimiento", id: draftId }));
    return surface.createSurface.components[0]!.homonimos;
  };

  // The documents, the notebook and the conversation belong to «Sistemas»: they were created while it was the active Space.
  await espacio("Sistemas");
  const ids = await f.incorporar();
  const cuaderno = await f.call<{ id: string }>("crear-cuaderno", { title: "Notas de sistemas" });
  const unidadSistemas = (await f.call<{ id: string }>("crear-unidad", { title: sistemas.tema, ...sistemas.unidad })).id;
  await f.call("contexto-conversacion", { chatId: "chat-sistemas", tipo: "unidad", unitId: unidadSistemas });
  const nacimientos: { nombre: string; contexto: Record<string, string> }[] = [
    { nombre: "Nodo", contexto: { cuadernoId: cuaderno.id } },
    { nombre: "Réplica", contexto: { documentoId: ids.get(sistemas.fuentes[1]!)! } },
    { nombre: "Líder", contexto: { chatId: "chat-sistemas" } },
  ];
  for (const [i, n] of nacimientos.entries()) await f.confirmar(await capturar(sistemas.fuentes[i]!, n.contexto, n.nombre));

  // Another Space: each draft that reuses one of those entities says it was born in «Sistemas».
  await espacio("Gramática");
  const unidadGramatica = (await f.call<{ id: string }>("crear-unidad", { title: gramatica.tema, ...gramatica.unidad })).id;
  for (const n of nacimientos) {
    assert.deepEqual(await homonimos(await capturar(gramatica.fuentes[0]!, { unidadId: unidadGramatica }, n.nombre)), [{ entidad: n.nombre, espacio: "Sistemas" }], n.nombre);
  }
});
