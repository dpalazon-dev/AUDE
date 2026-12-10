import { formatOf, isConverted, type StudyDocument } from '../documents/types.ts';
import { LINE_BREAK_HYPHEN } from '../documents/citas.ts';
import { newKbId } from './records.ts';
import { AMBITO, AUTHOR } from './repo.ts';
import type { KbEntity, KbFact, KbQuestion, KbSourceDerived, KbSourceOriginal, KbSynthesis } from './types.ts';
import { nombreEstudiante } from '../identidad.ts';

const common = { class: 'record' as const, scope: AMBITO, author: AUTHOR, events: [] as [] };
const line = (s: string, max = 300) => s.replace(/\s+/g, ' ').trim().slice(0, max);

export interface Built<T> { record: T; body: string }

/** KBOL reads `<clause>` and `<fact>` in a body as markup; free text escapes them so a note cannot break validation. */
export const escapeBody = (text: string) => text.replace(/(?<!\\)<(\/?)(clause|fact)\b/g, '\\<$1$2');

/** The quote as KBOL compares it: words split at a line break are joined first, as `kbol citations` does, then spaces collapse. */
export const quoteContext = (quote: string) => quote.replace(LINE_BREAK_HYPHEN, '$1$2').replace(/\s+/g, ' ').trim();

/** How KBOL records the original of each format Document Intelligence reads: its media type, its name and what it is cut into. */
const CONVERTED_ORIGINALS: Record<'pdf' | 'pptx' | 'docx' | 'xlsx' | 'html', { media: string; name: string; description: (doc: StudyDocument) => string }> = {
  pdf: { media: 'application/pdf', name: 'PDF', description: doc => `PDF incorporado al estudio (${doc.paginas ?? '?'} páginas).` },
  pptx: { media: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', name: 'PowerPoint', description: doc => `PowerPoint incorporado al estudio (${doc.paginas ?? '?'} diapositivas).` },
  docx: { media: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', name: 'Word', description: () => 'Documento de Word incorporado al estudio.' },
  xlsx: { media: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', name: 'Hoja de cálculo', description: () => 'Hoja de cálculo incorporada al estudio.' },
  html: { media: 'text/html', name: 'HTML', description: () => 'Página HTML incorporada al estudio.' },
};

/** The original of an incorporated document (a PDF, a PowerPoint, Word, spreadsheet or HTML file, or a text cited by lines against
 * itself), identified by its own hash. */
export function fuenteOriginal(doc: StudyDocument, extra: { origen: string; acceso: string }): Built<KbSourceOriginal> {
  if (doc.status !== 'listo' || !doc.original) throw new Error('Solo se registran documentos ya incorporados');
  // A text is its own representation; the rest were read by Document Intelligence (a PDF whose path says nothing is still a PDF).
  const format = doc.texto && !isConverted(doc) ? null : CONVERTED_ORIGINALS[formatOf(doc.path) as keyof typeof CONVERTED_ORIGINALS] ?? CONVERTED_ORIGINALS.pdf;
  const record: KbSourceOriginal = {
    ...common, id: newKbId('source'), type: 'source', title: line(doc.title),
    description: line(format ? format.description(doc) : `Texto incorporado al estudio (${doc.texto!.lineas} líneas).`),
    sources: [], state: 'registered', subtype: 'original', origin: line(extra.origen, 1000),
    location: `store:sha256/${doc.original.sha256}`, format: format ? format.media : doc.texto!.markdown ? 'text/markdown' : 'text/plain',
    sha256: doc.original.sha256, access: line(extra.acceso, 500),
  };
  return { record, body: escapeBody(`# ${record.title}\n\n${format ? format.name : 'Texto'} original del estudio, en el almacén de Document Intelligence por su huella. Ruta al incorporarlo: \`${doc.path}\`.`) };
}

/** The representation a document's citations resolve against: the Markdown of a conversion (Word, spreadsheet, HTML), which nobody
 * compared with the original, or the structure-v1 of a PDF or a PowerPoint file. */
export function fuenteDerivada(doc: StudyDocument, originalId: string, acceso: string): Built<KbSourceDerived> {
  return doc.texto ? fuenteMarkdown(doc, doc.texto, originalId, acceso) : fuenteEstructura(doc, originalId, acceso);
}

function fuenteMarkdown(doc: StudyDocument, texto: NonNullable<StudyDocument['texto']>, originalId: string, acceso: string): Built<KbSourceDerived> {
  if (doc.status !== 'listo') throw new Error('Solo se registran documentos ya incorporados');
  const html = formatOf(doc.path) === 'html';
  const record: KbSourceDerived = {
    ...common, id: newKbId('source'), type: 'source', title: line(`${doc.title}: texto en Markdown`),
    description: 'Conversión a Markdown de kbol-di contra la que se resuelven las citas por líneas; su fidelidad al original no se ha contrastado.',
    sources: [], state: 'registered', subtype: 'derived', location: `store:sha256/${texto.sha256}`, format: 'text/markdown',
    sha256: texto.sha256, access: line(acceso, 500), derived_from: [originalId], processor: html ? 'kbol-di/markitdown' : 'kbol-di/docling', processor_version: '0.3',
    configuration_ref: html ? 'tools/di de KBOL, MarkItDown sin complementos' : 'tools/di de KBOL, exportación a Markdown de Docling con su configuración por defecto',
    processed_at: (doc.finishedAt ?? doc.startedAt).replace(/\.\d{3}Z$/, 'Z'), processing: 'processed',
    quality: { fidelity_to_original: 'not_evaluated', reading_order: 'not_evaluated' },
  };
  return { record, body: escapeBody(`# ${record.title}\n\nMarkdown producido por Document Intelligence a partir del original \`${originalId}\`. Las citas por líneas se comprueban contra este texto, no contra el original. Revisar: ${doc.revisar.join('; ') || 'nada señalado'}.`) };
}

/** The structure-v1 representation of a PDF or a PowerPoint file, against which its citations resolve. */
function fuenteEstructura(doc: StudyDocument, originalId: string, acceso: string): Built<KbSourceDerived> {
  if (doc.status !== 'listo' || !doc.estructuraSha256) throw new Error('Solo se registran documentos ya incorporados');
  const contraste = doc.contraste;
  const record: KbSourceDerived = {
    ...common, id: newKbId('source'), type: 'source', title: line(`${doc.title}: estructura`), description: 'Representación structure-v1 (perfil generic de kbol-di) contra la que se resuelven las citas.',
    sources: [], state: 'registered', subtype: 'derived', location: `store:sha256/${doc.estructuraSha256}`, format: 'application/json',
    sha256: doc.estructuraSha256, access: line(acceso, 500), derived_from: [originalId], processor: 'kbol-di/generic', processor_version: '0.2',
    configuration_ref: 'tools/di de KBOL, perfil generic, orden de lectura corregido', processed_at: (doc.finishedAt ?? doc.startedAt).replace(/\.\d{3}Z$/, 'Z'),
    processing: 'processed',
    quality: {
      crosscheck_with_pypdf: contraste
        ? { method: 'kbol-di crosscheck: recuerdo y respaldo por página frente a la capa de texto leída con pypdf', result: contraste.recuerdo >= 0.98 && contraste.respaldo >= 0.98 ? 'conforming' : 'partial', limits: `recuerdo ${contraste.recuerdo}, respaldo ${contraste.respaldo}${contraste.paginasSinTexto.length ? `, páginas sin capa de texto: ${contraste.paginasSinTexto.join(', ')}` : ''}` }
        : 'not_evaluated',
      reading_order: 'not_evaluated',
    },
  };
  return { record, body: escapeBody(`# ${record.title}\n\nEstructura del documento \`${originalId}\` producida por Document Intelligence. Revisar: ${doc.revisar.join('; ') || 'nada señalado'}.`) };
}

export function entidad(input: { nombre: string; clase_entidad: string; alias?: string[]; descripcion?: string }): Built<KbEntity> {
  const record: KbEntity = {
    ...common, id: newKbId('entity'), type: 'entity', title: line(input.nombre), description: line(input.descripcion || `${input.nombre} (${input.clase_entidad}).`),
    sources: [], state: 'proposed', name: line(input.nombre), aliases: (input.alias ?? []).map(a => line(a)).filter(Boolean), entity_class: input.clase_entidad,
  };
  return { record, body: escapeBody(`# ${record.title}`) };
}

export interface FactInput {
  original: string;
  /** The representation the anchor resolves against; none when it resolves against the original itself (a text cited by lines). */
  derivada: string | null;
  /** SHA-256 of the original: `kbol citations` compares the citation hash with the source's own hash. */
  originalSha256: string;
  /** `pdf-v1:p=N` or `lines-v1:<ini>-<fin>`. */
  anchor: string;
  quote: string;
  afirmacion: string;
  titulo: string;
  fecha: string;
  precision: 'dia' | 'mes' | 'anio';
  entidades: string[];
  origen: 'estudiante' | 'tutor';
  /** The confirmed facts this one replaces; none, a new claim. */
  sustituye?: string[];
}

const PRECISION = { dia: 'day', mes: 'month', anio: 'year' } as const;

/** A claim of a document, with its literal quote at a physical page or in a range of lines; the date is that of the document's statement. */
export function hechoFromQuote(input: FactInput): Built<KbFact> {
  const record: KbFact = {
    ...common, id: newKbId('fact'), type: 'fact', title: line(input.titulo), description: line(input.afirmacion),
    sources: [{ id: 's1', resource: input.original, ...(input.derivada ? { representation_id: input.derivada } : {}), hash: input.originalSha256, anchor: input.anchor, context: quoteContext(input.quote) }],
    state: 'proposed', claim: input.afirmacion.trim(), evidence_class: 'declared', precision: PRECISION[input.precision], date: input.fecha,
    based_on: [input.original], ...(input.entidades.length ? { affects: input.entidades } : {}),
    ...(input.sustituye?.length ? { supersedes: input.sustituye } : {}),
  };
  const who = input.origen === 'tutor' ? `Propuesta del tutor, confirmada por ${nombreEstudiante()}.` : `Capturada por ${nombreEstudiante()}.`;
  const sustituye = input.sustituye?.length ? `\n\nSustituye a ${input.sustituye.map(id => `\`${id}\``).join(', ')}.` : '';
  return { record, body: escapeBody(`# ${record.title}\n\nLo que declara la fuente \`${input.original}\`. ${who}\n\n- \`${input.anchor}\`: «${record.sources[0]!.context}»${sustituye}`) };
}

const SUBTIPO = { incognita: 'unknown', discrepancia: 'discrepancy' } as const;

export function pregunta(input: { titulo: string; texto: string; subtipo: 'incognita' | 'discrepancia'; condicionCierre: string; responsable: string; afectaA: string[]; basadaEn: string[] }): Built<KbQuestion> {
  const record: KbQuestion = {
    ...common, id: newKbId('question'), type: 'question', title: line(input.titulo), description: line(input.texto), sources: [], state: 'open',
    subtype: SUBTIPO[input.subtipo], owner: input.responsable, closing_condition: line(input.condicionCierre, 1000),
    ...(input.basadaEn.length ? { based_on: input.basadaEn } : {}), ...(input.afectaA.length ? { affects: input.afectaA } : {}),
  };
  return { record, body: escapeBody(`# ${record.title}\n\n${input.texto.trim()}`) };
}

export function sintesis(input: { titulo: string; texto: string; dependencias: string[] }): Built<KbSynthesis> {
  const record: KbSynthesis = {
    ...common, id: newKbId('synthesis'), type: 'synthesis', title: line(input.titulo), description: line(input.texto), sources: [], state: 'draft',
    dependencies: input.dependencias, evaluations: [],
  };
  return { record, body: escapeBody(`# ${record.title}\n\n${input.texto.trim()}`) };
}

/** The same entity with another name, aliases or class. Its id stays, so every reference to it keeps resolving. A description written in the
 * file by hand is kept; the one the app writes follows the name and the class. */
export function entidadEditada(record: KbEntity, input: { nombre: string; clase_entidad: string; alias: string[] }): Built<KbEntity> {
  const name = line(input.nombre);
  const written = record.description === line(`${record.name} (${record.entity_class}).`);
  const edited: KbEntity = {
    ...record, title: name, name, aliases: input.alias.map(a => line(a)).filter(Boolean), entity_class: input.clase_entidad,
    description: written ? line(`${name} (${input.clase_entidad}).`) : record.description,
  };
  return { record: edited, body: escapeBody(`# ${edited.title}`) };
}

/** The same question or synthesis with another title or text. Its id and everything it points at stay. */
export function textoEditado<T extends KbQuestion | KbSynthesis>(record: T, input: { titulo: string; texto: string }): Built<T> {
  const edited: T = { ...record, title: line(input.titulo), description: line(input.texto) };
  return { record: edited, body: escapeBody(`# ${edited.title}\n\n${input.texto.trim()}`) };
}

/** The text of a question or synthesis as it was written, read back from its body (its description is cut short). */
export function textoDe(body: string): string {
  return body.replace(/^# [^\n]*\n*/, '').trim();
}
