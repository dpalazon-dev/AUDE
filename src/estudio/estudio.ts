import path from 'node:path';
import { randomUUID } from 'node:crypto';
import type { Inferencia, Instrucciones, Aprendizaje, ContextoHerramientas, Herramientas } from './entorno.ts';
import { aportacion } from './aporta.ts';
import { CHAT_INSTRUCTIONS, LENSES, PRECEDENCE, PROBE_INSTRUCTIONS, STUDY_INSTRUCTIONS, TEACH_INSTRUCTIONS } from './instructions.ts';
import { createOperations } from './operations.ts';
import { createLecturas, faltaDefinir } from './armazon.ts';
import { leerInicio, leerPorDecidir } from './inicio.ts';
import { createAgenda, createHecho } from './agenda.ts';
import { createRitmo } from './ritmo.ts';
import { createPaleta } from './paleta.ts';
import { createPracticeService } from './practice/service.ts';
import { DOCUMENT_PREFIX } from './practice/prompts.ts';
import { createDocumentService, documentConfig } from './documents/incorporar.ts';
import { createDoclingService } from './docling.ts';
import { OP_DOCLING_CANCELAR, OP_DOCLING_ESTADO, OP_DOCLING_PREPARAR } from '../core/docling-estado.ts';
import { fields, id, text } from './study/schema.ts';
import { StudyError, type StudyUnit } from './study/types.ts';
import { kbConfig, openKbRepo } from './kb/repo.ts';
import { createKbService } from './kb/service.ts';
import { createKbCache } from './kb/cache.ts';
import { registrosSinVigencia } from './kb/vigencia.ts';
import { createGrafoService, fuentesOriginales } from './grafo/servicio.ts';
import { separarContexto, unidadesRelacionadas } from './grafo/nacimiento.ts';
import { modeloGrafo } from './grafo/modelo.ts';
import { createKbSearch } from './kb/corpus.ts';
import { extractProbeDump } from './probe.ts';
import { createCiclo } from './study/ciclo.ts';
import { openStudyStore } from './study/store.ts';
import { migrarPlanes } from './study/migracion.ts';
import { createAreaService, inArea, type AreaFilter } from './study/areas.ts';
import { createStudyTools } from './tools.ts';
import { createSessionService } from './sessions/service.ts';
import { createContextos } from './sessions/contexto.ts';
import { notaDePractica, type MensajeDeConversacion, type NotaDePractica } from './sessions/practica-en-contexto.ts';
import { notaDeDecisiones, type NotaDeDecisiones } from './sessions/decisiones-en-contexto.ts';
import { filasConversaciones } from './sessions/lista.ts';
import { createUploadService } from './documents/subidas.ts';
import { createNotebookService } from './notebooks/service.ts';
import { createAceptacion } from './notebooks/aceptar.ts';
import { createMargen } from './notebooks/margen.ts';
import { createLibro } from './notebooks/libro-proactivo.ts';
import { createLibroDeRecomendaciones } from './recomendaciones/libro-recomendaciones.ts';
import { createGeneradorDePropuestas } from './recomendaciones/propuesta.ts';
import { createPersonajes } from './notebooks/personajes.ts';
import { createGeneradorPreguntas } from './notebooks/generar-preguntas.ts';
import { documentLinks, removeDocument } from './documents/borrar.ts';

import { CHANGED_TOPIC } from './topics.ts';
import { createSuperficies } from './superficies.ts';
import { createRecomendaciones } from './recomendaciones/service.ts';
import { describirRecomendacion } from './recomendaciones/descripcion.ts';
const TIME_ZONE = 'Europe/Madrid';
/** Characters of source text handed to the model per task. */
const EXCERPT_MAX = 12000;

type Operacion = (input: unknown) => unknown | Promise<unknown>;

/** Lo que Estudio necesita del resto de la aplicación. */
export interface EstudioDeps {
  /** Carpeta de datos de Estudio. */
  dataDirectory: string;
  /** Se aborta cuando Estudio deja de estar activo. */
  signal: AbortSignal;
  inference: Inferencia;
  /** Las conversaciones del núcleo: Estudio solo las lee. */
  learning: Pick<Aprendizaje, 'listSessions' | 'getSession'>;
  /** Avisa a las pantallas abiertas de que algo cambió. */
  avisar(tema: string): void;
  /** El interruptor «Recomendaciones del tutor» de Ajustes; se lee al evaluar. */
  recomendacionesActivas(): boolean;
  /** Anota un evento en el registro de la sesión, si está activo. */
  registrarEvento?(evento: string, datos: Record<string, unknown>): void;
}

export interface Estudio {
  /** Las operaciones de la interfaz (`/api/estudio`), por nombre. */
  operaciones: Record<string, Operacion>;
  /** Lo que Estudio añade a las instrucciones del agente en este turno (vacío si no es el agente de charla, el sondeador ni el tutor). */
  instruccionesPara(context: ContextoHerramientas): string[];
  /** La práctica de la unidad de la conversación para escribirla antes del siguiente mensaje de quien estudia, o null si no hay nada nuevo que decir (solo lee). */
  practicaDeLaUnidad(chatId: string, mensajes: readonly MensajeDeConversacion[]): NotaDePractica | null;
  /** Lo que quien estudia decidió sobre las propuestas del tutor en la conversación y el modelo aún no sabe, para escribirlo antes de su siguiente mensaje; null si no hay nada nuevo (solo lee). */
  decisionesDeLasPropuestas(chatId: string, mensajes: readonly MensajeDeConversacion[]): NotaDeDecisiones | null;
  /** Herramientas del agente de charla, el sondeador y el tutor para un turno (ninguna para otros agentes). */
  herramientas(context: ContextoHerramientas): ReturnType<Herramientas['create']>;
  /** La lista de conversaciones cambió (se creó, renombró, borró…). */
  alCambiarChats(): void;
  /** Terminó un turno de la conversación. */
  alTerminarTurno(chatId: string): void;
  /** Se guardaron los ajustes: se reevalúan las recomendaciones del tutor (apagadas se retiran; encendidas, desde cero). */
  alCambiarAjustes(): void;
  detener(): void;
}

export function crearEstudio(deps: EstudioDeps): Estudio {
  if (deps.signal.aborted) throw new Error('Estudio se desactivó mientras arrancaba.');
  const now = () => new Date().toISOString();
  const study = openStudyStore(path.join(/*turbopackIgnore: true*/ deps.dataDirectory, 'study'));
  // Planes de antes de los elementos ligeros: se convierten una vez, antes de que nada los lea.
  migrarPlanes(study.root, now());
  const ops = createOperations(study, now);
  const ciclo = createCiclo(study, now);
  const areas = createAreaService(study, now, randomUUID);
  /** What every view shows: the active space, or everything («Todos»). */
  const filter = () => areas.activeId();
  let disposed = false;
  let invalidateSearch = () => {};
  let invalidateKb = () => {};
  let invalidateGrafo = () => {};
  const changed = () => { invalidateKb(); invalidateGrafo(); invalidateSearch(); recomendaciones.pedir(); if (!disposed && !deps.signal.aborted) deps.avisar(CHANGED_TOPIC); };
  const docConfig = documentConfig();
  // La lectura de PDF (Docling) se prepara solo cuando quien estudia lo pide; el estado llega a los clientes por `estudio-changed`.
  const docling = createDoclingService(docConfig, { avisar: deps.avisar, signal: deps.signal });
  const documents = createDocumentService(study, { config: docConfig, now, newId: randomUUID, signal: deps.signal, onChange: changed, area: filter });
  const sourceExcerpt = (unit: StudyUnit): string | null => {
    const parts = unit.sources.filter(s => s.path.startsWith(DOCUMENT_PREFIX))
      .map(s => documents.excerpt(s.path.slice(DOCUMENT_PREFIX.length), s.locator, EXCERPT_MAX))
      .filter((x): x is string => !!x);
    return parts.length > 0 ? parts.join('\n\n').slice(0, EXCERPT_MAX) : null;
  };
  // The knowledge base is opened lazily: nothing is created on disk until the learner uses it.
  const kbRepo = openKbRepo(kbConfig(), now);
  const kb = createKbService(study, kbRepo, documents, now);
  const practice = createPracticeService(study, { inference: deps.inference, now, newId: randomUUID, timeZone: TIME_ZONE, signal: deps.signal, sourceExcerpt, registrosDeUnidad: unit => registrosDeUnidad(unit), registrarEvento: deps.registrarEvento });
  const kbCache = createKbCache(kbRepo);
  invalidateKb = () => kbCache.invalidate();
  const kbRecords = () => { try { return kbCache.list(); } catch { return []; } };
  // Lo que una tarea declaró y hoy está retirado o sustituido, derivado cada vez; una base que no se puede leer no señala nada.
  const registrosSinVigenciaDe = (ids: readonly string[]) => {
    if (ids.length === 0) return [];
    try { return registrosSinVigencia(ids, kbCache.list().map(r => r.header), () => kbRepo.sustituciones()); } catch { return []; }
  };
  const grafo = createGrafoService({ registros: kbRecords, sustituciones: () => kbRepo.sustituciones(), store: study, now, timeZone: TIME_ZONE });
  invalidateGrafo = () => grafo.invalidate();
  const libraryDir = path.join(/*turbopackIgnore: true*/ deps.dataDirectory, 'biblioteca');
  const uploads = createUploadService({
    partsDir: path.join(/*turbopackIgnore: true*/ deps.dataDirectory, 'subidas'), libraryDir, newId: randomUUID,
    incorporate: (file, title) => documents.incorporate({ path: file, title }),
  });
  const sessions = createSessionService({ store: study, learning: deps.learning, inference: deps.inference, today: f => practice.today(f), area: () => areas.active(), kbRecords, now, signal: deps.signal, onChange: () => changed() });
  const lecturas = createLecturas(study, { now, timeZone: TIME_ZONE, conversaciones: f => sessions.list(f), planes: f => ops.plans(f), caducidad: ops.staleReason });
  // La agenda del inicio (ticket 05 de la segunda ronda): por día, lo hecho y lo pendiente del espacio activo.
  const fuentesAgenda = {
    store: study, sesiones: () => deps.learning.listSessions(), sesion: (chatId: string) => deps.learning.getSession(chatId),
    hoy: (f: AreaFilter) => practice.today(f), ruta: (f: AreaFilter) => practice.overview(f), pasos: (f: AreaFilter) => lecturas.pasos(f), now, timeZone: TIME_ZONE,
  };
  const hecho = createHecho(fuentesAgenda);
  const agenda = createAgenda(fuentesAgenda, hecho);
  // El ritmo (ticket 06 de la segunda ronda), con la misma definición de día estudiado que la agenda.
  const ritmo = createRitmo({ hecho, trazas: f => practice.progress(f).units.map(u => [...u.trace].reverse()), now, timeZone: TIME_ZONE });
  // Las recomendaciones del tutor: se evalúan tras cada escritura (`changed`), cada turno asentado y cada cambio de día.
  const propuestas = createGeneradorDePropuestas({ inference: deps.inference, signal: deps.signal, now, libro: createLibroDeRecomendaciones(deps.dataDirectory, { now, timeZone: TIME_ZONE }) });
  const recomendaciones = createRecomendaciones(study, {
    propuestas, proponer: ops.proposePlanChange, sugerir: ops.suggestCapability, caducidad: ops.staleReason,
    planes: f => ops.plans(f), unidades: f => study.listUnits().filter(u => u.status === 'activa' && inArea(u, f)), intentos: unitId => study.listAttempts(unitId), pasos: f => lecturas.pasos(f), ritmo: f => ritmo(f), sesiones: () => deps.learning.listSessions(), filter, now, newId: randomUUID, timeZone: TIME_ZONE, activas: deps.recomendacionesActivas,
    avisar: () => { if (!disposed && !deps.signal.aborted) deps.avisar(CHANGED_TOPIC); },
  });
  const superficies = createSuperficies(study, ops.staleReason, TIME_ZONE, kb);
  const contexto = createContextos({ store: study, lecturas, espacioActivo: filter, registrar: (chatId, vinculo) => sessions.register(chatId, vinculo), recomendaciones });
  const notebooks = createNotebookService(study, { now, newId: randomUUID, area: filter });
  const kbSearch = createKbSearch({
    records: () => kbCache.list(), documents: () => study.listDocuments(), almacen: docConfig.almacen,
    conversations: () => sessions.searchDocs(), notebooks: () => notebooks.searchDocs(),
  });
  invalidateSearch = () => kbSearch.invalidate();
  const personajes = createPersonajes(deps.dataDirectory);
  const margen = createMargen(study, { inference: deps.inference, signal: deps.signal, now, newId: randomUUID, buscar: q => kbSearch.search(q, { k: 8 }), libro: createLibro(deps.dataDirectory, { now, timeZone: TIME_ZONE }), personajes });
  // Lo que una pregunta o una tarea generadas pueden declarar poner a prueba: los hechos que citan las fuentes KBOL de los documentos dados y las síntesis relacionadas con la unidad.
  const registrosDe = (documentIds: readonly string[], unit: StudyUnit) => {
    const registros = kbRecords();
    const hashes = new Set(documentIds.map(d => study.getDocument(d)?.original?.sha256));
    const fuentes = fuentesOriginales(registros);
    const citadas = new Set(fuentes.filter(f => hashes.has(f.sha256)).map(f => f.id));
    const datos = { fuentes, unidades: study.listUnits(), documentos: study.listDocuments() };
    return modeloGrafo(registros).nodos.flatMap(n => {
      const aplica = n.tipo === 'hecho' ? n.citas.some(c => citadas.has(c))
        : n.tipo === 'sintesis' && unidadesRelacionadas(n.id, { ...datos, nacimiento: study.getNacimiento(n.id), citas: n.citas }).includes(unit.id);
      return aplica ? [{ id: n.id, texto: n.titulo === n.texto || !n.texto ? n.titulo : `${n.titulo}. ${n.texto}` }] : [];
    });
  };
  const registrosParaPreguntas = (documentId: string, unit: StudyUnit) => registrosDe([documentId], unit);
  const registrosDeUnidad = (unit: StudyUnit) => registrosDe(unit.sources.filter(s => s.path.startsWith(DOCUMENT_PREFIX)).map(s => s.path.slice(DOCUMENT_PREFIX.length)), unit);
  const preguntas = createGeneradorPreguntas(study, { inference: deps.inference, documents, signal: deps.signal, now, newId: randomUUID, registros: registrosParaPreguntas });
  // Las propuestas del margen (ticket 12d): aceptar crea el bloque o el borrador, descartar no deja rastro.
  const aceptacion = createAceptacion(study, { kb, now, newId: randomUUID });
  const paleta = createPaleta({
    search: (q, o) => kbSearch.search(q, o), store: study, conversaciones: f => sessions.list(f),
    registro: recordId => { try { return kbCache.get(recordId)?.header ?? null; } catch { return null; } },
  });

  const assertActive = () => { if (disposed || deps.signal.aborted) throw new Error('Estudio está desactivado.'); };
  const write = <T>(fn: (input: unknown) => T) => (input: unknown) => { assertActive(); const result = fn(input); changed(); return result; };
  const writeAsync = <T>(fn: (input: unknown) => Promise<T>) => async (input: unknown) => { assertActive(); const result = await fn(input); changed(); return result; };

  const searchInput = (input: unknown) => {
    const r = fields(input, ['consulta', 'entidad', 'tipos', 'k'], 'input');
    const consulta = typeof r.consulta === 'string' ? r.consulta.slice(0, 1000) : '';
    if (consulta.trim() === '' && typeof r.entidad !== 'string') throw new StudyError('INVALID_INPUT', 'Escribe una consulta o elige una entidad');
    return kbSearch.search(consulta, {
      ...(typeof r.entidad === 'string' ? { entidad: r.entidad } : {}),
      ...(Array.isArray(r.tipos) ? { tipos: r.tipos.filter((x): x is string => typeof x === 'string') } : {}),
      ...(Number.isSafeInteger(r.k) ? { k: r.k as number } : {}),
    });
  };

  const herramientas = (context: ContextoHerramientas) => createStudyTools(ops, lecturas, context, assertActive, kb, searchInput, () => areas.forChat(context.chatId), {
    registrar: (unitId, chatId, linea) => ciclo.registrarCierreBloque({ unitId, ...linea }, chatId).hechos.length - 1,
    unidad: () => study.getConversation(context.chatId)?.unitId ?? null,
  });

  /** Acepta una unidad propuesta: la activa, la añade como tema al plan que eligió el tutor y, si nació en una conversación que sigue libre, la ata a ella. */
  const aceptarUnidad = (input: unknown) => {
    const unit = ops.acceptUnit(input);
    const chatId = unit.origin.chatId;
    const conversation = chatId ? study.getConversation(chatId) : null;
    if (chatId && conversation && !conversation.unitId) sessions.register(chatId, { areaId: conversation.areaId, unitId: unit.id, origen: 'unidad' });
    return unit;
  };

  const operaciones: Record<string, Operacion> = {
    'espacios': () => { assertActive(); return areas.view(); },
    'crear-espacio': write(areas.create),
    'editar-espacio': write(areas.edit),
    'activar-espacio': write(areas.activate),
    'mover-a-espacio': write(areas.move),
    'traer-sin-espacio': write(() => areas.adopt(deps.learning.listSessions().filter(s => s.messageCount > 0).map(s => s.id))),
    [OP_DOCLING_ESTADO]: () => { assertActive(); return docling.estado(); },
    [OP_DOCLING_PREPARAR]: () => { assertActive(); return docling.preparar(); },
    [OP_DOCLING_CANCELAR]: () => { assertActive(); return docling.cancelar(); },
    'estado': () => { assertActive(); return ops.state(filter()); },
    'planes': () => { assertActive(); return lecturas.planes(filter()); },
    // La superficie A2UI de un registro de propuestas del plan (ticket 22): el chat y la página la leen igual.
    'superficie': input => { assertActive(); return superficies.leer(input); },
    'inicio': () => {
      assertActive();
      return leerInicio({
        lecturas, estado: f => ops.state(f), hoy: f => practice.today(f), ruta: f => practice.overview(f),
        conversaciones: f => sessions.list(f), now, timeZone: TIME_ZONE,
      }, filter());
    },
    'por-decidir': () => {
      assertActive();
      return leerPorDecidir({ estado: f => ops.state(f), borradores: () => kb.drafts(), caducidad: ops.staleReason, recomendaciones: () => study.listRecomendaciones() }, filter());
    },
    'agenda': input => { assertActive(); return agenda(input, filter()); },
    'ritmo': () => { assertActive(); return ritmo(filter()); },
    'unidad': input => { assertActive(); return lecturas.unidad(id(fields(input, ['id'], 'input').id, 'input.id'), filter()); },
    // Hechos del ciclo (ADR 0004): el volcado desde la página de unidad; la fuente trabajada, al cerrar el lector.
    'guardar-volcado': write(ciclo.guardarVolcado),
    'registrar-fuente-trabajada': write(ciclo.registrarFuenteTrabajada),
    'registrar-cierre-bloque': write(input => ciclo.registrarCierreBloque(input)),
    'crear-plan': write(input => ops.createPlan(input, filter())),
    'editar-plan': write(ops.editPlan),
    'aceptar-plan': write(ops.acceptPlan),
    'descartar-plan': write(input => { ops.discardPlan(input); return null; }),
    'cambiar-plan': write(ops.changePlan),
    'trabajar-tema': write(ops.workOnTema),
    // Las recomendaciones del tutor: las vigentes del espacio activo y lo que quien estudia hace con ellas. «Hablarlo» es `contexto-conversacion` con tipo «recomendacion».
    // Con el título de lo que habla y el objeto al que se ancla: la línea de la barra lateral los muestra.
    'recomendaciones': () => { assertActive(); return recomendaciones.vigentes().map(r => ({ ...r, ...describirRecomendacion(study, r) })); },
    'descartar-recomendacion': write(recomendaciones.descartar),
    'mostrada-recomendacion': write(recomendaciones.mostrada),
    'aceptar-sugerencia': write(ops.acceptSuggestion),
    'descartar-sugerencia': write(ops.discardSuggestion),
    // El Requisito que propone el tutor (ticket 27): sumarlo al de la unidad o descartarlo. Declararlo o quitarlo es `editar-unidad`.
    'aceptar-requisito': write(ops.acceptRequisito),
    'descartar-requisito': write(ops.discardRequisito),
    'crear-unidad': write(input => ops.createUnit(input, undefined, undefined, filter())),
    'editar-unidad': write(ops.editUnit),
    // Aceptar una unidad propuesta: la misma operación desde la tarjeta del chat y desde «Revisar propuesta» en la página de la unidad.
    'confirmar-unidad': write(aceptarUnidad),
    'archivar-unidad': write(ops.archiveUnit),
    'aplicar-propuesta': input => {
      assertActive();
      // Una Propuesta de recomendación cuyo plan cambió pasa a obsoleta en lugar de aplicarse.
      recomendaciones.sincronizar();
      try { return ops.applyProposal(input); } finally { changed(); }
    },
    'rechazar-propuesta': write(ops.rejectProposal),
    'hoy': () => { assertActive(); return practice.today(filter()); },
    'ruta': () => { assertActive(); return practice.overview(filter()); },
    'progreso': () => { assertActive(); return practice.progress(filter()); },
    'pagina': input => { assertActive(); return documents.page(input); },
    // A text, Markdown or code file has no pages: the reader gets all its lines, numbered by position.
    'lineas': input => { assertActive(); return documents.lines(input); },
    'documento-vinculos': input => { assertActive(); return documentLinks(study, id(fields(input, ['id'], 'input').id, 'input.id')); },
    'borrar-documento': write(input => removeDocument(study, input, { libraryDir, now })),
    'cuadernos': () => { assertActive(); const f = filter(); return notebooks.list().filter(n => inArea(n, f)); },
    'crear-cuaderno': write(notebooks.create),
    // Saving is frequent while the learner writes: it refreshes search, but does not make every open view re-read the state.
    'guardar-cuaderno': input => { assertActive(); const nb = notebooks.save(input); invalidateSearch(); recomendaciones.pedir(); return nb; },
    // Margin (ticket 12b): the tutor comments on a fragment on request; the comment lives in the notebook, never in the page.
    'comentar-cuaderno': writeAsync(margen.comentar),
    'descartar-comentario': write(margen.descartar),
    // Threads (ticket 12c): The learner writes, the tutor answers in a second call so a failed answer can be asked again.
    'responder-comentario': write(margen.responder),
    'contestar-comentario': writeAsync(margen.contestar),
    'atender-comentario': write(margen.atender),
    // Dibujos (ticket 12h): «Dibújalo» es `comentar-cuaderno` con kind «dibujo»; pedirlo en un hilo es `contestar-comentario`. Esto solo quita uno.
    'quitar-dibujo': write(margen.quitarDibujo),
    'aceptar-propuesta': writeAsync(aceptacion.aceptar),
    'descartar-propuesta': writeAsync(aceptacion.descartar),
    // El modo proactivo (ticket 12e): el tutor lee y comenta solo. El interruptor, la lectura de un párrafo y el tope diario.
    'modo-cuaderno': writeAsync(margen.modo),
    // El propósito y la tinta del cuaderno (ticket 12f); «Solo escucha» toca el modo.
    'proposito-cuaderno': writeAsync(margen.fijarProposito),
    // Los personajes (ticket 12g): la lista, crear o editar uno propio, borrarlo, y el que comenta solo en un cuaderno.
    'personajes': async () => { assertActive(); return personajes.lista(); },
    'guardar-personaje': async input => { assertActive(); const p = personajes.guardar(input); changed(); return p; },
    'borrar-personaje': async input => { assertActive(); personajes.borrar(input); changed(); return null; },
    'persona-cuaderno': write(margen.fijarPersona),
    'lectura-proactiva': writeAsync(margen.leer),
    'estado-proactivo': async () => { assertActive(); return margen.estado(); },
    'tope-proactivo': async input => { assertActive(); return margen.fijarTope(input); },
    'borrar-cuaderno': write(input => { notebooks.trash(input); return null; }),
    'anotar-pasaje': write(notebooks.notePassage),
    'resolver-nota': write(notebooks.resolveNote),
    'reabrir-nota': write(notebooks.reopenNote),
    'enlazar-nota': write(notebooks.linkNote),
    'exportar-markdown': input => { assertActive(); return notebooks.markdown(input); },
    'exportar-anki': input => { assertActive(); const f = filter(); return notebooks.anki(input, n => inArea(n, f)); },
    'practicar-pregunta': writeAsync(async input => {
      const r = fields(input, ['notebookId', 'blockId', 'confidence'], 'input');
      const q = notebooks.question({ notebookId: r.notebookId, blockId: r.blockId });
      return practice.startOwn({ unitId: q.unitId, confidence: r.confidence, question: q.question, answer: q.answer, registros: q.registros });
    }),
    // Preguntas de recuperación de un documento de la unidad: quedan como bloques de un cuaderno nuevo, y se practican con `practicar-pregunta`.
    'generar-preguntas': writeAsync(preguntas.generar),
    'subir-inicio': input => { assertActive(); return uploads.start(input); },
    'subir-trozo': input => { assertActive(); return uploads.chunk(input); },
    'subir-fin': write(uploads.finish),
    'subir-cancelar': input => { assertActive(); uploads.cancel(input); return null; },
    'intento': input => {
      assertActive();
      const shown = practice.attempt(input);
      const unit = study.getUnit(shown.attempt.unitId);
      // Del estado actual de la unidad, no de cuando se generó la tarea: la pantalla avisa mientras la Rúbrica no salga de un Criterio declarado.
      return {
        ...shown, titulo: unit?.title ?? shown.attempt.unitId, sinDefinir: unit ? faltaDefinir(unit.capability, unit.criterion) : false,
        registrosSinVigencia: registrosSinVigenciaDe(study.getTask(shown.attempt.taskId)?.registros ?? []),
      };
    },
    'empezar': writeAsync(practice.start),
    'pista': write(practice.cue),
    'abrir-fuente': writeAsync(practice.openSource),
    'guardar-respuesta': input => { assertActive(); return practice.saveAnswer(input); },
    'congelar': writeAsync(practice.freeze),
    'pedir-contraste': writeAsync(practice.askContrast),
    'autoevaluar': write(practice.grade),
    'abandonar': write(practice.abandon),
    'documentos': () => { assertActive(); const f = filter(); return documents.list().filter(d => inArea(d, f)); },
    'documento': input => { assertActive(); return documents.detail(input); },
    'incorporar-documento': write(documents.incorporate),
    'verificar-cita': input => { assertActive(); return documents.verify(input); },
    'vincular-documento': write(input => {
      const r = fields(input, ['unitId', 'expectedRevision', 'documentId', 'locator'], 'input');
      const documentId = id(r.documentId, 'input.documentId');
      if (study.getDocument(documentId)?.status !== 'listo') throw new StudyError('INVALID_TRANSITION', 'Solo se vinculan documentos ya incorporados');
      if (typeof r.locator === 'string' && r.locator.trim() !== '') documents.checkLocator(documentId, r.locator);
      const source = r.locator === undefined || r.locator === '' ? { path: DOCUMENT_PREFIX + documentId } : { path: DOCUMENT_PREFIX + documentId, locator: r.locator };
      return ops.addSource(r.unitId as string, r.expectedRevision, source);
    }),
    'kb-registrar-documento': writeAsync(kb.registerDocument),
    // Optional `contexto`: where the record is born (a unit, a notebook...), kept apart from the record's own fields.
    'kb-capturar-hecho': writeAsync(input => { const { entrada, contexto } = separarContexto(input); return kb.captureFact(entrada, 'estudiante', contexto); }),
    'kb-pregunta': writeAsync(input => { const { entrada, contexto } = separarContexto(input); return kb.addQuestion(entrada, 'estudiante', contexto); }),
    'kb-sintesis': writeAsync(input => { const { entrada, contexto } = separarContexto(input); return kb.addSynthesis(entrada, 'estudiante', contexto); }),
    'kb-entidades': () => { assertActive(); return kb.entities(); },
    'kb-grafo': () => { assertActive(); return grafo.lectura(); },
    'kb-nodo': input => { assertActive(); return grafo.nodo(id(fields(input, ['id'], 'input').id, 'input.id')); },
    // ⌘K (ticket 08): la misma búsqueda, agrupada por tipo, con su destino y filtrada por el espacio activo.
    'paleta': input => { assertActive(); return paleta(input, filter()); },
    'kb-confirmar': writeAsync(kb.confirm),
    'kb-descartar': writeAsync(kb.discard),
    // La Retirada (ticket 24) es solo de quien estudia: ninguna herramienta del tutor la llama.
    'kb-dependientes': input => { assertActive(); return kb.dependents(input); },
    'kb-retirar': writeAsync(kb.retire),
    // Editar entidades, preguntas y síntesis (ticket 26) es también solo de quien estudia: ninguna herramienta del tutor lo llama.
    'kb-editable': input => { assertActive(); return kb.editable(input); },
    'kb-editar': writeAsync(kb.edit),
    // La creación de conversaciones del núcleo la llama con el id de la conversación nueva (ADR 0003).
    'contexto-conversacion': write(contexto),
    // Harness conversacional: la ruta de bifurcar del núcleo la llama para que la rama herede el espacio y la unidad del original.
    'rama-conversacion': write(input => {
      const r = fields(input, ['chatId', 'origenId'], 'input');
      const original = study.getConversation(id(r.origenId, 'input.origenId'));
      sessions.register(id(r.chatId, 'input.chatId'), { areaId: original?.areaId ?? null, unitId: original?.unitId ?? null, origen: original?.origen ?? (original?.unitId ? 'unidad' : 'libre') });
      return { ok: true };
    }),
    'conversaciones': () => { assertActive(); return filasConversaciones(sessions.list(filter()), study, () => ops.plans(null)); },
    'resumir-conversacion': writeAsync(input => sessions.summarizeNow(id(fields(input, ['chatId'], 'input').chatId, 'input.chatId'))),
    // Ajustes › Estudio: lo que Estudio aporta al tutor, en español (aporta.ts).
    'aporta': () => aportacion(herramientas({ chatId: '', agent: 'teacher' })),
  };

  // La precedencia va la primera (la ficha `precedencia` de aporta.ts, también): el orden de esta lista es el del prompt.
  const instrucciones: Instrucciones[] = [
    { agents: ['chat', 'prober', 'teacher'], text: PRECEDENCE },
    { agents: ['chat', 'prober', 'teacher'], text: STUDY_INSTRUCTIONS },
    { agents: ['chat'], text: CHAT_INSTRUCTIONS },
    { agents: ['prober'], text: PROBE_INSTRUCTIONS },
    { agents: ['teacher'], text: TEACH_INSTRUCTIONS },
    { agents: ['chat', 'prober', 'teacher'], text: LENSES },
    { agents: ['chat', 'prober', 'teacher'], text: context => sessions.briefingFor(context) },
  ];

  // Lo borrado mientras Estudio no estaba activo.
  sessions.forgetDeleted();
  sessions.catchUp();

  return {
    operaciones,
    instruccionesPara(context) {
      return instrucciones.filter(i => i.agents.includes(context.agent)).flatMap(i => {
        if (typeof i.text === 'string') return [i.text];
        // Un texto que falla o sale vacío solo se pierde a sí mismo, no el resto de las instrucciones.
        try { const text = i.text(context); return text.trim() ? [text] : []; } catch { return []; }
      });
    },
    practicaDeLaUnidad: (chatId, mensajes) => notaDePractica(study.getConversation(chatId)?.unitId, lecturas, mensajes),
    decisionesDeLasPropuestas: (chatId, mensajes) => notaDeDecisiones(chatId, study, mensajes),
    herramientas: context => context.agent === 'practice' ? [] : herramientas(context).map(tool => {
      const execute = tool.execute;
      return { ...tool, execute: async (...args: Parameters<typeof execute>) => { const result = await execute(...args); changed(); return result; } };
    }),
    // Borrar una conversación en el núcleo solo avisa de que la lista cambió: su registro, con el vínculo a la
    // unidad (ticket 03), va a la papelera de Estudio para que nada apunte a ella (ticket 12).
    alCambiarChats() {
      if (disposed) return;
      invalidateSearch();
      recomendaciones.pedir();
      if (sessions.forgetDeleted()) changed();
    },
    alTerminarTurno(chatId) {
      if (disposed) return;
      sessions.onTurnSettled(chatId);
      invalidateSearch();
      recomendaciones.pedir();
      const record = deps.learning.getSession(chatId);
      if (!record) return;
      const dump = extractProbeDump(record);
      const dumped = dump !== null && ciclo.volcadoDelSondeo(dump.unitId, dump.texto, chatId);
      const exposed = practice.recordSessionExposure(chatId);
      if (dumped || exposed > 0) changed();
    },
    alCambiarAjustes() {
      if (!disposed) recomendaciones.pedir();
    },
    detener() {
      disposed = true;
      recomendaciones.detener();
      sessions.dispose();
    },
  };
}
