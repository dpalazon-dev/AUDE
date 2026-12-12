import { randomUUID } from 'node:crypto';
import { formatPdfAnchor, parsePdfAnchor } from '../documents/citas.ts';
import type { DocumentService } from '../documents/incorporar.ts';
import { formatLinesAnchor, parseLinesAnchor, placeOf } from '../documents/lineas.ts';
import { isConverted, type StudyDocument } from '../documents/types.ts';
import { fields, id, text } from '../study/schema.ts';
import type { StudyStore } from '../study/store.ts';
import { StudyError } from '../study/types.ts';
import { entidad, entidadEditada, fuenteDerivada, fuenteOriginal, hechoFromQuote, pregunta, sintesis, textoDe, textoEditado, type Built } from './builder.ts';
import type { KbDraft } from './drafts.ts';
import { recordPath, renderRecord } from './records.ts';
import type { KbRepo, StoredRecord } from './repo.ts';
import { tipoApp, type KbEntity, type KbFact, type KbQuestion, type KbRecord, type KbSynthesis } from './types.ts';
import { cierraCiclo, sucesoresPorAnterior, sustituyeA } from './vigencia.ts';
import { nombreEstudiante } from '../identidad.ts';
import { parseNacimiento, type ContextoNacimiento } from '../grafo/nacimiento.ts';

/** An entity class is a short label, not a description: the cap is deliberate. */
const MAX_CLASE = 100;

/** `derivada` is the representation citations resolve against; a text cited by lines against itself has none. */
export interface RegisteredSources { original: string; derivada: string | null }

/** A record as the learner sees it in a list of dependents. `tipo` is the app's own name for the type. */
export interface RegistroListado { id: string; tipo: string; titulo: string }
export interface Dependientes {
  registro: RegistroListado;
  /** Committed records that cite it. */
  registros: RegistroListado[];
  /** Pending drafts that cite it, by their summary. */
  borradores: { id: string; resumen: string }[];
  /** Tasks that declare it in `registros`: they never block a Retirada and are not touched. */
  tareas: { id: string; unidadId: string }[];
  /** No records and no pending drafts cite it. */
  retirable: boolean;
}
export interface Retirada { commit: string; tareas: Dependientes['tareas'] }

/** What the learner can edit of a record, as it stands: an entity's name, aliases and class, or the title and text of a question or synthesis. */
export type Editable =
  | { id: string; tipo: 'entidad'; nombre: string; alias: string[]; clase: string }
  | { id: string; tipo: 'pregunta' | 'sintesis'; titulo: string; texto: string };

export interface KbService {
  registerDocument(input: unknown): Promise<RegisteredSources>;
  /** `contexto` es dónde nace el registro (ver `Nacimiento`); sin él, o vacío, no se guarda ningún nacimiento. */
  captureFact(input: unknown, origin: 'estudiante' | 'tutor', contexto?: ContextoNacimiento): Promise<KbDraft>;
  addQuestion(input: unknown, origin: 'estudiante' | 'tutor', contexto?: ContextoNacimiento): Promise<KbDraft>;
  addSynthesis(input: unknown, origin: 'estudiante' | 'tutor', contexto?: ContextoNacimiento): Promise<KbDraft>;
  drafts(): KbDraft[];
  confirm(input: unknown): Promise<string>;
  discard(input: unknown): Promise<KbDraft>;
  /** What cites a committed record, before retiring it. */
  dependents(input: unknown): Dependientes;
  /** The Retirada: refused while records or pending drafts cite the record; tasks that declared it are not touched and come back flagged. */
  retire(input: unknown): Promise<Retirada>;
  /** What can be edited of a committed entity, question or synthesis, to fill the form. */
  editable(input: unknown): Editable;
  /** An edit (ticket 26): the learner's own action, never the tutor's. A commit of its own; the id stays, so references keep resolving. */
  edit(input: unknown): Promise<{ commit: string }>;
  entities(): { id: string; nombre: string; alias: string[]; clase: string }[];
  /**
   * The existing entities a pending draft reuses that were born in another Space than the draft, with that Space's name: two concepts that
   * share a name would otherwise be one node. A suggestion for the card, never a gate. Nothing when either Space cannot be read from the
   * Nacimientos (records that have none, or whose context belongs to no Space).
   */
  homonimos(draftId: string): { entidad: string; espacio: string }[];
}

const DATE = /^\d{4}(-\d{2}(-\d{2})?)?$/;
const fold = (s: string) => s.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim();
/** KBOL's `based_on` only points at sources and facts. */
const EVIDENCE_TYPES = ['source', 'fact'];

/** Every record ID a record points at, without clause anchors. */
function referencesOf(record: Record<string, unknown>): string[] {
  const out: string[] = [];
  for (const field of ['affects', 'based_on', 'dependencies', 'derived_from', 'supersedes']) {
    const v = record[field];
    if (Array.isArray(v)) out.push(...v.filter((x): x is string => typeof x === 'string'));
  }
  for (const s of (record.sources as { resource?: string; representation_id?: string }[] | undefined) ?? []) {
    if (s.resource) out.push(s.resource);
    if (s.representation_id) out.push(s.representation_id);
  }
  if (typeof record.owner === 'string') out.push(record.owner);
  return [...new Set(out.map(r => r.split('#')[0]!))];
}

export function createKbService(store: StudyStore, repo: KbRepo, documents: DocumentService, now: () => string): KbService {
  let lock: Promise<unknown> = Promise.resolve();
  /** Repository writes and draft creation run one at a time: git and KBOL validation are not concurrent-safe, and two
   * captures in parallel would each miss the entities and sources the other is creating. */
  const serial = <T>(fn: () => T | Promise<T>): Promise<T> => { const next = lock.then(fn, fn); lock = next.catch(() => {}); return next; };

  const pendingDrafts = () => store.listDrafts().filter(d => d.status === 'pendiente');

  /** Records as plain headers: the committed ones and those still waiting in a draft. */
  function allHeaders(): { header: Record<string, unknown>; pending: KbDraft | null }[] {
    return [
      ...repo.list().map(r => ({ header: r.header, pending: null })),
      ...pendingDrafts().flatMap(d => d.records.map(x => ({ header: x.record as unknown as Record<string, unknown>, pending: d }))),
    ];
  }

  /** The two source records of a document, reused when they exist (committed or pending) and built otherwise. */
  function sourcesFor(doc: StudyDocument, extra: { origen: string; acceso: string }): RegisteredSources & { created: Built<KbRecord>[] } {
    const fuentes = allHeaders().map(x => x.header).filter(h => h.type === 'source');
    const created: Built<KbRecord>[] = [];
    let original = fuentes.find(h => h.subtype === 'original' && h.sha256 === doc.original!.sha256)?.id as string | undefined;
    if (!original) {
      const built = fuenteOriginal(doc, extra);
      created.push(built);
      original = built.record.id;
    }
    // A text that is its own representation (not a conversion) is cited by lines against the original: no derived source.
    if (doc.texto && !isConverted(doc)) return { original, derivada: null, created };
    // A document incorporated again with a different structure or Markdown gets a new derived source: citations resolve against what was verified.
    let derivada = fuentes.find(h => h.subtype === 'derived' && h.sha256 === (doc.texto?.sha256 ?? doc.estructuraSha256) && Array.isArray(h.derived_from) && (h.derived_from as string[]).includes(original!))?.id as string | undefined;
    if (!derivada) {
      const built = fuenteDerivada(doc, original, extra.acceso);
      created.push(built);
      derivada = built.record.id;
    }
    return { original, derivada, created };
  }

  const defaults = (doc: StudyDocument) => ({ origen: `Incorporado por ${nombreEstudiante()} el ${now().slice(0, 10)} desde ${doc.path}`, acceso: 'Copia personal para estudio' });

  function knownEntities(): { id: string; nombre: string; alias: string[]; clase: string }[] {
    return allHeaders().map(x => x.header).filter(h => h.type === 'entity').map(h => ({
      id: h.id as string, nombre: h.name as string, alias: (h.aliases as string[]) ?? [], clase: h.entity_class as string,
    }));
  }

  /** Existing entities are reused by id, name or alias (accents and case ignored); only genuinely new ones are created.
   * A name that exists with another class is refused rather than silently merged. */
  function resolveEntities(value: unknown): { ids: string[]; created: Built<KbRecord>[] } {
    if (value === undefined) return { ids: [], created: [] };
    if (!Array.isArray(value) || value.length > 20) throw new StudyError('INVALID_INPUT', 'entidades must be a list of at most 20 items');
    const known = knownEntities();
    const ids: string[] = [], created: Built<KbRecord>[] = [];
    for (const [i, item] of value.entries()) {
      const r = typeof item === 'string' ? { id: item } : fields(item, ['id', 'nombre', 'clase_entidad', 'alias'], `entidades[${i}]`);
      if (r.id !== undefined) {
        const existing = text(r.id, 200, `entidades[${i}].id`, { required: true });
        if (!known.some(e => e.id === existing)) throw new StudyError('NOT_FOUND', `La entidad ${existing} no existe`);
        ids.push(existing);
        continue;
      }
      const nombre = text(r.nombre, 300, `entidades[${i}].nombre`, { required: true });
      const alias = r.alias === undefined ? [] : (Array.isArray(r.alias) ? r.alias : [r.alias]).map((a, j) => text(a, 300, `entidades[${i}].alias[${j}]`));
      // The class is an open label: lower case, no accents; none (or blank) means `concepto`.
      const clase = r.clase_entidad === undefined ? '' : fold(text(r.clase_entidad, MAX_CLASE, `entidades[${i}].clase_entidad`));
      const names = [nombre, ...alias].map(fold);
      const candidates = [...known, ...created.map(c => ({ id: c.record.id, nombre: (c.record as { name: string }).name, alias: (c.record as { aliases: string[] }).aliases, clase: (c.record as { entity_class: string }).entity_class }))];
      const match = candidates.find(e => [e.nombre, ...e.alias].map(fold).some(n => names.includes(n)));
      if (match) {
        if (clase && fold(match.clase) !== clase) throw new StudyError('INVALID_INPUT', `«${nombre}» ya existe como ${match.clase} (${match.id}): usa ese ID o un nombre distinto`);
        ids.push(match.id);
        continue;
      }
      const built = entidad({ nombre, clase_entidad: clase || 'concepto', alias });
      created.push(built);
      ids.push(built.record.id);
    }
    return { ids: [...new Set(ids)], created };
  }

  function knownIds(list: unknown, path: string, types?: string[]): string[] {
    if (list === undefined) return [];
    if (!Array.isArray(list)) throw new StudyError('INVALID_INPUT', `${path} must be a list`);
    const typeOf = new Map(allHeaders().map(x => [x.header.id as string, x.header.type as string]));
    return list.map((x, i) => {
      const v = text(x, 200, `${path}[${i}]`, { required: true });
      const type = typeOf.get(v);
      if (!type) throw new StudyError('NOT_FOUND', `${v} no existe en la base`);
      if (types && !types.includes(type)) throw new StudyError('INVALID_INPUT', `${path} solo admite ${types.map(tipoApp).join(' o ')}; ${v} es ${tipoApp(type)}`);
      return v;
    });
  }

  const NODOS = ['fact', 'synthesis', 'question', 'entity'];

  /** Saves the draft and, once per knowledge record it creates (not sources), where it was born. Nacimientos are checked
   * before anything is written, so an invalid context leaves no draft behind. */
  function saveDraft(kind: KbDraft['kind'], summary: string, origin: KbDraft['origin'], records: Built<KbRecord>[], contexto?: ContextoNacimiento): KbDraft {
    const nacimientos = contexto && Object.keys(contexto).length > 0
      ? records.filter(x => NODOS.includes(x.record.type)).map(x => parseNacimiento({ id: x.record.id, revision: 1, creadoEn: now(), contexto }))
      : [];
    const draft = writeDraft(kind, summary, origin, records);
    for (const n of nacimientos) store.saveNacimiento(n, null);
    return draft;
  }

  function writeDraft(kind: KbDraft['kind'], summary: string, origin: KbDraft['origin'], records: Built<KbRecord>[]): KbDraft {
    return store.saveDraft({ id: randomUUID(), revision: 1, kind, summary: summary.slice(0, 1000), origin, records, status: 'pendiente', createdAt: now(), commit: null }, null);
  }

  /** Every reference resolves in the repository or in this same batch; one into another pending draft says which. */
  function checkReferences(records: Built<KbRecord>[], batch: Set<string>): void {
    const committed = new Set(repo.list().map(r => r.header.id as string));
    const elsewhere = new Map(pendingDrafts().filter(d => !batch.has(d.id)).flatMap(d => d.records.map(x => [x.record.id, d] as const)));
    const inBatch = new Set(records.map(x => x.record.id));
    for (const { record } of records) {
      for (const ref of referencesOf(record as unknown as Record<string, unknown>)) {
        if (committed.has(ref) || inBatch.has(ref)) continue;
        const other = elsewhere.get(ref);
        throw new StudyError('INVALID_TRANSITION', other
          ? `${record.id} usa ${ref}, que está en el borrador pendiente «${other.summary.slice(0, 80)}»: confírmalos juntos`
          : `${record.id} usa ${ref}, que ya no existe en la base`);
      }
    }
  }

  /** What a Sustitución needs (ticket 22): only a fact replaces, and only a confirmed fact that has no successor yet; no cycle. Run at capture, so a
   * refused one leaves no draft, and again at confirmation, because what is committed may have changed since. `batch` are the drafts being confirmed
   * (none at capture); the successors and the pending facts that count are those anywhere else. */
  function checkSupersession(records: Built<KbRecord>[], batch: Set<string>): void {
    const committed = new Map(repo.list().map(r => [r.header.id as string, r.header]));
    const elsewhere = pendingDrafts().filter(d => !batch.has(d.id)).flatMap(d => d.records.map(x => x.record as unknown as Record<string, unknown>));
    const inBatch = records.map(x => x.record as unknown as Record<string, unknown>);
    const all = [...committed.values(), ...inBatch, ...elsewhere];
    const successors = sucesoresPorAnterior(all);
    const replaces = new Map(all.map(h => [h.id as string, sustituyeA(h)]));
    const pending = new Map([...inBatch, ...elsewhere].map(h => [h.id as string, h]));
    for (const header of inBatch) {
      const olds = sustituyeA(header);
      if (olds.length === 0) continue;
      const id = header.id as string;
      if (header.type !== 'fact') throw new StudyError('INVALID_INPUT', `${id} es ${tipoApp(header.type)}: solo un hecho puede sustituir a otro registro`);
      if (cierraCiclo(id, olds, replaces)) throw new StudyError('INVALID_TRANSITION', `${id} cerraría un ciclo de sustituciones`);
      for (const old of olds) {
        const target = committed.get(old);
        if (!target) throw pending.has(old)
          ? new StudyError('INVALID_TRANSITION', `${old} no está confirmado: solo se sustituye un hecho ya confirmado`)
          : new StudyError('NOT_FOUND', `${old} no existe en la base`);
        if (target.type !== 'fact') throw new StudyError('INVALID_INPUT', `${old} es ${tipoApp(target.type)}: solo se sustituye un hecho`);
        const other = successors.get(old)?.find(s => s !== id);
        if (other) throw new StudyError('INVALID_TRANSITION', `${old} ya tiene sucesor (${other}): se corrige la última versión`);
      }
    }
  }

  /** A fact's quote is checked again at confirmation: the paper may have been incorporated again since the capture. */
  function reverifyQuotes(records: Built<KbRecord>[]): void {
    const local = new Map(records.map(x => [x.record.id, x.record as unknown as Record<string, unknown>]));
    for (const { record } of records) {
      if (record.type !== 'fact') continue;
      const source = (record as KbFact).sources[0];
      if (!source?.anchor || !source.context) continue;
      const lines = parseLinesAnchor(source.anchor);
      // By lines the representation is the original itself unless the source names one (a conversion): the document has the text it was cited against.
      if (!lines && !source.representation_id) continue;
      const derivada = source.representation_id ? local.get(source.representation_id) ?? repo.get(source.representation_id)?.header : undefined;
      const page = parsePdfAnchor(source.anchor)?.p;
      const doc = store.listDocuments().find(d => d.status === 'listo' && d.original?.sha256 === source.hash
        && (lines ? d.texto?.sha256 === (derivada ? derivada.sha256 : source.hash) : d.estructuraSha256 === derivada?.sha256));
      if (!doc || (!lines && page === undefined)) throw new StudyError('INVALID_TRANSITION', `La cita de «${record.title}» ya no se puede comprobar: el documento no está incorporado con la representación citada. Vuelve a capturarla.`);
      const check = documents.verify({ documentId: doc.id, ...(lines ? { lines } : { page }), quote: source.context });
      if (check.estado !== 'resuelta') throw new StudyError('INVALID_TRANSITION', `La cita de «${record.title}» ya no se verifica: ${check.motivo}`);
    }
  }

  /** What cites a committed record, for its Retirada: records and pending drafts block it; the tasks that declare it do not (they are not touched). */
  function dependentsOf(recordId: string): { stored: StoredRecord; dependents: Dependientes } {
    const stored = repo.get(recordId);
    if (!stored) throw new StudyError('NOT_FOUND', `${recordId} no existe en la base`);
    if (!NODOS.includes(String(stored.header.type))) throw new StudyError('INVALID_INPUT', `${recordId} es ${tipoApp(stored.header.type)}: solo se retira un hecho, una entidad, una pregunta o una síntesis`);
    const row = (h: Record<string, unknown>) => ({ id: h.id as string, tipo: tipoApp(h.type), titulo: typeof h.title === 'string' && h.title ? h.title : (h.id as string) });
    const registros = repo.list().filter(r => r.header.id !== recordId && referencesOf(r.header).includes(recordId)).map(r => row(r.header)).sort((a, b) => (a.id < b.id ? -1 : 1));
    const borradores = pendingDrafts().filter(d => d.records.some(x => referencesOf(x.record as unknown as Record<string, unknown>).includes(recordId))).map(d => ({ id: d.id, resumen: d.summary }));
    const tareas = store.listTasks().filter(t => t.registros?.includes(recordId)).map(t => ({ id: t.id, unidadId: t.unitId }));
    return { stored, dependents: { registro: row(stored.header), registros, borradores, tareas, retirable: registros.length === 0 && borradores.length === 0 } };
  }

  /** A committed entity, question or synthesis as the learner can edit it. A fact never is: it is replaced with another that cites its own quote. */
  function editableOf(recordId: string): { stored: StoredRecord; view: Editable } {
    const stored = repo.get(recordId);
    if (!stored) throw new StudyError('NOT_FOUND', `${recordId} no existe en la base`);
    const h = stored.header, type = String(h.type);
    if (type === 'entity') return { stored, view: { id: recordId, tipo: 'entidad', nombre: String(h.name), alias: (h.aliases as string[] | undefined) ?? [], clase: String(h.entity_class) } };
    if (type === 'question' || type === 'synthesis') return { stored, view: { id: recordId, tipo: tipoApp(type) as 'pregunta' | 'sintesis', titulo: String(h.title), texto: textoDe(stored.body) } };
    throw new StudyError('INVALID_INPUT', type === 'fact'
      ? `${recordId} es un hecho: un hecho confirmado no se edita, se sustituye con otro`
      : `${recordId} es ${tipoApp(type)}: solo se edita una entidad, una pregunta o una síntesis`);
  }

  /** The Space a record was born in: that of the first thing its Nacimiento names that belongs to one (the unit, then the notebook, the document, the conversation). */
  function birthSpace(recordId: string): { id: string; nombre: string } | null {
    const c = store.getNacimiento(recordId)?.contexto;
    if (!c) return null;
    const candidates = [
      c.unidadId && store.getUnit(c.unidadId)?.areaId,
      c.cuadernoId && store.getNotebook(c.cuadernoId)?.areaId,
      c.documentoId && store.getDocument(c.documentoId)?.areaId,
      c.chatId && store.getConversation(c.chatId)?.areaId,
    ];
    const areaId = candidates.find((a): a is string => typeof a === 'string');
    const area = areaId ? store.getArea(areaId) : null;
    return area ? { id: area.id, nombre: area.name } : null;
  }

  function homonymsOf(draftId: string): { entidad: string; espacio: string }[] {
    const draft = store.getDraft(draftId);
    if (!draft || draft.status !== 'pendiente') return [];
    const own = draft.records.map(x => birthSpace(x.record.id)).find(s => s !== null);
    if (!own) return [];
    const inDraft = new Set(draft.records.map(x => x.record.id));
    const reused = new Set(draft.records.flatMap(x => referencesOf(x.record as unknown as Record<string, unknown>)).filter(ref => !inDraft.has(ref)));
    const out: { entidad: string; espacio: string }[] = [];
    for (const ref of reused) {
      const header = repo.get(ref)?.header;
      if (header?.type !== 'entity') continue;
      const born = birthSpace(ref);
      if (born && born.id !== own.id) out.push({ entidad: String(header.name), espacio: born.nombre });
    }
    return out;
  }

  return {
    entities: knownEntities,
    homonimos: homonymsOf,
    drafts: () => pendingDrafts().sort((a, b) => a.createdAt.localeCompare(b.createdAt)),

    /** The learner registering a paper explicitly writes its sources at once; the tutor's captures only draft them. */
    async registerDocument(input) {
      const r = fields(input, ['documentId', 'origen', 'acceso'], 'input');
      const doc = store.getDocument(id(r.documentId, 'input.documentId'));
      if (!doc || doc.status !== 'listo' || !doc.original) throw new StudyError('INVALID_TRANSITION', 'Solo se registran documentos ya incorporados');
      return serial(async () => {
        await repo.ensureInitialized();
        const d = defaults(doc);
        const sources = sourcesFor(doc, {
          origen: r.origen === undefined || r.origen === '' ? d.origen : text(r.origen, 1000, 'input.origen'),
          acceso: r.acceso === undefined || r.acceso === '' ? d.acceso : text(r.acceso, 500, 'input.acceso'),
        });
        if (sources.created.length > 0) {
          await repo.commit(sources.created.map(b => ({ path: recordPath(b.record), text: renderRecord(b.record, b.body) })), `Registra el documento «${doc.title}»`);
        }
        return { original: sources.original, derivada: sources.derivada };
      });
    },

    captureFact(input, origin, contexto) {
      const r = fields(input, ['documentId', 'page', 'lines', 'quote', 'afirmacion', 'titulo', 'fecha', 'entidades', 'sustituyeA'], 'input');
      const documentId = id(r.documentId, 'input.documentId');
      const place = placeOf(r);
      if (r.sustituyeA !== undefined && (!Array.isArray(r.sustituyeA) || r.sustituyeA.length > 20)) throw new StudyError('INVALID_INPUT', 'sustituyeA must be a list of at most 20 ids');
      const sustituye = [...new Set((r.sustituyeA as unknown[] | undefined ?? []).map((x, i) => text(x, 200, `input.sustituyeA[${i}]`, { required: true })))];
      const quote = text(r.quote, 2000, 'input.quote', { required: true });
      const afirmacion = text(r.afirmacion, 4000, 'input.afirmacion', { required: true });
      const fecha = r.fecha === undefined || r.fecha === '' ? now().slice(0, 10) : text(r.fecha, 10, 'input.fecha');
      if (!DATE.test(fecha)) throw new StudyError('INVALID_INPUT', 'fecha debe ser AAAA, AAAA-MM o AAAA-MM-DD');
      return serial(async () => {
        const check = documents.verify({ documentId, ...('lines' in place ? { lines: place.lines } : { page: place.page }), quote });
        if (check.estado !== 'resuelta') throw new StudyError('INVALID_INPUT', `La cita no se verifica: ${check.motivo}`);
        const doc = store.getDocument(documentId);
        if (!doc || doc.status !== 'listo' || !doc.original) throw new StudyError('INVALID_TRANSITION', 'Solo se capturan hechos de documentos ya incorporados');
        const { ids, created } = resolveEntities(r.entidades);
        const sources = sourcesFor(doc, defaults(doc));
        const hecho = hechoFromQuote({
          original: sources.original, derivada: sources.derivada, originalSha256: doc.original.sha256,
          anchor: 'lines' in place ? formatLinesAnchor(place.lines) : formatPdfAnchor(place.page), quote, afirmacion,
          titulo: r.titulo === undefined || r.titulo === '' ? afirmacion : text(r.titulo, 300, 'input.titulo'),
          // KBOL wants a full date; a year or month is that period's first day with the matching precision.
          fecha: fecha.length === 4 ? `${fecha}-01-01` : fecha.length === 7 ? `${fecha}-01` : fecha,
          precision: fecha.length === 4 ? 'anio' : fecha.length === 7 ? 'mes' : 'dia', entidades: ids, origen: origin, sustituye,
        });
        checkSupersession([hecho], new Set());
        return saveDraft('hecho', afirmacion, origin, [hecho, ...sources.created, ...created], contexto);
      });
    },

    async addQuestion(input, origin, contexto) {
      const r = fields(input, ['titulo', 'texto', 'subtipo', 'condicionCierre', 'afectaA', 'basadaEn'], 'input');
      if (r.subtipo !== 'incognita' && r.subtipo !== 'discrepancia') throw new StudyError('INVALID_INPUT', 'subtipo debe ser incognita o discrepancia');
      await serial(() => repo.ensureInitialized());
      const built = pregunta({
        titulo: text(r.titulo, 300, 'input.titulo', { required: true }), texto: text(r.texto, 8000, 'input.texto', { required: true }), subtipo: r.subtipo,
        condicionCierre: text(r.condicionCierre, 1000, 'input.condicionCierre', { required: true }), responsable: repo.owner().rol,
        afectaA: knownIds(r.afectaA, 'input.afectaA'), basadaEn: knownIds(r.basadaEn, 'input.basadaEn', EVIDENCE_TYPES),
      });
      return saveDraft('pregunta', built.record.title, origin, [built], contexto);
    },

    async addSynthesis(input, origin, contexto) {
      const r = fields(input, ['titulo', 'texto', 'dependencias'], 'input');
      const dependencias = knownIds(r.dependencias, 'input.dependencias');
      const built = sintesis({ titulo: text(r.titulo, 300, 'input.titulo', { required: true }), texto: text(r.texto, 20000, 'input.texto', { required: true }), dependencias });
      return saveDraft('sintesis', built.record.title, origin, [built], contexto);
    },

    async confirm(input) {
      const r = fields(input, ['draftIds'], 'input');
      if (!Array.isArray(r.draftIds) || r.draftIds.length === 0) throw new StudyError('INVALID_INPUT', 'draftIds must be a non-empty list');
      const ids = [...new Set(r.draftIds.map((x, i) => id(x, `input.draftIds[${i}]`)))];
      return serial(async () => {
        // Read inside the lock: a second click that queued behind the first finds the drafts already confirmed.
        const drafts = ids.map(x => {
          const draft = store.getDraft(x);
          if (!draft || draft.status !== 'pendiente') throw new StudyError('INVALID_TRANSITION', `El borrador ${x} no está pendiente`);
          return draft;
        });
        await repo.ensureInitialized();
        const records = drafts.flatMap(d => d.records);
        checkReferences(records, new Set(ids));
        checkSupersession(records, new Set(ids));
        reverifyQuotes(records);
        const files = records.map(x => ({ path: recordPath(x.record), text: renderRecord(x.record, x.body) }));
        const subject = drafts.length === 1 ? drafts[0]!.summary.slice(0, 72) : `Confirma ${drafts.length} registros de estudio`;
        // A Sustitución is a decision of the learner that no validation covers: the commit says which fact replaced which.
        const replaced = records.flatMap(x => sustituyeA(x.record as unknown as Record<string, unknown>).map(old => `Sustituye ${old} por ${x.record.id}`));
        const sha = await repo.commit(files, replaced.length ? [subject, '', ...replaced].join('\n') : subject);
        for (const d of drafts) { const current = store.getDraft(d.id)!; store.saveDraft({ ...current, revision: current.revision + 1, status: 'confirmado', commit: sha }, current.revision); }
        return sha;
      });
    },

    dependents: input => dependentsOf(id(fields(input, ['id'], 'input').id, 'input.id')).dependents,

    /** A Retirada is the learner's own action (never the tutor's): the record's file is deleted with a commit of its own and its Nacimiento goes with it. */
    retire(input) {
      const recordId = id(fields(input, ['id'], 'input').id, 'input.id');
      return serial(async () => {
        const { stored, dependents } = dependentsOf(recordId);
        if (!dependents.retirable) {
          const registros = dependents.registros.map(x => `${x.id} (${x.tipo} «${x.titulo}»)`);
          const borradores = dependents.borradores.map(x => `«${x.resumen.slice(0, 80)}»`);
          throw new StudyError('INVALID_TRANSITION', `No se puede retirar ${recordId} mientras lo cita otro registro o un borrador: ${[
            registros.length ? `registros: ${registros.join(', ')}` : '', borradores.length ? `borradores pendientes: ${borradores.join(', ')}` : ''].filter(Boolean).join('; ')}. Retira o cambia esos registros, o confirma o descarta esos borradores, y vuelve a intentarlo.`);
        }
        const { registro } = dependents;
        const commit = await repo.remove(stored.path, `Retira el ${registro.tipo} ${recordId}\n\n«${registro.titulo}»`);
        // Its Nacimiento is a datum of the record: it goes too (to the store's bin, like any removed record). The commit already happened and
        // cannot be undone, so a failure here must not turn the Retirada into an error: nothing reads a Nacimiento without its record, so an
        // orphan one is harmless.
        try {
          const nacimiento = store.getNacimiento(recordId);
          if (nacimiento) store.trashNacimiento(recordId, nacimiento.revision);
        } catch { /* the record is retired; see above */ }
        return { commit, tareas: dependents.tareas };
      });
    },

    editable: input => editableOf(id(fields(input, ['id'], 'input').id, 'input.id')).view,

    /** An edit is the learner's own action (never the tutor's). KBOL admits no `supersedes` on these records and they are not closed: the file is
     * rewritten in a commit of its own and git keeps the previous version. The id stays, so what points at the record keeps resolving. */
    edit(input) {
      const r = fields(input, ['id', 'nombre', 'alias', 'clase_entidad', 'titulo', 'texto'], 'input');
      const recordId = id(r.id, 'input.id');
      return serial(async () => {
        const { stored, view } = editableOf(recordId);
        const allowed = view.tipo === 'entidad' ? ['nombre', 'alias', 'clase_entidad'] : ['titulo', 'texto'];
        for (const key of Object.keys(r)) if (key !== 'id' && !allowed.includes(key)) throw new StudyError('INVALID_INPUT', `input.${key} is not allowed for ${view.tipo === 'entidad' ? 'una entidad' : view.tipo === 'pregunta' ? 'una pregunta' : 'una síntesis'}`);
        let built: Built<KbRecord>;
        if (view.tipo === 'entidad') {
          const nombre = r.nombre === undefined ? view.nombre : text(r.nombre, 300, 'input.nombre', { required: true });
          const alias = r.alias === undefined ? view.alias : (Array.isArray(r.alias) ? r.alias : [r.alias]).map((a, j) => text(a, 300, `input.alias[${j}]`));
          // The class is normalised as at capture: lower case, no accents; blank means `concepto`.
          const clase = r.clase_entidad === undefined ? view.clase : fold(text(r.clase_entidad, MAX_CLASE, 'input.clase_entidad')) || 'concepto';
          // A name or alias another entity already answers to is refused when that one has another class: the two would be merged without saying so.
          const names = [nombre, ...alias].map(fold);
          const other = knownEntities().find(e => e.id !== recordId && fold(e.clase) !== fold(clase) && [e.nombre, ...e.alias].map(fold).some(n => names.includes(n)));
          if (other) throw new StudyError('INVALID_INPUT', `«${nombre}» ya existe como ${other.clase} (${other.id}): usa un nombre distinto o la misma clase`);
          built = entidadEditada(stored.header as unknown as KbEntity, { nombre, clase_entidad: clase, alias });
        } else {
          const titulo = r.titulo === undefined ? view.titulo : text(r.titulo, 300, 'input.titulo', { required: true });
          const texto = r.texto === undefined ? view.texto : text(r.texto, view.tipo === 'pregunta' ? 8000 : 20000, 'input.texto', { required: true });
          built = textoEditado(stored.header as unknown as KbQuestion | KbSynthesis, { titulo, texto });
        }
        const rendered = renderRecord(built.record, built.body);
        if (rendered === renderRecord(stored.header as unknown as KbRecord, stored.body)) throw new StudyError('INVALID_INPUT', 'No hay nada que cambiar');
        const que = view.tipo === 'entidad' ? 'la entidad' : view.tipo === 'pregunta' ? 'la pregunta' : 'la síntesis';
        const commit = await repo.commit([{ path: stored.path, text: rendered }], `Edita ${que} ${recordId}\n\n«${built.record.title}»`);
        return { commit };
      });
    },

    discard(input) {
      const r = fields(input, ['draftId'], 'input');
      const draftId = id(r.draftId, 'input.draftId');
      return serial(() => {
        const draft = store.getDraft(draftId);
        if (draft?.status === 'confirmado') throw new StudyError('INVALID_TRANSITION', 'El borrador ya se confirmó');
        if (!draft || draft.status !== 'pendiente') throw new StudyError('INVALID_TRANSITION', 'El borrador no está pendiente');
        // A draft whose entities or sources another pending draft reuses cannot go alone: the other would point at nothing.
        const own = new Set(draft.records.map(x => x.record.id));
        const user = pendingDrafts().find(d => d.id !== draft.id && d.records.some(x => referencesOf(x.record as unknown as Record<string, unknown>).some(ref => own.has(ref))));
        if (user) throw new StudyError('INVALID_TRANSITION', `El borrador «${user.summary.slice(0, 80)}» usa registros de este: descártalo o confírmalo antes`);
        return store.saveDraft({ ...draft, revision: draft.revision + 1, status: 'descartado' }, draft.revision);
      });
    },
  };
}
