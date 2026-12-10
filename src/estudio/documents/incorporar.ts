import childProcess from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fields, id, text } from '../study/schema.ts';
import type { StudyStore } from '../study/store.ts';
import { StudyError } from '../study/types.ts';
import { readArtifact, readEstructura, writeArtifact } from './almacen.ts';
import { verifyQuote, type QuoteCheck } from './citas.ts';
import { sectionLabel, unitKind, type EstructuraUnit, type EstructuraV1, type PartType } from './estructura.ts';
import { decodeText, markdownHeadings, parseLinesLocator, placeOf, splitLines, verifyLines, type Heading, type LineRange } from './lineas.ts';
import { citedByPages, formatOf, isConverted, MAX_TEXT_BYTES, outOfScope, type StudyDocument } from './types.ts';
import { KBOL_ULTIMO_RECURSO, errorDeUv } from '../kbol-requisitos.ts';
import { comprobarDocling } from '../docling.ts';
import { killTree } from '../arbol-de-procesos.ts';
import { entornoDeHijo } from '../../core/entorno-hijo.ts';
import { ejecutableOPorNombre } from '../../core/ejecutable.ts';
import { traducirRevision } from './revisar.ts';

export interface DocumentConfig {
  /** KBOL (the app's managed copy, or the one rutas.json fixes); Document Intelligence runs from `<kbolDir>/tools/di`. */
  kbolDir: string;
  /** `estado.json` of the managed copy while the app is still preparing it. */
  kbolEstado?: string;
  /** Content-addressed DI store shared with KBOL's citation resolver. */
  almacen: string;
  /** `uv` executable: a desktop app may not inherit the shell PATH. */
  uv: string;
  timeoutMs: number;
}

export function documentConfig(env: NodeJS.ProcessEnv = process.env, home = env.USERPROFILE ?? env.HOME ?? '.'): DocumentConfig {
  return {
    kbolDir: env.ESTUDIO_KBOL_DIR ?? KBOL_ULTIMO_RECURSO(home),
    ...(env.ESTUDIO_KBOL_ESTADO ? { kbolEstado: env.ESTUDIO_KBOL_ESTADO } : {}),
    almacen: env.KBOL_ALMACEN ?? path.join(/*turbopackIgnore: true*/ home, '.kbol', 'learning', 'almacen'),
    uv: ejecutableOPorNombre('uv', env.ESTUDIO_UV, env), // ruta absoluta (H10); sin ninguna, comprobarKbol falla con un mensaje claro
    timeoutMs: 15 * 60 * 1000,
  };
}

/** What `python -m di add` prints on stdout (KBOL tools/di/di/add.py). Only the fields used here. A PDF and a PowerPoint file bring
 * their structure (pages); Word and a spreadsheet bring their Markdown too, and HTML only its Markdown. */
interface IncorporarOutput {
  original: { sha256: string; bytes: number };
  docling?: { sha256?: string; pages?: number };
  structure?: { sha256: string };
  markdown?: { sha256: string };
  crosscheck?: { summary?: { document_recall?: number; document_support?: number; pages_without_text_layer?: number[] } };
  review?: string[];
}

const SHA256 = /^[0-9a-f]{64}$/;

const tail = (s: string) => s.trim().split(/\r?\n/).slice(-6).join('\n');

/** `add` prints one JSON object with `indent=1`; anything a dependency printed before it is skipped. */
export function parseIncorporarStdout(stdout: string): IncorporarOutput {
  let out: IncorporarOutput;
  try { out = JSON.parse(stdout); }
  catch {
    const start = stdout.search(/^\{\s*$/m);
    if (start === -1) throw new Error('no hay JSON en la salida');
    out = JSON.parse(stdout.slice(start));
  }
  const present = [out?.structure?.sha256, out?.markdown?.sha256].filter(sha => sha !== undefined);
  if (!SHA256.test(out?.original?.sha256 ?? '') || present.length === 0 || !present.every(sha => SHA256.test(sha!))) throw new Error('faltan las huellas');
  return out;
}

export function runIncorporar(file: string, config: DocumentConfig, signal: AbortSignal): Promise<IncorporarOutput> {
  if (signal.aborted) return Promise.reject(new Error('Estudio está desactivado.'));
  try { comprobarDocling(config); }
  catch (error) { return Promise.reject(error); }
  return new Promise((resolve, reject) => {
    const child = childProcess.spawn(config.uv, ['run', '--no-sync', 'python', '-m', 'di', 'add', file], {
      cwd: path.join(/*turbopackIgnore: true*/ config.kbolDir, 'tools', 'di'),
      env: entornoDeHijo('python-di', { KBOL_STORE: config.almacen, PYTHONIOENCODING: 'utf-8' }),
      windowsHide: true,
    });
    let stdout = '', stderr = '';
    child.stdout?.setEncoding('utf8').on('data', chunk => { stdout += chunk; });
    child.stderr?.setEncoding('utf8').on('data', chunk => { stderr = (stderr + chunk).slice(-20000); });
    const stop = () => killTree(child);
    const timer = setTimeout(stop, config.timeoutMs);
    signal.addEventListener('abort', stop, { once: true });
    child.on('error', error => { clearTimeout(timer); reject(new Error(errorDeUv(config.uv, error) ?? `No se pudo lanzar Document Intelligence (${config.uv}): ${error.message}`)); });
    child.on('close', code => {
      clearTimeout(timer);
      signal.removeEventListener('abort', stop);
      if (code !== 0) return reject(new Error(`Document Intelligence terminó con código ${code}${stderr ? `:\n${tail(stderr)}` : ''}`));
      try { resolve(parseIncorporarStdout(stdout)); }
      catch (error) { reject(new Error(`Document Intelligence devolvió una salida no válida: ${(error as Error).message}`)); }
    });
  });
}

export interface SectionSummary { clave: string; titulo: string | null; numero: string | null; ruta: string[]; tipo: PartType; paginas: number[] }
export interface FloatSummary { clave: string; leyenda: string | null; paginas: number[] }
export interface DocumentDetail {
  document: StudyDocument;
  secciones: SectionSummary[];
  tablas: FloatSummary[];
  figuras: FloatSummary[];
  referencias: { clave: string; texto: string }[];
  avisos: string[];
}

/** One page as the reader shows it: the structure's units on that page, in order, as extracted. */
export interface PageBlock { clave: string; kind: 'seccion' | 'tabla' | 'figura'; heading: string | null; text: string }
export interface PageView { documentId: string; title: string; page: number; total: number; blocks: PageBlock[] }

/** A text document as the reader shows it: every line, in order, numbered from 1 by its position. The index is the Markdown headings, if any. */
export interface LinesView { documentId: string; title: string; total: number; lines: string[]; indice: Heading[]; convertida: boolean }

export interface DocumentService {
  list(): StudyDocument[];
  page(input: unknown): PageView;
  /** The text of a document cited by lines (a text, Markdown or code file). */
  lines(input: unknown): LinesView;
  incorporate(input: unknown): StudyDocument;
  detail(input: unknown): DocumentDetail;
  /** Whether the literal quote is on the page (`page`) or in the lines (`lines: { start, end? }`) of the document, with the same
   * normalization and states for both. */
  verify(input: unknown): QuoteCheck;
  /** Text of the cited sections, or of the abstract, introduction and conclusions, capped for a model prompt.
   * Throws when the document is unavailable or the locator matches nothing: a task must never silently lose its grounding. */
  excerpt(documentId: string, locator: string | undefined, max: number): string;
  /** All the text of the document, or of the sections a locator names, without references or acknowledgements, capped for a
   * model prompt; says whether the cap cut something. Throws like `excerpt`. */
  fullText(documentId: string, locator: string | undefined, max: number): { text: string; truncated: boolean };
  /** Throws when a locator (section number or key, or a page as "p. N"; for a text, its lines as "l. N–M") matches nothing in a readable document.
   * An unreadable document is not judged here: practising reports it. */
  checkLocator(documentId: string, locator: string): void;
  /** Resolves once queued incorporations have finished; for orderly shutdown and tests. */
  idle(): Promise<void>;
}

export interface DocumentOptions {
  config: DocumentConfig; now: () => string; newId: () => string; signal: AbortSignal; onChange: () => void;
  /** Space a new document belongs to: the active one. */
  area?: () => string | null;
}

/** `https://…`, `ftp://…`: an address, not a file. Two letters at least, so that a drive (`C://`) is not one. */
const NETWORK_ADDRESS = /^[a-z][a-z0-9+.-]+:\/\//i;
const NOT_TEACHING = new Set<PartType>(['references', 'acknowledgments']);
const SUMMARY_TYPES = new Set<PartType>(['abstract', 'introduction', 'conclusions']);

export function createDocumentService(store: StudyStore, options: DocumentOptions): DocumentService {
  const { config, now, newId, signal, onChange } = options;
  let queue: Promise<void> = Promise.resolve();

  // A process that died mid-incorporation left its record behind; it will never finish on its own.
  for (const doc of store.listDocuments().filter(d => d.status === 'procesando')) {
    store.saveDocument({ ...doc, revision: doc.revision + 1, status: 'error', error: 'Incorporación interrumpida: vuelve a incorporarlo.', finishedAt: now() }, doc.revision);
  }

  function listo(documentId: string): StudyDocument {
    const doc = store.getDocument(documentId);
    if (!doc) throw new StudyError('NOT_FOUND', `Document ${documentId} does not exist`);
    if (doc.status !== 'listo') throw new StudyError('INVALID_TRANSITION', `El documento está ${doc.status}`);
    return doc;
  }

  /** The lines of a text document, read from the store and checked against its hash. */
  function readLines(doc: StudyDocument): string[] {
    const text = decodeText(readArtifact(config.almacen, doc.texto!.sha256));
    if (text === null) throw new StudyError('CORRUPT_DATA', 'El texto del almacén no es UTF-8');
    return splitLines(text);
  }

  /** A text document's lines for the tutor and the practice; a missing one never yields an ungrounded excerpt. */
  function linesForTask(documentId: string): string[] {
    try { return readLines(listo(documentId)); }
    catch (error) { throw new StudyError('INVALID_TRANSITION', `El documento vinculado no está disponible (${(error as Error).message}); vuelve a incorporarlo o quítalo de la unidad.`); }
  }

  function ready(documentId: string): { doc: StudyDocument; estructura: EstructuraV1 } {
    const doc = listo(documentId);
    if (doc.texto) throw new StudyError('INVALID_INPUT', 'Este documento se lee por líneas, no por páginas');
    const estructura = readEstructura(config.almacen, doc.estructuraSha256!);
    if (estructura.original_sha256 !== doc.original!.sha256) throw new StudyError('CORRUPT_DATA', 'La representación no deriva del original de este documento');
    return { doc, estructura };
  }

  /** What `di add` produced for the document, as the record keeps it. A PDF and a PowerPoint file are read by the pages of their structure,
   * checked to derive from the original; Word, a spreadsheet and HTML by the lines of their Markdown, which must be UTF-8 text. */
  function readyFrom(doc: StudyDocument, out: IncorporarOutput): StudyDocument {
    const resumen = out.crosscheck?.summary;
    const ready: StudyDocument = {
      ...doc, status: 'listo', finishedAt: now(), error: null,
      original: { sha256: out.original.sha256, bytes: out.original.bytes },
      doclingSha256: out.docling?.sha256 ?? null, estructuraSha256: null, paginas: null,
      contraste: resumen ? { recuerdo: resumen.document_recall ?? 0, respaldo: resumen.document_support ?? 0, paginasSinTexto: resumen.pages_without_text_layer ?? [] } : null,
      revisar: (out.review ?? []).map(line => traducirRevision(String(line)).slice(0, 2000)),
    };
    if (citedByPages(formatOf(doc.path))) {
      if (!out.structure) throw new Error('Document Intelligence no devolvió la estructura del documento');
      if (readEstructura(config.almacen, out.structure.sha256).original_sha256 !== out.original.sha256) throw new Error('la representación no deriva de este original');
      ready.estructuraSha256 = out.structure.sha256;
      ready.paginas = out.docling?.pages ?? null;
      const sinTexto = ready.contraste?.paginasSinTexto.length ?? 0;
      if (ready.paginas && sinTexto >= ready.paginas) throw new Error('El PDF no tiene capa de texto (¿es un escaneo?): Aude solo lee PDF con texto');
      return ready;
    }
    if (!out.markdown) throw new Error('Document Intelligence no devolvió el texto del documento');
    const text = decodeText(readArtifact(config.almacen, out.markdown.sha256));
    if (text === null) throw new Error('La conversión a texto no es UTF-8');
    const lines = splitLines(text);
    if (lines.every(line => line.trim() === '')) throw new Error('El documento no tiene texto que leer');
    ready.texto = { sha256: out.markdown.sha256, markdown: true, lineas: lines.length };
    return ready;
  }

  async function incorporateNow(doc: StudyDocument): Promise<void> {
    let next: StudyDocument;
    try { next = readyFrom(doc, await runIncorporar(doc.path, config, signal)); }
    catch (error) {
      next = { ...doc, status: 'error', finishedAt: now(), error: (error as Error).message.slice(0, 4000) };
    }
    if (signal.aborted) return;
    const current = store.getDocument(doc.id)!;
    // The space may have changed while it was being incorporated; the current record's wins.
    try { store.saveDocument({ ...next, areaId: current.areaId, revision: current.revision + 1 }, current.revision); }
    catch (error) {
      // The result itself could not be stored; record why instead of leaving the document processing forever.
      store.saveDocument({ ...doc, areaId: current.areaId, revision: current.revision + 1, status: 'error', finishedAt: now(), error: `No se pudo guardar el resultado: ${(error as Error).message}`.slice(0, 4000) }, current.revision);
    }
    onChange();
  }

  /** A text, Markdown or code file needs no Document Intelligence: the file itself, stored by its hash, is read and cited by lines
   * (KBOL resolves `lines-v1` against the original), so it is ready as soon as it is stored. */
  function incorporateText(file: string, title: string): StudyDocument {
    const size = fs.statSync(file).size;
    if (size === 0) throw new StudyError('INVALID_INPUT', 'El archivo está vacío');
    if (size > MAX_TEXT_BYTES) throw new StudyError('INVALID_INPUT', `El archivo supera ${MAX_TEXT_BYTES / 1024 / 1024} MiB`);
    const bytes = fs.readFileSync(file);
    const content = decodeText(bytes);
    if (content === null || content.includes('\0')) throw new StudyError('INVALID_INPUT', 'El archivo no es un texto UTF-8 ni un documento que Aude lea (PDF, PowerPoint, Word, hoja de cálculo o HTML)');
    const sha256 = writeArtifact(config.almacen, bytes);
    const at = now();
    return store.saveDocument({
      id: newId(), revision: 1, title, path: file, status: 'listo', error: null, startedAt: at, finishedAt: at,
      original: { sha256, bytes: bytes.length }, doclingSha256: null, estructuraSha256: null, paginas: null, contraste: null, revisar: [],
      areaId: options.area?.() ?? null, texto: { sha256, markdown: /\.(md|markdown)$/i.test(file), lineas: splitLines(content).length },
    }, null);
  }

  /** The literal quote in the lines of a text document, against the text in the store (and, for a conversion, the original). */
  function verifyInLines(doc: StudyDocument, range: LineRange, quote: string): QuoteCheck {
    const texto = doc.texto!;
    let bytes: Buffer;
    try { bytes = readArtifact(config.almacen, texto.sha256); }
    catch (error) {
      if (/no está en el almacén/.test((error as Error).message)) return { estado: 'no_comprobable', motivo: 'el texto no está en el almacén' };
      if (/no coincide con su huella/.test((error as Error).message)) return { estado: 'rota', motivo: 'el texto del almacén no coincide con la huella de la fuente' };
      throw error;
    }
    const content = decodeText(bytes);
    if (content === null) return { estado: 'rota', motivo: 'el texto no es UTF-8' };
    const check = verifyLines(content, range, quote);
    if (check.estado !== 'resuelta' || !isConverted(doc)) return check;
    try { readArtifact(config.almacen, doc.original!.sha256); }
    catch (error) {
      const missing = /no está en el almacén/.test((error as Error).message);
      return { estado: missing ? 'no_comprobable' : 'rota', motivo: missing ? 'texto conforme; original no disponible' : 'el original del almacén no tiene la huella de la fuente' };
    }
    return { ...check, convertida: true };
  }

  return {
    list: () => store.listDocuments().sort((a, b) => b.startedAt.localeCompare(a.startedAt)),

    lines(input) {
      const r = fields(input, ['id'], 'input');
      const doc = listo(id(r.id, 'input.id'));
      if (!doc.texto) throw new StudyError('INVALID_INPUT', 'Este documento se lee por páginas, no por líneas');
      const lines = readLines(doc);
      return { documentId: doc.id, title: doc.title, total: lines.length, lines, indice: doc.texto.markdown ? markdownHeadings(lines) : [], convertida: isConverted(doc) };
    },

    incorporate(input) {
      const r = fields(input, ['path', 'title'], 'input');
      const file = text(r.path, 2000, 'input.path', { required: true }).trim().replace(/^"(.*)"$/, '$1');
      if (NETWORK_ADDRESS.test(file)) throw new StudyError('INVALID_INPUT', 'Solo se incorporan archivos locales, no direcciones de red: guarda la página o el documento en tu equipo y declara su origen al registrarlo');
      if (!path.isAbsolute(file)) throw new StudyError('INVALID_INPUT', 'Indica la ruta completa del archivo');
      if (/^[\\/]{2}/.test(file)) throw new StudyError('INVALID_INPUT', 'Solo se incorporan archivos locales, no rutas de red');
      const rejected = outOfScope(file);
      if (rejected) throw new StudyError('INVALID_INPUT', rejected);
      if (!fs.existsSync(file) || !fs.statSync(file).isFile()) throw new StudyError('NOT_FOUND', `No existe el archivo ${file}`);
      const title = r.title === undefined || String(r.title).trim() === '' ? path.basename(file, path.extname(file)) : text(r.title, 500, 'input.title');
      if (formatOf(file) === 'text') return incorporateText(file, title);
      const doc = store.saveDocument({
        id: newId(), revision: 1, title, path: file, status: 'procesando', error: null, startedAt: now(), finishedAt: null,
        original: null, doclingSha256: null, estructuraSha256: null, paginas: null, contraste: null, revisar: [], areaId: options.area?.() ?? null,
      }, null);
      // A failure of one incorporation must never stop the ones queued after it.
      queue = queue.then(() => incorporateNow(doc)).catch(() => {});
      return doc;
    },

    page(input) {
      const r = fields(input, ['id', 'page'], 'input');
      const { doc, estructura } = ready(id(r.id, 'input.id'));
      const pages = estructura.pages.map(p => p.p).sort((a, b) => a - b);
      const total = pages.at(-1) ?? 0;
      if (!Number.isSafeInteger(r.page) || !pages.includes(r.page as number)) throw new StudyError('INVALID_INPUT', `La página debe estar entre 1 y ${total}`);
      const page = r.page as number;
      const blocks = estructura.units.filter(u => u.pages.includes(page)).map(u => {
        const kind = unitKind(u.key);
        const heading = kind === 'seccion' ? sectionLabel(u.number, u.title) || null : u.caption ?? null;
        return { clave: u.key, kind, heading, text: u.text };
      });
      return { documentId: doc.id, title: doc.title, page, total, blocks };
    },

    detail(input) {
      const r = fields(input, ['id'], 'input');
      const found = listo(id(r.id, 'input.id'));
      // A text has no extracted structure: its index, if it has one, is what `lines` returns.
      if (found.texto) return { document: found, secciones: [], tablas: [], figuras: [], referencias: [], avisos: [] };
      const { doc, estructura } = ready(found.id);
      const secciones: SectionSummary[] = [], tablas: FloatSummary[] = [], figuras: FloatSummary[] = [];
      for (const u of estructura.units) {
        const kind = unitKind(u.key);
        if (kind === 'seccion') secciones.push({ clave: u.key, titulo: u.title ?? null, numero: u.number ?? null, ruta: u.path ?? [], tipo: u.part_type ?? null, paginas: u.pages });
        else (kind === 'tabla' ? tablas : figuras).push({ clave: u.key, leyenda: u.caption ?? null, paginas: u.pages });
      }
      return { document: doc, secciones, tablas, figuras, referencias: (estructura.references ?? []).map(x => ({ clave: x.key, texto: x.text })), avisos: estructura.warnings ?? [] };
    },

    verify(input) {
      const r = fields(input, ['documentId', 'page', 'lines', 'quote'], 'input');
      const found = listo(id(r.documentId, 'input.documentId'));
      const place = placeOf(r);
      const quote = text(r.quote, 4000, 'input.quote');
      if ('lines' in place) {
        if (!found.texto) throw new StudyError('INVALID_INPUT', 'Este documento se cita por páginas, no por líneas');
        return verifyInLines(found, place.lines, quote);
      }
      if (found.texto) throw new StudyError('INVALID_INPUT', 'Este documento se cita por líneas, no por páginas');
      const { doc, estructura } = ready(found.id);
      const check = verifyQuote(estructura, place.page, quote);
      if (check.estado !== 'resuelta') return check;
      try { readArtifact(config.almacen, doc.original!.sha256); }
      catch (error) {
        const missing = /no está en el almacén/.test((error as Error).message);
        return { estado: missing ? 'no_comprobable' : 'rota', motivo: missing ? 'estructura conforme; original no disponible' : 'el original del almacén no tiene la huella de la fuente' };
      }
      return check;
    },

    excerpt(documentId, locator, max) {
      if (store.getDocument(documentId)?.texto) {
        const joined = textOf(linesForTask(documentId), locator);
        return joined.length > max ? `${joined.slice(0, max)}\n[…]` : joined;
      }
      let estructura: EstructuraV1;
      try { estructura = ready(documentId).estructura; }
      catch (error) { throw new StudyError('INVALID_TRANSITION', `El documento vinculado no está disponible (${(error as Error).message}); vuelve a incorporarlo o quítalo de la unidad.`); }
      const sections = estructura.units.filter(u => unitKind(u.key) === 'seccion');
      const chosen = locator ? located(sections, locator) : sections.filter(u => SUMMARY_TYPES.has(u.part_type ?? null));
      const picked = chosen.length > 0 ? chosen : sections.slice(0, 3);
      const joined = picked.map(u => u.text).join('\n\n');
      return joined.length > max ? `${joined.slice(0, max)}\n[…]` : joined;
    },

    fullText(documentId, locator, max) {
      if (store.getDocument(documentId)?.texto) {
        const joined = textOf(linesForTask(documentId), locator);
        return joined.length > max ? { text: joined.slice(0, max), truncated: true } : { text: joined, truncated: false };
      }
      let estructura: EstructuraV1;
      try { estructura = ready(documentId).estructura; }
      catch (error) { throw new StudyError('INVALID_TRANSITION', `El documento vinculado no está disponible (${(error as Error).message}); vuelve a incorporarlo o quítalo de la unidad.`); }
      const sections = estructura.units.filter(u => unitKind(u.key) === 'seccion');
      const chosen = locator ? located(sections, locator) : sections.filter(u => !NOT_TEACHING.has(u.part_type ?? null));
      const joined = chosen.map(u => u.text).join('\n\n');
      return joined.length > max ? { text: joined.slice(0, max), truncated: true } : { text: joined, truncated: false };
    },

    checkLocator(documentId, locator) {
      const found = store.getDocument(documentId);
      if (found?.texto) {
        let lines: string[];
        try { lines = readLines(found); } catch { return; }
        linesLocated(lines, locator);
        return;
      }
      let estructura: EstructuraV1;
      try { estructura = ready(documentId).estructura; } catch { return; }
      located(estructura.units.filter(u => unitKind(u.key) === 'seccion'), locator);
    },

    idle: () => queue,
  };
}

/** The range a locator names in a text of `lines.length` lines: "l. 12–18" as the reader shows it. Throws when it names none. */
function linesLocated(lines: string[], locator: string): LineRange {
  const range = parseLinesLocator(locator);
  if (!range) throw new StudyError('INVALID_INPUT', `El localizador ${locator} no es de un documento por líneas: usa «l. 12–18»`);
  if (range.end > lines.length) throw new StudyError('INVALID_INPUT', `Las líneas ${range.start}-${range.end} están fuera del texto (${lines.length} líneas)`);
  return range;
}

/** The text of a document cited by lines: all of it, or the lines a locator names. */
function textOf(lines: string[], locator: string | undefined): string {
  if (!locator) return lines.join('\n');
  const { start, end } = linesLocated(lines, locator);
  return lines.slice(start - 1, end).join('\n');
}

/** A page as the reader shows it: "p. 2", "pág. 2", "página 2". */
const PAGE_LOCATOR = /^p(?:á|a)?g?(?:ina)?\.?\s*(\d+)$/i;

/** Sections a locator names: by key, by number (and its subsections) or by page. Throws when it names none. */
function located(sections: EstructuraUnit[], locator: string): EstructuraUnit[] {
  const page = PAGE_LOCATOR.exec(locator.trim());
  if (page) {
    const n = Number(page[1]);
    const onPage = sections.filter(u => u.pages.includes(n));
    if (onPage.length === 0) throw new StudyError('INVALID_INPUT', `La página ${n} no tiene secciones en el documento vinculado`);
    return onPage;
  }
  const chosen = sections.filter(u => u.key === locator || (u.number !== undefined && u.number !== null && (u.number === locator || u.number.startsWith(`${locator}.`))));
  if (chosen.length === 0) throw new StudyError('INVALID_INPUT', `La sección ${locator} no existe en el documento vinculado`);
  return chosen;
}
