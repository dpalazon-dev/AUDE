/**
 * Recomendaciones del tutor, la Propuesta de «Preparar un hito» (ticket 22 de agente-proactivo): el cambio de plan que el modelo
 * económico redacta cuando la recomendación se hace vigente, su ciclo de vida acoplado y su libro de gasto. Estudio construido y
 * sus operaciones llamadas por nombre, el almacén real en una carpeta temporal y solo el reloj y la inferencia simulados.
 */
import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { crearEstudio } from '../src/estudio/estudio.ts';
import { PLAZO_DE_LA_LLAMADA_MS } from '../src/estudio/recomendaciones/propuesta.ts';
import { createLibroDeRecomendaciones, TOPE_DE_LLAMADAS_POR_DIA } from '../src/estudio/recomendaciones/libro-recomendaciones.ts';
import { parseRecomendacion } from '../src/estudio/recomendaciones/registro.ts';
import { openStudyStore } from '../src/estudio/study/store.ts';

interface Recomendacion {
  id: string; tipo: string; ancla: { tipo: string; id: string }; elementoId: string | null; estado: string; cerradaEn: string | null;
  caducidad: string | null; conversacionId: string | null; propuestaId: string | null;
}
interface Plan { id: string; revision: number }
interface Cambio { id: string; status: string; ops: { op: string }[]; rationale: string; author: string }

const HORA = 3_600_000;
const DIA = 24 * HORA;
const AHORA = Date.parse('2026-11-30T09:00:00.000Z');
const fechaEn = (dias: number) => new Date(AHORA + dias * DIA).toISOString().slice(0, 10);

type Respuesta = string | Error;
interface Peticion { purpose: string; model: { provider: string; id: string }; user: string }

/** Estudio con un modelo económico (o sin él) y una inferencia que responde lo que cada prueba le diga. */
async function fixture(t: TestContext, { economico = true, antes }: { economico?: boolean; antes?: (dataDirectory: string) => void } = {}) {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: AHORA });
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'estudio-recomendaciones-propuesta-'));
  const dataDirectory = path.join(root, 'data');
  antes?.(dataDirectory);
  const peticiones: Peticion[] = [];
  const respuestas: (() => Respuesta | Promise<Respuesta>)[] = [];
  const avisos: string[] = [];
  const cierre = new AbortController();
  const ajustes = { recomendaciones: true };
  const estudio = crearEstudio({
    dataDirectory, signal: cierre.signal, avisar: (topic: string) => { avisos.push(topic); }, recomendacionesActivas: () => ajustes.recomendaciones,
    learning: { getSession: () => null, listSessions: () => [] },
    inference: {
      async catalog() { return { slots: economico ? { cheap: { model: { provider: 'test', id: 'barato' } } } : {} }; },
      async complete(request: { purpose: string; model: { provider: string; id: string }; signal?: AbortSignal; context: { messages: { content: string }[] } }) {
        peticiones.push({ purpose: request.purpose, model: request.model, user: request.context.messages[0]!.content });
        const siguiente = respuestas.shift();
        if (!siguiente) throw new Error('sin respuesta preparada');
        // Como la inferencia real, atiende la señal de la petición.
        const abortada = new Promise<never>((_, rechazar) => request.signal?.addEventListener('abort', () => rechazar(new Error('abortada')), { once: true }));
        const r = await Promise.race([siguiente(), abortada]);
        if (r instanceof Error) throw r;
        return { stopReason: 'stop', content: [{ type: 'text', text: r }], usage: { input: 120, output: 40, cacheRead: 0, cacheWrite: 0 } };
      },
    },
  } as unknown as Parameters<typeof crearEstudio>[0]);
  const store = openStudyStore(path.join(dataDirectory, 'study'));
  t.after(() => { estudio.detener(); fs.rmSync(root, { recursive: true, force: true }); });
  const call = async <T>(name: string, input?: unknown) => await estudio.operaciones[name]!(input) as T;
  const vigentes = () => call<Recomendacion[]>('recomendaciones');
  const vigente = async () => (await vigentes())[0] ?? null;
  /** Deja que termine la llamada simulada y vuelve a leer: la recomendación se hace vigente cuando la Propuesta está o falla. */
  const asentar = async () => { for (let i = 0; i < 8; i++) await new Promise(r => setImmediate(r)); return vigente(); };
  const avanzar = (ms: number) => t.mock.timers.tick(ms);
  const libro = (): Record<string, unknown>[] => {
    try { return fs.readFileSync(path.join(dataDirectory, 'propuestas-del-tutor.jsonl'), 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l) as Record<string, unknown>); } catch { return []; }
  };
  const cambios = () => store.listProposals() as unknown as Cambio[];
  return { cierre, ajustes, estudio, call, store, vigente, asentar, avanzar, respuestas, peticiones, avisos, libro, cambios, registro: () => store.listRecomendaciones() as unknown as Recomendacion[], dataDirectory };
}
type F = Awaited<ReturnType<typeof fixture>>;

async function planConHito(f: F, goal = 'Dominar álgebra lineal', dias = 10) {
  const creado = await f.call<Plan>('crear-plan', { goal });
  const hecho = await f.call<{ id: string; revision: number; elementos: { id: string; titulo: string }[] }>('cambiar-plan', {
    id: creado.id, expectedRevision: creado.revision,
    ops: [{ op: 'add', tipo: 'tema', titulo: 'Vectores' }, { op: 'add', tipo: 'tema', titulo: 'Matrices' }, { op: 'add', tipo: 'hito', titulo: 'Parcial', fecha: fechaEn(dias) }],
  });
  return { id: hecho.id, revision: hecho.revision, ids: Object.fromEntries(hecho.elementos.map(e => [e.titulo, e.id])) };
}

const cambioDelModelo = (titulo = 'Repasar Vectores') => JSON.stringify({ ops: [{ op: 'add', tipo: 'tarea', titulo, index: 2 }], rationale: 'Un repaso corto antes del parcial.' });

/** La recomendación del hito ya vigente, con su Propuesta generada por el modelo simulado. */
async function conPropuesta(f: F, goal?: string) {
  f.respuestas.push(() => cambioDelModelo());
  const p = await planConHito(f, goal);
  assert.equal(await f.vigente(), null, 'mientras el modelo redacta, la recomendación espera');
  const r = (await f.asentar())!;
  assert.ok(r, 'hecha vigente cuando la Propuesta está');
  return { p, r };
}

test('la recomendación del hito espera a su Propuesta y se hace vigente con ella, un cambio del tutor que ya existe como registro', async t => {
  const f = await fixture(t);
  const { p, r } = await conPropuesta(f);
  assert.equal(r.tipo, 'preparar-hito');
  assert.deepEqual(r.ancla, { tipo: 'plan', id: p.id });
  assert.ok(r.propuestaId);
  const cambio = f.cambios().find(c => c.id === r.propuestaId)!;
  assert.equal(cambio.status, 'pendiente');
  assert.equal(cambio.author, 'tutor');
  assert.equal(cambio.rationale, 'Un repaso corto antes del parcial.');
  assert.equal(f.cambios().length, 1);
  assert.ok(f.avisos.length > 0, 'las pantallas se enteran de que nació');
  // Una sola llamada, con el modelo económico y propósito de fondo, nunca el fuerte.
  assert.equal(f.peticiones.length, 1);
  assert.deepEqual([f.peticiones[0]!.purpose, f.peticiones[0]!.model], ['background', { provider: 'test', id: 'barato' }]);
  assert.match(f.peticiones[0]!.user, /Vectores/);
  assert.match(f.peticiones[0]!.user, new RegExp(p.ids['Parcial']!));
  // Más evaluaciones no repiten la llamada.
  f.avanzar(10_000);
  await f.vigente(); await f.vigente();
  assert.equal(f.peticiones.length, 1);
});

test('el libro de gasto lleva una línea por llamada con instante, día, tipo, objeto, resultado, modelo, tokens y duración', async t => {
  const f = await fixture(t);
  const { p } = await conPropuesta(f);
  const lineas = f.libro();
  assert.equal(lineas.length, 1);
  assert.deepEqual(lineas[0], {
    at: new Date(AHORA).toISOString(), dia: '2026-11-30', tipo: 'preparar-hito', objeto: p.id, resultado: 'propuesta', model: 'test/barato',
    input: 120, output: 40, cacheRead: 0, cacheWrite: 0, ms: 0,
  });
});

test('mientras la recomendación está vigente su Propuesta no aparece en «Por decidir»; su superficie trae las líneas legibles y Aplicar', async t => {
  const f = await fixture(t);
  const { r } = await conPropuesta(f);
  assert.deepEqual((await f.call<{ cambios: unknown[] }>('por-decidir')).cambios, []);
  const { surface } = (await f.call<{ surface: { createSurface: { components: Record<string, unknown>[] } } }>('superficie', { componente: 'RecomendacionDelTutor', id: r.id }))!;
  const raiz = surface.createSurface.components[0]!;
  assert.deepEqual(raiz.propuesta, ['Añadir la tarea «Repasar Vectores» en la posición 3']);
  assert.deepEqual(raiz.aplicar, { functionCall: { '@call': 'aplicarCambio', args: { id: r.propuestaId } } });
});

test('aplicar la Propuesta acepta la recomendación, sin conversación', async t => {
  const f = await fixture(t);
  const { p, r } = await conPropuesta(f);
  await f.call('aplicar-propuesta', { id: r.propuestaId });
  assert.equal(await f.vigente(), null);
  const cerrada = f.registro().find(x => x.id === r.id)!;
  assert.deepEqual([cerrada.estado, cerrada.conversacionId, cerrada.caducidad], ['aceptada', null, null]);
  assert.equal(f.cambios()[0]!.status, 'aplicada');
  assert.ok(f.store.getPlan(p.id)!.elementos.some(e => e.titulo === 'Repasar Vectores'), 'el cambio se aplicó al plan');
});

test('descartar la recomendación rechaza su Propuesta', async t => {
  const f = await fixture(t);
  const { r } = await conPropuesta(f);
  await f.call('descartar-recomendacion', { id: r.id });
  assert.equal(f.registro().find(x => x.id === r.id)!.estado, 'descartada');
  assert.equal(f.cambios()[0]!.status, 'rechazada');
  assert.deepEqual((await f.call<{ cambios: unknown[] }>('por-decidir')).cambios, [], 'ya no queda nada por decidir');
});

test('rechazar la Propuesta donde sea descarta la recomendación', async t => {
  const f = await fixture(t);
  const { r } = await conPropuesta(f);
  await f.call('rechazar-propuesta', { id: r.propuestaId });
  assert.equal(await f.vigente(), null);
  assert.equal(f.registro().find(x => x.id === r.id)!.estado, 'descartada');
});

test('si la recomendación caduca, su Propuesta queda obsoleta', async t => {
  const f = await fixture(t);
  const { r } = await conPropuesta(f);
  // El hito pasa: el disparador deja de cumplirse.
  f.avanzar(11 * DIA);
  assert.equal(await f.vigente(), null);
  const cerrada = f.registro().find(x => x.id === r.id)!;
  assert.equal(cerrada.estado, 'caducada');
  assert.equal(f.cambios().find(c => c.id === r.propuestaId)!.status, 'obsoleta');
  assert.deepEqual((await f.call<{ cambios: unknown[] }>('por-decidir')).cambios, []);
});

test('si la Propuesta caduca porque el plan cambió y ya no encaja, la recomendación caduca con ella', async t => {
  const f = await fixture(t);
  let p!: Awaited<ReturnType<typeof planConHito>>;
  f.respuestas.push(() => JSON.stringify({ ops: [{ op: 'remove', elementoId: p.ids['Vectores'] }], rationale: 'Ya lo sabes.' }));
  p = await planConHito(f);
  await f.vigente();
  const r = (await f.asentar())!;
  assert.ok(r.propuestaId);
  // Quien estudia borra ese elemento por su cuenta: el cambio ya no encaja.
  await f.call('cambiar-plan', { id: p.id, expectedRevision: f.store.getPlan(p.id)!.revision, ops: [{ op: 'remove', elementoId: p.ids['Vectores'] }] });
  assert.equal(await f.vigente(), null);
  const cerrada = f.registro().find(x => x.id === r.id)!;
  assert.deepEqual([cerrada.estado, cerrada.caducidad], ['caducada', 'disparador']);
  assert.equal(f.cambios().find(c => c.id === r.propuestaId)!.status, 'obsoleta');
});

test('«Hablarlo» acepta la recomendación y su Propuesta vuelve a «Por decidir», con sus líneas en el contexto', async t => {
  const f = await fixture(t);
  const { r } = await conPropuesta(f);
  const contexto = await f.call<{ content: string }>('contexto-conversacion', { chatId: 'chat-1', tipo: 'recomendacion', recomendacionId: r.id });
  assert.match(contexto.content, /Añadir la tarea «Repasar Vectores»/);
  assert.equal(f.registro().find(x => x.id === r.id)!.estado, 'aceptada');
  const por = await f.call<{ cambios: { id: string; descripcion: string[] }[] }>('por-decidir');
  assert.deepEqual(por.cambios.map(c => c.id), [r.propuestaId]);
});

test('sin modelo económico todo sigue como sin Propuesta: vigente de inmediato, sin llamadas, sin libro y sin aviso de error', async t => {
  const f = await fixture(t, { economico: false });
  await planConHito(f);
  await f.vigente();
  const r = (await f.asentar())!;
  assert.equal(r.tipo, 'preparar-hito');
  assert.equal(r.propuestaId, null);
  assert.equal(f.peticiones.length, 0, 'ni el modelo fuerte ni ningún otro');
  assert.deepEqual(f.libro(), []);
  assert.deepEqual(f.cambios(), []);
});

test('un fallo del modelo deja la recomendación vigente sin Propuesta y queda en el libro', async t => {
  const f = await fixture(t);
  f.respuestas.push(() => new Error('429'));
  await planConHito(f);
  await f.vigente();
  const r = (await f.asentar())!;
  assert.equal(r.propuestaId, null);
  assert.deepEqual(f.libro().map(l => l.resultado), ['fallo']);
  assert.deepEqual(f.cambios(), []);
  assert.equal(f.peticiones.length, 1, 'un intento, sin reintento');
});

test('una respuesta que no es un cambio válido para el plan cuenta como fallo y no deja Propuesta; sin nada que cambiar, es «sin-propuesta»', async t => {
  const inventado = await fixture(t);
  inventado.respuestas.push(() => JSON.stringify({ ops: [{ op: 'remove', elementoId: 'no-existe' }], rationale: 'x' }));
  await planConHito(inventado);
  await inventado.vigente();
  assert.equal((await inventado.asentar())!.propuestaId, null);
  assert.deepEqual(inventado.libro().map(l => l.resultado), ['fallo']);
});

test('si el modelo no ve nada que cambiar, la recomendación sale sin Propuesta y la llamada queda como «sin-propuesta»', async t => {
  const f = await fixture(t);
  f.respuestas.push(() => JSON.stringify({ ops: [], rationale: '' }));
  await planConHito(f);
  await f.vigente();
  assert.equal((await f.asentar())!.propuestaId, null);
  assert.deepEqual(f.libro().map(l => l.resultado), ['sin-propuesta']);
});

test('con el tope de diez llamadas al día, o con tres fallos seguidos hoy, no se llama y todo sigue como sin Propuesta', async t => {
  const hoy = '2026-11-30';
  const base = { at: `${hoy}T08:00:00.000Z`, dia: hoy, tipo: 'preparar-hito', objeto: 'x', resultado: 'propuesta', model: 'test/barato', input: 1, output: 1, cacheRead: 0, cacheWrite: 0, ms: 1 };
  const tope = await fixture(t, { antes: d => { fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(d, 'propuestas-del-tutor.jsonl'), Array.from({ length: TOPE_DE_LLAMADAS_POR_DIA }, () => JSON.stringify(base)).join('\n') + '\n'); } });
  await planConHito(tope);
  await tope.vigente();
  assert.equal((await tope.asentar())!.propuestaId, null);
  assert.equal(tope.peticiones.length, 0);
  assert.equal(tope.libro().length, TOPE_DE_LLAMADAS_POR_DIA, 'nada que apuntar: no hubo llamada');
});

test('tres fallos seguidos hoy cortan las llamadas hasta mañana', async t => {
  const f = await fixture(t, { antes: d => { fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(d, 'propuestas-del-tutor-fallos.json'), JSON.stringify({ dia: '2026-11-30', n: 3 })); } });
  await planConHito(f);
  await f.vigente();
  const r = (await f.asentar())!;
  assert.equal(r.propuestaId, null);
  assert.equal(f.peticiones.length, 0);
  // Al día siguiente la cuenta se reinicia: otra recomendación vuelve a llamar.
  await f.call('descartar-recomendacion', { id: r.id });
  f.respuestas.push(() => cambioDelModelo());
  await planConHito(f, 'Otro plan', 12);
  f.avanzar(DIA + HORA);
  await f.vigente();
  await f.asentar();
  assert.equal(f.peticiones.length, 1);
});

test('el libro corta tras tres fallos seguidos, un acierto los reinicia y cambiar de día los reinicia', t => {
  t.mock.timers.enable({ apis: ['Date'], now: AHORA });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'libro-recomendaciones-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const libro = createLibroDeRecomendaciones(dir, { now: () => new Date().toISOString(), timeZone: 'Europe/Madrid' });
  const linea = (resultado: 'propuesta' | 'fallo') => ({ at: new Date().toISOString(), tipo: 'preparar-hito' as const, objeto: 'p', resultado, model: 'test/barato', input: 0, output: 0, cacheRead: 0, cacheWrite: 0, ms: 1 });
  const cerrar = (resultado: 'propuesta' | 'fallo') => libro.abrir().cerrar(linea(resultado));
  cerrar('fallo'); cerrar('fallo');
  assert.equal(libro.puedeLlamar(), true);
  cerrar('propuesta');
  assert.equal(libro.fallosSeguidos(), 0);
  cerrar('fallo'); cerrar('fallo'); cerrar('fallo');
  assert.equal(libro.fallosSeguidos(), 3);
  assert.equal(libro.puedeLlamar(), false);
  t.mock.timers.setTime(AHORA + DIA);
  assert.equal(libro.puedeLlamar(), true, 'otro día');
  // Las llamadas en curso ya cuentan para el tope.
  const abiertas = Array.from({ length: TOPE_DE_LLAMADAS_POR_DIA }, () => libro.abrir());
  assert.equal(libro.puedeLlamar(), false);
  abiertas.forEach(a => a.cerrar(linea('propuesta')));
  assert.equal(libro.lineas().length, 6 + TOPE_DE_LLAMADAS_POR_DIA);
});

test('la llamada no bloquea: mientras dura no hay recomendación, el resto de Estudio responde y, al terminar, se hace vigente; una sola llamada', async t => {
  const f = await fixture(t);
  let terminar!: (r: string) => void;
  f.respuestas.push(() => new Promise<string>(resolve => { terminar = resolve; }));
  await planConHito(f);
  assert.equal(await f.vigente(), null);
  await new Promise(r => setImmediate(r));
  // Sigue en vuelo: leer el inicio y volver a evaluar no lanza otra llamada ni se queda esperando.
  await f.call('inicio');
  f.avanzar(1000);
  assert.equal(await f.vigente(), null);
  assert.equal(f.peticiones.length, 1);
  terminar(cambioDelModelo());
  const r = (await f.asentar())!;
  assert.ok(r.propuestaId);
  assert.equal(f.peticiones.length, 1);
});

test('si el plan ya tiene un cambio del tutor pendiente, la recomendación del hito no se dispara (y no se llama al modelo)', async t => {
  const f = await fixture(t);
  const p = await planConHito(f);
  // Un cambio del tutor ya esperando en «Por decidir».
  f.store.saveProposal({
    id: 'cambio-ya-pendiente', revision: 1, planId: p.id, baseRevision: p.revision, ops: [{ op: 'add', tipo: 'tarea', titulo: 'Ejercicios' }],
    rationale: 'Práctica', author: 'tutor', status: 'pendiente', createdAt: new Date(AHORA).toISOString(),
  }, null);
  await f.vigente();
  const r = await f.asentar();
  assert.equal(r?.tipo === 'preparar-hito' ? r : null, null);
  assert.equal(f.peticiones.length, 0);
});

test('una llamada que no vuelve vence a los 60 s: cuenta como fallo, libera la espera y la recomendación sale sin Propuesta', async t => {
  const f = await fixture(t);
  f.respuestas.push(() => new Promise<string>(() => { /* nunca responde */ }));
  await planConHito(f);
  assert.equal(await f.vigente(), null);
  await f.asentar();
  assert.equal(await f.vigente(), null, 'sigue esperando dentro del plazo');
  f.avanzar(PLAZO_DE_LA_LLAMADA_MS);
  const r = (await f.asentar())!;
  assert.ok(r, 'el plazo libera el motor');
  assert.equal(r.propuestaId, null);
  assert.deepEqual(f.libro().map(l => l.resultado), ['fallo']);
  assert.equal(JSON.parse(fs.readFileSync(path.join(f.dataDirectory, 'propuestas-del-tutor-fallos.json'), 'utf8')).n, 1);
});

test('cerrar la aplicación durante la llamada no cuenta como fallo para el corte ni deja nada guardado', async t => {
  const f = await fixture(t);
  f.respuestas.push(() => new Promise<string>(() => { /* sigue en vuelo */ }));
  await planConHito(f);
  await f.vigente();
  await f.asentar();
  f.cierre.abort();
  for (let i = 0; i < 8; i++) await new Promise(r => setImmediate(r));
  assert.deepEqual(f.libro().map(l => l.resultado), ['abortado']);
  assert.equal(fs.existsSync(path.join(f.dataDirectory, 'propuestas-del-tutor-fallos.json')), false, 'ningún fallo anotado');
  assert.deepEqual(f.cambios(), []);
});

test('la misma clave (plan, hito, revisión) no vuelve a llamar en el día: si la recomendación caduca por ajuste y la candidata vuelve, reutiliza las ops', async t => {
  const f = await fixture(t);
  const { r } = await conPropuesta(f);
  f.ajustes.recomendaciones = false;
  f.estudio.alCambiarAjustes();
  f.avanzar(300);
  assert.equal(await f.vigente(), null);
  assert.equal(f.cambios().find(c => c.id === r.propuestaId)!.status, 'obsoleta');
  f.ajustes.recomendaciones = true;
  f.estudio.alCambiarAjustes();
  f.avanzar(300);
  const nueva = (await f.asentar())!;
  assert.notEqual(nueva.id, r.id);
  assert.ok(nueva.propuestaId && nueva.propuestaId !== r.propuestaId, 'una Propuesta nueva con las mismas ops');
  assert.equal(f.peticiones.length, 1, 'sin segunda llamada');
  assert.deepEqual(f.cambios().find(c => c.id === nueva.propuestaId)!.ops, f.cambios().find(c => c.id === r.propuestaId)!.ops);
  assert.equal(f.libro().length, 1);
});

test('si el plan cambia después de redactar la Propuesta, esta pasa a obsoleta en lugar de aplicarse y la recomendación caduca', async t => {
  const f = await fixture(t);
  const { p, r } = await conPropuesta(f);
  // Quien estudia edita el plan sin tocar nada de lo que cita: los lugares posicionales ya no apuntan a donde el modelo quiso.
  await f.call('cambiar-plan', { id: p.id, expectedRevision: f.store.getPlan(p.id)!.revision, ops: [{ op: 'add', tipo: 'tarea', titulo: 'Otra cosa', index: 0 }] });
  await assert.rejects(f.call('aplicar-propuesta', { id: r.propuestaId }));
  assert.equal(f.cambios().find(c => c.id === r.propuestaId)!.status, 'obsoleta');
  assert.ok(!f.store.getPlan(p.id)!.elementos.some(e => e.titulo === 'Repasar Vectores'), 'no se aplicó');
  assert.equal(f.registro().find(x => x.id === r.id)!.estado, 'caducada');
});

for (const quitar of ['hecho', 'hito', 'unidad'] as const) {
  test(`las ops que quitan ${quitar === 'hito' ? 'el propio hito' : quitar === 'hecho' ? 'lo hecho' : 'un tema con unidad'} descartan la Propuesta entera`, async t => {
    const f = await fixture(t);
    let p!: Awaited<ReturnType<typeof planConHito>>;
    f.respuestas.push(() => JSON.stringify({ ops: [{ op: 'add', tipo: 'tarea', titulo: 'Repaso', index: 0 }, { op: 'remove', elementoId: p.ids[quitar === 'hito' ? 'Parcial' : 'Matrices'] }], rationale: 'x' }));
    p = await planConHito(f, `Plan ${quitar}`);
    if (quitar === 'hecho') await f.call('cambiar-plan', { id: p.id, expectedRevision: p.revision, ops: [{ op: 'edit', elementoId: p.ids['Matrices'], hecho: true }] });
    if (quitar === 'unidad') await f.call('trabajar-tema', { planId: p.id, elementoId: p.ids['Matrices'] });
    await f.vigente();
    const r = (await f.asentar())!;
    assert.ok(r, quitar);
    assert.equal(r.propuestaId, null, `quitar ${quitar}`);
    assert.deepEqual(f.libro().map(l => l.resultado), ['fallo'], quitar);
    assert.deepEqual(f.cambios(), [], quitar);
  });
}

test('el cambio de una recomendación vigente tampoco aparece en la lista de cambios de la página del plan', async t => {
  const f = await fixture(t);
  const { p } = await conPropuesta(f);
  const plan = (await f.call<{ planes: { id: string; cambios: unknown[] }[] }>('planes')).planes.find(x => x.id === p.id)!;
  assert.deepEqual(plan.cambios, []);
});

test('el motivo cita como mucho dos elementos débiles y cuenta el resto', async t => {
  const f = await fixture(t, { economico: false });
  const creado = await f.call<Plan>('crear-plan', { goal: 'Plan largo' });
  await f.call('cambiar-plan', { id: creado.id, expectedRevision: creado.revision, ops: [
    ...['Uno', 'Dos', 'Tres', 'Cuatro'].map(titulo => ({ op: 'add', tipo: 'tema', titulo })), { op: 'add', tipo: 'hito', titulo: 'Parcial', fecha: fechaEn(5) },
  ] });
  await f.vigente();
  const r = (await f.asentar()) as unknown as { motivo: { visto: string } };
  assert.match(r.motivo.visto, /«Uno» y «Dos»|«Uno», «Dos» y 2 más/);
  assert.match(r.motivo.visto, /2 más/);
  assert.doesNotMatch(r.motivo.visto, /Tres|Cuatro/);
});

test('los registros anteriores a la Propuesta se leen sin ella', () => {
  const antiguo = {
    id: 'r1', revision: 1, tipo: 'preparar-hito', ancla: { tipo: 'plan', id: 'p1' }, elementoId: 'h1', filas: ['t1'], areaId: null,
    motivo: { visto: 'v', recomendado: 'r' }, estado: 'vigente', creadaEn: new Date(AHORA).toISOString(), cerradaEn: null, aplazadaEn: null, mostradaEn: null, caducidad: null, conversacionId: null,
  };
  assert.equal(parseRecomendacion(antiguo).propuestaId, null);
  assert.throws(() => parseRecomendacion({ ...antiguo, estado: 'aceptada', cerradaEn: new Date(AHORA).toISOString() }), /propuestaId/);
  assert.equal(parseRecomendacion({ ...antiguo, estado: 'aceptada', cerradaEn: new Date(AHORA).toISOString(), propuestaId: 'c1' }).estado, 'aceptada');
});
