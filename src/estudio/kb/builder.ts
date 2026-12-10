import type { StudyDocument } from '../documents/types.ts';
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

/** The original of an incorporated document (a PDF, or a text cited by lines against itself), identified by its own hash. */
export function fuenteOriginal(doc: StudyDocument, extra: { origen: string; acceso: string }): Built<KbSourceOriginal> {
  if (doc.status !== 'listo' || !doc.original) throw new Error('Solo se registran documentos ya incorporados');
  const text = !!doc.texto;
  const record: KbSourceOriginal = {
    ...common, id: newKbId('source'), type: 'source', title: line(doc.title),
    description: line(text ? `Texto incorporado al estudio (${doc.texto!.lineas} líneas).` : `PDF incorporado al estudio (${doc.paginas ?? '?'} páginas).`),
    sources: [], state: 'registered', subtype: 'original', origin: line(extra.origen, 1000),
    location: `store:sha256/${doc.original.sha256}`, format: text ? (doc.texto!.markdown ? 'text/markdown' : 'text/plain') : 'application/pdf',
    sha256: doc.original.sha256, access: line(extra.acceso, 500),
  };
  return { record, body: escapeBody(`# ${record.title}\n\n${text ? 'Texto' : 'PDF'} original del estudio, en el almacén de Document Intelligence por su huella. Ruta al incorporarlo: \`${doc.path}\`.`) };
}

/** The structure-v1 representation of a paper's PDF, against which its citations resolve. */
export function fuenteDerivada(doc: StudyDocument, originalId: string, acceso: string): Built<KbSourceDerived> {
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
  return { record, body: escapeBody(`# ${record.title}\n\nEstructura del PDF \`${originalId}\` producida por Document Intelligence. Revisar: ${doc.revisar.join('; ') || 'nada señalado'}.`) };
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
