/**
 * Conversaciones con contexto (ticket 03, ADR 0003): la creación de conversaciones del núcleo pide a Estudio el
 * texto del contexto con el id de la conversación nueva. Estudio lo compone para una unidad, un pasaje o un intento,
 * y registra la conversación en su espacio y con su unidad, de modo que aparece en la lista del espacio y en la
 * página de la unidad. Se prueba con Estudio construido y sus operaciones llamadas por nombre.
 */
import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { crearEstudio } from '../src/estudio/estudio.ts';
import { openStudyStore } from '../src/estudio/study/store.ts';
import { answerHash } from '../src/estudio/practice/schema.ts';

interface Chat { id: string; title: string; updatedAt: string; messages: number }
interface Contexto { content: string; details: { tipo: string; titulo: string; lineas: string[]; unidadId: string | null; intencion?: string; nota?: { notebookId: string; blockId: string }; aviso?: string } }

async function fixture(t: TestContext) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'estudio-contexto-'));
  const chats = new Map<string, Chat>();
  const emitted: string[] = [];
  const dataDirectory = path.join(root, 'data');
  const deps = {
    dataDirectory, signal: new AbortController().signal, avisar: (topic: string) => { emitted.push(topic); }, recomendacionesActivas: () => true,
    learning: {
      getSession: (id: string) => {
        const c = chats.get(id);
        return c ? { id: c.id, title: c.title, createdAt: c.updatedAt, updatedAt: c.updatedAt, messages: [] } : null;
      },
      listSessions: () => [...chats.values()].map(c => ({ id: c.id, title: c.title, createdAt: c.updatedAt, updatedAt: c.updatedAt, kind: 'teach', messageCount: c.messages, busy: false })),
    },
    inference: { async catalog() { return { slots: {} }; }, async complete() { throw new Error('sin modelo en estas pruebas'); } },
  } as unknown as Parameters<typeof crearEstudio>[0];
  const estudio = crearEstudio(deps);
  const store = openStudyStore(path.join(dataDirectory, 'study'));
  t.after(() => { estudio.detener(); fs.rmSync(root, { recursive: true, force: true }); });
  const call = async <T>(name: string, input?: unknown) => await estudio.operaciones[name]!(input) as T;
  /** Lo que hace el núcleo: crea la conversación (con el mensaje de contexto, que cuenta como mensaje) y pide el contexto. */
  const abrir = async (chatId: string, studyContext: Record<string, unknown>) => {
    const contexto = await call<Contexto>('contexto-conversacion', { chatId, ...studyContext });
    chats.set(chatId, { id: chatId, title: contexto.details.titulo, updatedAt: new Date().toISOString(), messages: 1 });
    return contexto;
  };
  const briefing = (c: { chatId: string; agent: 'teacher' }) => estudio.instruccionesPara(c).join('\n\n');
  /** Lo que hace el núcleo al borrar: la conversación desaparece y avisa de que la lista cambió. */
  const borrar = (chatId: string) => { chats.delete(chatId); estudio.alCambiarChats(); };
  /** Una conversación que el núcleo crea sin contexto de estudio, con su primer mensaje de quien estudia. */
  const chatsSinContexto = (chatId: string) => { chats.set(chatId, { id: chatId, title: chatId, updatedAt: new Date().toISOString(), messages: 1 }); };
  return { call, store, abrir, briefing, borrar, chatsSinContexto, emitted, deps, dataDirectory };
}

async function espacioConUnidad(f: Awaited<ReturnType<typeof fixture>>) {
  const fis = await f.call<{ id: string }>('crear-espacio', { name: 'Física' });
  const unidad = await f.call<{ id: string }>('crear-unidad', { title: 'Leyes de Newton', capability: 'Resolver problemas de dinámica', criterion: 'Sin mirar el libro' });
  return { fis, unidad };
}

function documento(f: Awaited<ReturnType<typeof fixture>>, id: string, title: string, areaId: string | null) {
  f.store.saveDocument({
    id, revision: 1, title, path: `C:/${id}.pdf`, status: 'listo', error: null, startedAt: '2026-11-01T10:00:00.000Z', finishedAt: '2026-11-01T10:01:00.000Z',
    original: { sha256: 'a'.repeat(64), bytes: 10 }, doclingSha256: null, estructuraSha256: 'b'.repeat(64), paginas: 12, contraste: null, revisar: [], areaId,
  }, null);
}

test('un pasaje de un texto da sus líneas en lugar de la página, y el tutor cita las líneas', async t => {
  const f = await fixture(t);
  f.store.saveDocument({
    id: 'doc-t', revision: 1, title: 'Notas del planificador', path: 'C:/notas.md', status: 'listo', error: null, startedAt: '2026-11-01T10:00:00.000Z', finishedAt: '2026-11-01T10:00:00.000Z',
    original: { sha256: 'a'.repeat(64), bytes: 10 }, doclingSha256: null, estructuraSha256: null, paginas: null, contraste: null, revisar: [], areaId: null,
    texto: { sha256: 'a'.repeat(64), markdown: true, lineas: 40 },
  }, null);
  const c = await f.abrir('chat-l', { tipo: 'pasaje', documentId: 'doc-t', lines: { start: 12, end: 18 }, quote: 'La cola tardía se informa una vez', intencion: 'entender' });
  assert.match(c.content, /passage of «Notas del planificador», lines 12–18:\n> La cola tardía/);
  assert.match(c.content, /Cite the lines when you use it\./);
  assert.doesNotMatch(c.content, /page/);
  assert.equal(c.details.titulo, 'Notas del planificador, l. 12–18');
  const una = await f.abrir('chat-l2', { tipo: 'pasaje', documentId: 'doc-t', lines: { start: 3 }, quote: 'Una línea' });
  assert.equal(una.details.titulo, 'Notas del planificador, l. 3');
  await assert.rejects(async () => f.abrir('chat-l3', { tipo: 'pasaje', documentId: 'doc-t', page: 2, quote: 'x' }), /se lee por líneas/);
  documento(f, 'doc-1', 'Principia', null);
  await assert.rejects(async () => f.abrir('chat-l4', { tipo: 'pasaje', documentId: 'doc-1', lines: { start: 1 }, quote: 'x' }), /se lee por páginas/);
});

test('una unidad da su capacidad, criterio, etapa e historia, y la conversación queda en su espacio y en su página', async t => {
  const f = await fixture(t);
  const { fis, unidad } = await espacioConUnidad(f);
  const c = await f.abrir('chat-u', { tipo: 'unidad', unitId: unidad.id });
  assert.match(c.content, /^\[Study context\] — the learner opened this conversation from the unit «Leyes de Newton»/);
  assert.match(c.content, /What he wants to be able to do: Resolver problemas de dinámica\nHow he will know he can: Sin mirar el libro/);
  assert.match(c.content, /Stage: .*\nStudy cycle: orient pending; expose and capture not started/);
  // The framing comes first (ticket 07 of the second UX round); the dump, once it is settled.
  assert.match(c.content, /No attempts yet\.[\s\S]*Once the opening framing is settled, ask for his initial dump/);
  assert.doesNotMatch(c.content, /before anything else/);
  assert.deepEqual(c.details.tipo, 'unidad');
  assert.equal(c.details.unidadId, unidad.id);
  assert.ok(c.details.lineas.includes('Capacidad: Resolver problemas de dinámica'));

  // En el espacio activo y vinculada a la unidad: la lista del espacio y la página de la unidad la muestran.
  const lista = await f.call<{ id: string; areaId: string | null; links: { id: string }[] }[]>('conversaciones');
  assert.deepEqual(lista.map(x => [x.id, x.areaId, x.links.map(l => l.id)]), [['chat-u', fis.id, [unidad.id]]]);
  const lectura = await f.call<{ conversaciones: { id: string }[] }>('unidad', { id: unidad.id });
  assert.deepEqual(lectura.conversaciones.map(x => x.id), ['chat-u']);
});

test('la conversación se queda en el espacio de su unidad aunque luego cambie el espacio activo', async t => {
  const f = await fixture(t);
  const { fis, unidad } = await espacioConUnidad(f);
  await f.abrir('chat-u', { tipo: 'unidad', unitId: unidad.id });
  const mat = await f.call<{ id: string }>('crear-espacio', { name: 'Matemáticas' });
  assert.deepEqual((await f.call<unknown[]>('conversaciones')).length, 0, 'Matemáticas está activo: la conversación no es suya');
  // El resumen de arranque del primer turno es el del espacio de la conversación, no el del activo.
  assert.match(f.briefing({ chatId: 'chat-u', agent: 'teacher' }), /Study space: «Física»/);
  await f.call('activar-espacio', { areaId: fis.id });
  assert.deepEqual((await f.call<{ id: string }[]>('conversaciones')).map(x => x.id), ['chat-u']);
  assert.notEqual(mat.id, fis.id);
});

test('un pasaje da documento, página y cita, y se vincula a la unidad desde la que se leía', async t => {
  const f = await fixture(t);
  const { fis, unidad } = await espacioConUnidad(f);
  documento(f, 'doc-1', 'Principia', fis.id);
  const c = await f.abrir('chat-p', { tipo: 'pasaje', documentId: 'doc-1', page: 4, quote: 'Todo cuerpo persevera\nen su estado de reposo', unitId: unidad.id });
  assert.match(c.content, /passage of «Principia», page 4:\n> Todo cuerpo persevera\n> en su estado de reposo\nHe was reading it while studying the unit «Leyes de Newton»\./);
  assert.match(c.content, /in his own words; cite the page/);
  assert.deepEqual(c.details, { tipo: 'pasaje', titulo: 'Principia, p. 4', lineas: ['Todo cuerpo persevera\nen su estado de reposo', 'Unidad: Leyes de Newton'], unidadId: unidad.id });
  const lectura = await f.call<{ conversaciones: { id: string }[] }>('unidad', { id: unidad.id });
  assert.deepEqual(lectura.conversaciones.map(x => x.id), ['chat-p']);

  // Sin unidad, la conversación queda en el espacio del documento y sin vínculo.
  const solo = await f.abrir('chat-p2', { tipo: 'pasaje', documentId: 'doc-1', page: 1, quote: 'Definiciones' });
  assert.equal(solo.details.unidadId, null);
  const lista = await f.call<{ id: string; areaId: string | null; links: unknown[] }[]>('conversaciones');
  assert.deepEqual(lista.find(x => x.id === 'chat-p2')?.areaId, fis.id);
  assert.deepEqual(lista.find(x => x.id === 'chat-p2')?.links, []);
});

test('un intento terminado da la respuesta congelada y el contraste, y se vincula a su unidad', async t => {
  const f = await fixture(t);
  const { unidad } = await espacioConUnidad(f);
  f.store.saveTask({ id: 't1', revision: 1, unitId: unidad.id, kind: 'libre', prompt: 'Enuncia la segunda ley', cues: ['1', '2', '3', '4', '5'], reference: 'F = m·a', rubric: ['Relaciona fuerza y aceleración'], createdAt: '2026-11-10T10:00:00.000Z', model: { provider: 'p', id: 'm' } }, null);
  const attempt = (id: string, status: 'open' | 'graded') => f.store.saveAttempt({
    id, revision: 1, unitId: unidad.id, taskId: 't1', taskKind: 'libre', openedAt: '2026-11-10T10:00:00.000Z', confidence: 60,
    cueLevel: 0, cueLevelAtFreeze: status === 'open' ? null : 0, answer: 'La fuerza es masa por velocidad', answerHash: status === 'open' ? null : answerHash('La fuerza es masa por velocidad'),
    frozenAt: status === 'open' ? null : '2026-11-10T10:05:00.000Z', status, contextLabel: 'libre',
    judgments: status === 'open' ? [] : [{ fidelity: 1, failureType: 'precision', rationale: 'Confunde velocidad con aceleración.', judgedAt: '2026-11-10T10:06:00.000Z', model: { provider: 'p', id: 'm' } }],
    grades: status === 'open' ? [] : [{ fidelity: 1, use: null, failureType: 'precision', gradedAt: '2026-11-10T10:07:00.000Z', correction: false }],
  }, null);
  attempt('a-hecho', 'graded');
  attempt('a-abierto', 'open');

  const c = await f.abrir('chat-i', { tipo: 'intento', attemptId: 'a-hecho' });
  assert.match(c.content, /finished retrieval attempt on the unit «Leyes de Newton» \(2026-11-10\)/);
  assert.match(c.content, /Task \(libre\): Enuncia la segunda ley\nHis answer, frozen before he saw the contrast:\n> La fuerza es masa por velocidad\nReference:\n> F = m·a\nRubric:\n- Relaciona fuerza y aceleración/);
  assert.match(c.content, /Model's contrast: fidelity 1\/3, failure precision\. Confunde velocidad con aceleración\.\nHis own grade: fidelity 1\/3/);
  assert.equal(c.details.unidadId, unidad.id);
  const lectura = await f.call<{ conversaciones: { id: string }[] }>('unidad', { id: unidad.id });
  assert.deepEqual(lectura.conversaciones.map(x => x.id), ['chat-i']);

  // El contexto de la unidad resume ese intento; la tarjeta, en español.
  const u = await f.abrir('chat-u2', { tipo: 'unidad', unitId: unidad.id });
  assert.match(u.content, /- 2026-11-10 libre, graded, fidelity 1\/3/);
  assert.ok(u.details.lineas.some(l => /^Intento 2026-11-10 libre, valorado, fidelidad 1\/3$/.test(l)), u.details.lineas.join(' | '));

  await assert.rejects(async () => f.abrir('chat-x', { tipo: 'intento', attemptId: 'a-abierto' }), /intento terminado/);
});

test('un contexto inválido no registra nada', async t => {
  const f = await fixture(t);
  const { unidad } = await espacioConUnidad(f);
  await f.call('archivar-unidad', { id: unidad.id, expectedRevision: 1 });
  await assert.rejects(async () => f.abrir('c1', { tipo: 'unidad', unitId: unidad.id }), /unidades activas/);
  await assert.rejects(async () => f.abrir('c2', { tipo: 'pasaje', documentId: 'no-existe', page: 1, quote: 'x' }), /no está disponible/);
  await assert.rejects(async () => f.abrir('c3', { tipo: 'grafo' }), /tipo/);
  assert.equal(f.store.listConversations().length, 0);
});

test('borrar la conversación manda su registro a la papelera: ni la unidad ni el espacio la conservan (ticket 12)', async t => {
  const f = await fixture(t);
  const { unidad } = await espacioConUnidad(f);
  await f.abrir('chat-u', { tipo: 'unidad', unitId: unidad.id });
  await f.abrir('chat-otra', { tipo: 'unidad', unitId: unidad.id });
  assert.equal(f.store.getConversation('chat-u')?.unitId, unidad.id);

  f.emitted.length = 0;
  f.borrar('chat-u');
  assert.equal(f.store.getConversation('chat-u'), null, 'sin registro, nada queda vinculado a la unidad');
  assert.equal(f.store.getConversation('chat-otra')?.unitId, unidad.id, 'las demás no se tocan');
  const papelera = path.join(f.dataDirectory, 'study', 'conversations', '.papelera');
  assert.deepEqual(fs.readdirSync(papelera).map(n => n.replace(/-\d+\.json$/, '')), ['chat-u']);
  const lectura = await f.call<{ conversaciones: { id: string }[] }>('unidad', { id: unidad.id });
  assert.deepEqual(lectura.conversaciones.map(x => x.id), ['chat-otra']);
  assert.deepEqual((await f.call<{ id: string }[]>('conversaciones')).map(x => x.id), ['chat-otra']);
  assert.ok(f.emitted.length > 0, 'avisa a las vistas para que relean');

  // Otro cambio de la lista (crear, renombrar) no borra nada ni avisa en vano.
  f.emitted.length = 0;
  f.borrar('no-existe');
  assert.equal(f.emitted.length, 0);
});

test('al arrancar, Estudio olvida las conversaciones borradas mientras estaba parado', async t => {
  const f = await fixture(t);
  const { unidad } = await espacioConUnidad(f);
  await f.abrir('chat-u', { tipo: 'unidad', unitId: unidad.id });
  // Un registro cuya conversación ya no existe, como si se hubiera borrado con Estudio parado.
  f.store.saveConversation({ ...f.store.getConversation('chat-u')!, id: 'chat-huerfana', revision: 1 }, null);
  const reiniciado = crearEstudio(f.deps);
  t.after(() => { reiniciado.detener(); });
  assert.equal(f.store.getConversation('chat-huerfana'), null);
  assert.equal(f.store.getConversation('chat-u')?.unitId, unidad.id);
});

// Origen de la conversación (ticket 03 de la segunda ronda): se escribe al crearla y la lista lo da con su unidad.
type Fila = { id: string; origen: string; unidad: { id: string; titulo: string } | null; plan: { id: string; objetivo: string } | null };

test('cada conversación nueva guarda su origen: unidad, pasaje, intento o libre', async t => {
  const f = await fixture(t);
  const { fis, unidad } = await espacioConUnidad(f);
  documento(f, 'doc-1', 'Principia', fis.id);
  f.store.saveTask({ id: 't1', revision: 1, unitId: unidad.id, kind: 'libre', prompt: 'Enuncia la segunda ley', cues: ['1', '2', '3', '4', '5'], reference: 'F = m·a', rubric: ['Relaciona fuerza y aceleración'], createdAt: '2026-11-10T10:00:00.000Z', model: { provider: 'p', id: 'm' } }, null);
  f.store.saveAttempt({
    id: 'a1', revision: 1, unitId: unidad.id, taskId: 't1', taskKind: 'libre', openedAt: '2026-11-10T10:00:00.000Z', confidence: 60,
    cueLevel: 0, cueLevelAtFreeze: 0, answer: 'F = m·a', answerHash: answerHash('F = m·a'), frozenAt: '2026-11-10T10:05:00.000Z', status: 'frozen', contextLabel: 'libre',
    judgments: [], grades: [],
  }, null);

  await f.abrir('chat-u', { tipo: 'unidad', unitId: unidad.id });
  await f.abrir('chat-p', { tipo: 'pasaje', documentId: 'doc-1', page: 2, quote: 'Definiciones' });
  await f.abrir('chat-i', { tipo: 'intento', attemptId: 'a1' });
  // Una conversación sin contexto: el núcleo la crea sin avisar; Estudio la registra en su primer turno.
  f.chatsSinContexto('chat-l');
  f.briefing({ chatId: 'chat-l', agent: 'teacher' });

  assert.deepEqual(
    ['chat-u', 'chat-p', 'chat-i', 'chat-l'].map(id => f.store.getConversation(id)?.origen),
    ['unidad', 'pasaje', 'intento', 'libre'],
  );
  const lista = await f.call<Fila[]>('conversaciones');
  const de = (id: string) => lista.find(x => x.id === id)!;
  assert.deepEqual([de('chat-u').origen, de('chat-p').origen, de('chat-i').origen, de('chat-l').origen], ['unidad', 'pasaje', 'intento', 'libre']);
  assert.deepEqual(de('chat-i').unidad, { id: unidad.id, titulo: 'Leyes de Newton' });
  assert.equal(de('chat-p').unidad, null);
  assert.equal(de('chat-l').unidad, null);
});

test('una conversación antigua sin origen se lee como de unidad si tiene unidad y como libre si no, sin reescribirla', async t => {
  const f = await fixture(t);
  const { fis, unidad } = await espacioConUnidad(f);
  const dir = path.join(f.dataDirectory, 'study', 'conversations');
  fs.mkdirSync(dir, { recursive: true });
  const antiguo = (id: string, unitId: string | null) => {
    fs.writeFileSync(path.join(dir, `${id}.json`), JSON.stringify({
      id, revision: 1, briefing: '', briefedAt: '2026-10-01T10:00:00.000Z', summary: null, summaryOf: null, summarizedAt: null, summaryError: null, areaId: fis.id, unitId,
    }));
    f.chatsSinContexto(id);
  };
  antiguo('vieja-u', unidad.id);
  antiguo('vieja-l', null);
  const lista = await f.call<Fila[]>('conversaciones');
  assert.deepEqual(lista.map(x => [x.id, x.origen, x.unidad?.titulo ?? null]).sort(), [['vieja-l', 'libre', null], ['vieja-u', 'unidad', 'Leyes de Newton']]);
  // Su primer turno tras la actualización no le inventa origen: sigue sin él en disco.
  f.briefing({ chatId: 'vieja-l', agent: 'teacher' });
  assert.equal(f.store.getConversation('vieja-l')?.origen, null);
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'vieja-u.json'), 'utf8')).origen, undefined);

  // Registrada con su unidad antes del origen y aún sin primer turno: tampoco se le escribe uno al llegar este.
  fs.writeFileSync(path.join(dir, 'sin-turno.json'), JSON.stringify({
    id: 'sin-turno', revision: 1, briefing: null, briefedAt: null, summary: null, summaryOf: null, summarizedAt: null, summaryError: null, areaId: fis.id, unitId: unidad.id,
  }));
  f.chatsSinContexto('sin-turno');
  f.briefing({ chatId: 'sin-turno', agent: 'teacher' });
  assert.equal(f.store.getConversation('sin-turno')?.origen, null);
  assert.equal((await f.call<Fila[]>('conversaciones')).find(x => x.id === 'sin-turno')?.origen, 'unidad');
});

test('la lista da el plan del tema de la unidad; una unidad sin plan no tiene ninguno', async t => {
  const f = await fixture(t);
  const { unidad } = await espacioConUnidad(f);
  const plan = await f.call<{ id: string }>('crear-plan', { goal: 'Mecánica clásica' });
  const fuera = await f.call<{ id: string }>('crear-unidad', { title: 'Rozamiento', capability: 'Calcular rozamientos', criterion: 'Sin mirar' });
  await f.call('cambiar-plan', { id: plan.id, expectedRevision: 1, ops: [{ op: 'add', tipo: 'tema', titulo: 'Leyes de Newton' }] });
  const conTema = f.store.getPlan(plan.id)!;
  f.store.savePlan({ ...conTema, revision: conTema.revision + 1, elementos: [{ ...conTema.elementos[0]!, unitId: unidad.id }] }, conTema.revision);
  await f.abrir('chat-dentro', { tipo: 'unidad', unitId: unidad.id });
  await f.abrir('chat-fuera', { tipo: 'unidad', unitId: fuera.id });
  f.chatsSinContexto('chat-libre');
  f.briefing({ chatId: 'chat-libre', agent: 'teacher' });
  const lista = await f.call<Fila[]>('conversaciones');
  assert.deepEqual(lista.map(x => [x.id, x.plan]).sort(), [
    ['chat-dentro', { id: plan.id, objetivo: 'Mecánica clásica' }],
    ['chat-fuera', null],
    ['chat-libre', null],
  ]);
});

/* ---------- Marcas propias, ticket 05: las tres intenciones del lector ---------- */

type Fix = Awaited<ReturnType<typeof fixture>>;
type Bloque = { id: string; kind: 'nota'; symbol: string | null; text: string; locator: string; quote: string; estado?: string; contrasta?: { notebookId: string; blockId: string } };
const nb = (id: string, title: string, documentId: string | null, blocks: Bloque[]) => ({
  id, revision: 1, title, kind: 'fuente', unitId: null, documentId, blocks, createdAt: '2026-11-20T10:00:00.000Z', updatedAt: '2026-11-20T10:00:00.000Z', areaId: null,
});
const bloque = (id: string, symbol: string | null, text: string, quote: string, locator = 'p. 4', extra: Partial<Bloque> = {}): Bloque => ({ id, kind: 'nota', symbol, text, locator, quote, ...extra });

/** Un documento, otra fuente y las notas: «duda» con texto y enlazada, «sola» sin enlace, «vacia» sin texto, «rota» enlazada a una nota que ya no existe. */
function conNotas(f: Fix, fisId: string) {
  documento(f, 'doc-1', 'Principia', fisId);
  documento(f, 'doc-2', 'Óptica', fisId);
  f.store.saveNotebook(nb('nb-otro', 'Notas de Óptica', 'doc-2', [bloque('b-otro', null, '', 'La luz es una onda.', 'p. 7')]) as never, null);
  f.store.saveNotebook(nb('nb-1', 'Notas de Principia', 'doc-1', [
    bloque('duda', '?', 'Creo que la fuerza es proporcional a la velocidad', 'Todo cuerpo persevera', 'p. 4', { contrasta: { notebookId: 'nb-otro', blockId: 'b-otro' } }),
    bloque('sola', '⚠', 'Esto me chirría', 'Todo cuerpo persevera', 'p. 4', { estado: 'resuelta' }),
    bloque('vacia', null, '', 'Todo cuerpo persevera'),
    bloque('rota', '?', 'Contradice otra', 'Todo cuerpo persevera', 'p. 4', { contrasta: { notebookId: 'nb-otro', blockId: 'borrado' } }),
  ]) as never, null);
}
const pasaje = (extra: Record<string, unknown>) => ({ tipo: 'pasaje', documentId: 'doc-1', page: 4, quote: 'Todo cuerpo persevera', ...extra });
const ref = (blockId: string) => ({ notebookId: 'nb-1', blockId });

test('sin intención ni nota el pasaje es el de siempre, sin campos nuevos', async t => {
  const f = await fixture(t);
  const { fis } = await espacioConUnidad(f);
  conNotas(f, fis.id);
  const c = await f.abrir('c', pasaje({}));
  assert.deepEqual(Object.keys(c.details).sort(), ['lineas', 'tipo', 'titulo', 'unidadId']);
  assert.match(c.content, /\n\nHe wants to talk about this passage\. Before explaining, ask what he understands of it in his own words; cite the page when you use it\.$/);
});

test('entender: explica el punto, los supuestos y comprueba con una pregunta breve, sin nota', async t => {
  const f = await fixture(t);
  const { fis } = await espacioConUnidad(f);
  conNotas(f, fis.id);
  const c = await f.abrir('c', pasaje({ intencion: 'entender' }));
  assert.match(c.content, /He wants to understand this passage\. Explain the specific point it makes, state the assumptions it rests on and close by checking his understanding with one short question\./);
  assert.doesNotMatch(c.content, /His note/);
  assert.equal(c.details.intencion, 'entender');
  assert.equal(c.details.aviso, undefined);
  assert.equal(c.details.nota, undefined);
});

test('contrastar con nota: lleva el texto de la nota, su símbolo y su estado, y prohíbe dar una versión corregida', async t => {
  const f = await fixture(t);
  const { fis } = await espacioConUnidad(f);
  conNotas(f, fis.id);
  const c = await f.abrir('c', pasaje({ intencion: 'contrastar', nota: ref('duda') }));
  assert.match(c.content, /His note on this passage, marked «\?» \(open\), says:\n> Creo que la fuerza es proporcional a la velocidad\n/);
  assert.match(c.content, /his explanation is the text of his note above\. Examine it/);
  assert.match(c.content, /Never write a corrected or improved version of his explanation for him to copy/);
  assert.doesNotMatch(c.content, /has not written one yet/);
  assert.ok(c.details.lineas.includes('Tu nota con ? (abierta) dice «Creo que la fuerza es proporcional a la velocidad».'));
  assert.deepEqual(c.details.nota, ref('duda'));
  const resuelta = await f.abrir('c2', pasaje({ intencion: 'contrastar', nota: ref('sola') }));
  assert.match(resuelta.content, /marked «⚠» \(resolved\), says:\n> Esto me chirría/);
});

test('contrastar sin nota, o con una nota sin texto: primero le pide que formule su explicación', async t => {
  const f = await fixture(t);
  const { fis } = await espacioConUnidad(f);
  conNotas(f, fis.id);
  for (const [chat, extra] of [['c1', {}], ['c2', { nota: ref('vacia') }]] as const) {
    const c = await f.abrir(chat, pasaje({ intencion: 'contrastar', ...extra }));
    assert.match(c.content, /but he has not written one yet\. Do not explain the passage and do not offer an explanation of your own\. First ask him to put it in his own words/);
    assert.match(c.content, /Never write a corrected or improved version/);
    assert.ok(c.details.lineas.includes('Todavía no has escrito tu explicación; el tutor te pedirá primero que la formules.'));
    assert.equal(c.details.aviso, undefined);
  }
  const vacia = await f.abrir('c3', pasaje({ intencion: 'contrastar', nota: ref('vacia') }));
  assert.match(vacia.content, /He has a note on this passage, but he has not written anything in it yet\./);
});

test('contradicción con pasaje enlazado: lleva el segundo con su cuaderno, su fuente, su página y su cita, y compara sin dar por falsa ninguna', async t => {
  const f = await fixture(t);
  const { fis } = await espacioConUnidad(f);
  conNotas(f, fis.id);
  const c = await f.abrir('c', pasaje({ intencion: 'contradiccion', nota: ref('duda') }));
  assert.match(c.content, /His note is set against this other passage, from «Óptica», p\. 7 \(in the notebook «Notas de Óptica»\):\n> La luz es una onda\.\n/);
  assert.match(c.content, /Compare the two claims: what each says, its scope and the conditions under which it holds\. Do not take for granted that either is false/);
  assert.doesNotMatch(c.content, /not linked/);
  assert.ok(c.details.lineas.includes('Lo contrastas con «La luz es una onda.», de «Óptica», p. 7, en la nota «Notas de Óptica».'));
  assert.equal(c.details.aviso, undefined);
  assert.equal(c.details.intencion, 'contradiccion');
});

test('contradicción sin pasaje enlazado (sin nota, sin enlace o con un enlace roto): no se bloquea, avisa y pide ayudar a localizarlo sin inventarlo', async t => {
  const f = await fixture(t);
  const { fis } = await espacioConUnidad(f);
  conNotas(f, fis.id);
  for (const [chat, extra] of [['c1', {}], ['c2', { nota: ref('sola') }], ['c3', { nota: ref('rota') }]] as const) {
    const c = await f.abrir(chat, pasaje({ intencion: 'contradiccion', ...extra }));
    assert.match(c.content, /his note is not linked to a second passage yet\. Do not invent that passage or guess what it says\. Help him find where the other claim is/);
    assert.equal(c.details.aviso, 'Falta el segundo pasaje de la contradicción. El tutor te ayudará a localizarlo, sin inventarlo.');
    assert.doesNotMatch(c.content, /set against this other passage/);
  }
});

test('la nota se lee en el servidor: una nota inexistente, de otro documento, o una intención sin pasaje, se rechazan', async t => {
  const f = await fixture(t);
  const { fis, unidad } = await espacioConUnidad(f);
  conNotas(f, fis.id);
  await assert.rejects(f.abrir('c1', pasaje({ intencion: 'entender', nota: ref('no-existe') })), /La nota no existe/);
  await assert.rejects(f.abrir('c2', pasaje({ intencion: 'entender', nota: { notebookId: 'nb-otro', blockId: 'b-otro' } })), /no es de este documento/);
  await assert.rejects(f.abrir('c3', pasaje({ intencion: 'adivinar' })), /input\.intencion must be/);
  await assert.rejects(f.abrir('c4', { tipo: 'unidad', unitId: unidad.id, intencion: 'entender' }), /only apply to a passage/);
  await assert.rejects(f.abrir('c5', pasaje({ nota: { notebookId: 'nb-1', blockId: 'duda', extra: 1 } })), /not allowed/);
  assert.deepEqual(await f.call('conversaciones'), []);
});

test('la intención y la nota no cambian dónde queda la conversación: en la unidad desde la que se leía', async t => {
  const f = await fixture(t);
  const { fis, unidad } = await espacioConUnidad(f);
  conNotas(f, fis.id);
  const c = await f.abrir('c', pasaje({ intencion: 'entender', nota: ref('duda'), unitId: unidad.id }));
  assert.equal(c.details.unidadId, unidad.id);
  assert.ok(c.details.lineas.includes('Unidad: Leyes de Newton'));
  const lectura = await f.call<{ conversaciones: { id: string }[] }>('unidad', { id: unidad.id });
  assert.deepEqual(lectura.conversaciones.map(x => x.id), ['c']);
});

test('una unidad abierta desde «Empezar» lleva la intención «aprender» en su contexto; sin ella, el contexto es el de siempre', async t => {
  const f = await fixture(t);
  const { unidad } = await espacioConUnidad(f);
  const sin = await f.abrir('chat-sin', { tipo: 'unidad', unitId: unidad.id });
  assert.doesNotMatch(sin.content, /«Empezar»/);
  const con = await f.abrir('chat-con', { tipo: 'unidad', unitId: unidad.id, intencion: 'aprender' });
  assert.match(con.content, /He opened it with «Empezar»: his intent is already known, to learn something new\./);
  assert.equal(con.content.replace(/\nHe opened it with «Empezar».*\./, ''), sin.content, 'solo añade esa línea');
  await assert.rejects(async () => f.abrir('chat-mal', { tipo: 'unidad', unitId: unidad.id, intencion: 'entender' }), /intencion/);
});
