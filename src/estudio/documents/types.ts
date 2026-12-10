export type DocumentStatus = 'procesando' | 'listo' | 'error';

/** The UTF-8 text a document is cited by lines of (KBOL `lines-v1`). For a text, Markdown or code file it is the original itself;
 * for a converted document (Word, spreadsheet, HTML) it is the Markdown the conversion produced, with its own hash. */
export interface DocumentText {
  sha256: string;
  /** Markdown text (its headings make the reader's index); plain text and code have none. */
  markdown: boolean;
  lineas: number;
}

/** A document incorporated for study. A PDF goes through KBOL's Document Intelligence (`di add`) and is cited by pages; a text,
 * Markdown or code file is stored as it is and cited by lines. Artifacts live in the DI store, addressed by hash. */
export interface StudyDocument {
  id: string;
  revision: number;
  title: string;
  path: string;
  status: DocumentStatus;
  error: string | null;
  startedAt: string;
  finishedAt: string | null;
  original: { sha256: string; bytes: number } | null;
  doclingSha256: string | null;
  estructuraSha256: string | null;
  paginas: number | null;
  contraste: { recuerdo: number; respaldo: number; paginasSinTexto: number[] } | null;
  revisar: string[];
  areaId: string | null;
  /** Present when the document is cited by lines; absent (a PDF, or any record from before) when it is cited by pages. */
  texto?: DocumentText | null;
}

/** A text, Markdown or code file is read whole, so the file is capped. */
export const MAX_TEXT_BYTES = 5 * 1024 * 1024;

/** Formats KBOL's Document Intelligence will convert to text; until the app takes them in they are not read as the text they happen to contain. */
export const NOT_YET_FORMATS = /\.(docx|xlsx|pptx|html?)$/i;

/** Whether a document's text is a conversion of its original, whose fidelity nobody checked against it (there is no crosscheck outside PDF). */
export const isConverted = (doc: Pick<StudyDocument, 'original' | 'texto'>): boolean => !!doc.texto && doc.texto.sha256 !== doc.original?.sha256;
