import { readArtifact, readEstructura } from '../documents/almacen.ts';
import { decodeText, formatLinesAnchor, markdownHeadings, splitLines, type LineRange } from '../documents/lineas.ts';
import { unitKind } from '../documents/estructura.ts';
import { formatPdfAnchor } from '../documents/citas.ts';
import type { StudyDocument } from '../documents/types.ts';
import type { StoredRecord } from './repo.ts';
import { tipoApp } from './types.ts';
import { sucesoresPorAnterior, versionVigente } from './vigencia.ts';
import { buildIndex, search, type SearchIndex, type SearchOptions, type SearchResult, type SearchDoc } from './search.ts';

const LINKS = ['based_on', 'affects', 'dependencies', 'derived_from'] as const;
const str = (v: unknown) => (typeof v === 'string' ? v : '');
const list = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);

/** `sucesores` lleva lo que apuntaba a un registro sustituido hasta su versión vigente, como hace el grafo. */
export function recordDoc(r: StoredRecord, sucesores: ReadonlyMap<string, readonly string[]>): SearchDoc {
  const h = r.header;
  const text = [h.description, h.claim, h.name, ...list(h.aliases), h.entity_class, h.closing_condition, r.body].map(str).filter(Boolean).join('\n');
  return {
    id: str(h.id), kind: tipoApp(h.type), title: str(h.title), text, links: [...new Set(LINKS.flatMap(k => list(h[k])).map(id => versionVigente(id, sucesores)))],
    ...(h.type === 'entity' ? { names: [str(h.name), ...list(h.aliases)].filter(Boolean) } : {}),
  };
}

/** A text has no units: it is searched in runs of lines, cut at a blank line once a run is long enough and at the length cap otherwise. */
const CHUNK_SOFT = 600, CHUNK_HARD = 1200;

function lineChunks(lines: readonly string[]): LineRange[] {
  const chunks: LineRange[] = [];
  let start = 0, size = 0;
  const close = (end: number) => {
    // A chunk is cited by its first and last lines with something on them.
    let a = start, b = end;
    while (a <= b && lines[a]!.trim() === '') a++;
    while (b >= a && lines[b]!.trim() === '') b--;
    if (a <= b) chunks.push({ start: a + 1, end: b + 1 });
    start = end + 1;
    size = 0;
  };
  lines.forEach((line, i) => {
    size += line.length + 1;
    if (size >= CHUNK_HARD || (size >= CHUNK_SOFT && line.trim() === '')) close(i);
  });
  if (start < lines.length) close(lines.length - 1);
  return chunks;
}

/** Every chunk of a ready text is searchable with its lines, so a hit can be cited and opened. */
function textDocs(doc: StudyDocument, almacen: string): SearchDoc[] {
  const text = decodeText(readArtifact(almacen, doc.texto!.sha256));
  if (text === null) throw new Error('El texto no es UTF-8');
  const lines = splitLines(text);
  const headings = doc.texto!.markdown ? markdownHeadings(lines) : [];
  return lineChunks(lines).map(range => {
    const anchor = formatLinesAnchor(range);
    const heading = headings.filter(h => h.linea <= range.start).at(-1)?.titulo ?? '';
    return {
      id: `documento:${doc.id}#${anchor}`, kind: 'seccion', title: [doc.title, heading].filter(Boolean).join(' › '),
      text: lines.slice(range.start - 1, range.end).join('\n'), locator: anchor, links: [],
    };
  });
}

/** Every unit of a ready paper is searchable with its physical page, so a hit can be cited and opened. */
export function sectionDocs(doc: StudyDocument, almacen: string): SearchDoc[] {
  if (doc.texto) return textDocs(doc, almacen);
  const estructura = readEstructura(almacen, doc.estructuraSha256!);
  return estructura.units.filter(u => u.text.trim() !== '').map(u => ({
    id: `documento:${doc.id}#${u.key}`,
    kind: unitKind(u.key),
    title: [doc.title, ...(u.path ?? []), u.caption ?? ''].filter(Boolean).join(' › '),
    text: u.text,
    locator: formatPdfAnchor(u.pages[0] ?? 1),
    links: [],
  }));
}

export interface KbSearch {
  search(query: string, options?: SearchOptions): SearchResult;
  /** Drop the cached index after any write to the base or a finished incorporation. */
  invalidate(): void;
}

export function createKbSearch(sources: { records: () => StoredRecord[]; documents: () => StudyDocument[]; almacen: string; conversations?: () => SearchDoc[]; notebooks?: () => SearchDoc[] }): KbSearch {
  let index: SearchIndex | null = null;
  function build(): SearchIndex {
    // Un registro sustituido no circula: la búsqueda solo ve la versión vigente (ticket 23).
    const records = sources.records().filter(r => r.header.type !== 'person' && r.header.type !== 'role');
    const sucesores = sucesoresPorAnterior(records.map(r => r.header));
    const docs: SearchDoc[] = records.filter(r => typeof r.header.id !== 'string' || versionVigente(r.header.id, sucesores) === r.header.id).map(r => recordDoc(r, sucesores));
    let notReady = 0;
    for (const d of sources.documents()) {
      if (d.status !== 'listo') { notReady++; continue; }
      try { docs.push(...sectionDocs(d, sources.almacen)); } catch { notReady++; }
    }
    // Conversations are searchable like records; reading them must not cost the rest of the index.
    try { docs.push(...(sources.conversations?.() ?? [])); } catch { /* the base and papers stay searchable */ }
    try { docs.push(...(sources.notebooks?.() ?? [])); } catch { /* the learner's notes are lost from search, not the rest */ }
    return buildIndex(docs, notReady);
  }
  return {
    search(query, options) { index ??= build(); return search(index, query, options); },
    invalidate() { index = null; },
  };
}
