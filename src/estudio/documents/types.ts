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

/** How a file is taken in, by its extension: through KBOL's Document Intelligence (a PDF and a PowerPoint file are cited by pages, a slide
 * being a page; Word, a spreadsheet and HTML by the lines of the Markdown their conversion produces), or as the text it is (cited by
 * lines against itself). A file without one of these extensions is text. */
export type DocumentFormat = 'pdf' | 'pptx' | 'docx' | 'xlsx' | 'html' | 'text';

export function formatOf(name: string): DocumentFormat {
  const extension = /\.([A-Za-z0-9]+)$/.exec(name)?.[1]?.toLowerCase();
  if (extension === 'pdf' || extension === 'pptx' || extension === 'docx' || extension === 'xlsx') return extension;
  return extension === 'html' || extension === 'htm' ? 'html' : 'text';
}

/** A file is cited by pages (PDF, PowerPoint) or by lines (everything else). */
export const citedByPages = (format: DocumentFormat): boolean => format === 'pdf' || format === 'pptx';

const OUT_OF_SCOPE: readonly [RegExp, string][] = [
  [/\.(png|jpe?g|gif|webp|bmp|tiff?|heic|ico)$/i, 'Las imágenes no se incorporan: Aude lee y cita texto'],
  [/\.(mp3|wav|m4a|flac|ogg|opus|aac|wma)$/i, 'Los audios no se incorporan: Aude lee y cita texto'],
  [/\.(mp4|mov|mkv|avi|webm|wmv|m4v)$/i, 'Los vídeos no se incorporan: Aude lee y cita texto'],
  [/\.(parquet|feather|arrow|sqlite3?|db|h5|hdf5|npy|npz|pkl|pickle)$/i, 'Los datos no se incorporan como fuente: no son una cita literal sino un cálculo'],
];
const LEGACY_OFFICE = /\.(doc|xls|ppt)$/i;

/** Why a file is out of scope, judged by its extension: audio, video, images, binary data and the old Office formats. Null if it is not. */
export function outOfScope(name: string): string | null {
  const legacy = LEGACY_OFFICE.exec(name)?.[1]?.toLowerCase();
  if (legacy) return `El formato .${legacy} no se incorpora: guárdalo como .${legacy}x`;
  return OUT_OF_SCOPE.find(([pattern]) => pattern.test(name))?.[1] ?? null;
}

/** Whether a document's text is a conversion of its original, whose fidelity nobody checked against it (there is no crosscheck outside PDF). */
export const isConverted = (doc: Pick<StudyDocument, 'original' | 'texto'>): boolean => !!doc.texto && doc.texto.sha256 !== doc.original?.sha256;
