import { contains, normalizeQuote, type QuoteCheck } from './citas.ts';
import { StudyError } from '../study/types.ts';

/* Port of KBOL's lines-v1 (kbol/locator.py and `resolve_lines` in kbol/citations.py): a text without pages is cited by the
 * inclusive range of its lines, counted from 1, and the literal quote must appear in that range. */

/** A line range, inclusive, from 1. A single line has `start === end`. */
export interface LineRange { start: number; end: number }

/** Python's `str.splitlines()`: the same separators, no empty last line after a final one. The reader and the citation count lines with it. */
const LINE_SEPARATOR = new RegExp("\r\n|[\n\r\u000B\u000C\u001C-\u001E\u0085\u2028\u2029]");

export function splitLines(text: string): string[] {
  const lines = text.split(LINE_SEPARATOR);
  if (lines.at(-1) === '') lines.pop();
  return lines;
}

/** The text of a UTF-8 file exactly as KBOL reads it (a BOM is kept, a byte that is not UTF-8 is an error); null if the bytes are not text. */
export function decodeText(bytes: Uint8Array): string | null {
  try { return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes); }
  catch { return null; }
}

const LINES_ANCHOR = /^lines-v1:(\d+)-(\d+)$/;

/** `lines-v1:<ini>-<fin>`, KBOL's only written form. Null for anything else, including an empty or reversed range. */
export function parseLinesAnchor(anchor: string): LineRange | null {
  const m = LINES_ANCHOR.exec(anchor.trim());
  if (!m) return null;
  const range = { start: Number(m[1]), end: Number(m[2]) };
  return range.start >= 1 && range.end >= range.start ? range : null;
}

export function formatLinesAnchor({ start, end }: LineRange): string {
  return `lines-v1:${start}-${end}`;
}

/** What the learner reads: «l. 12–18», or «l. 12» for a single line. */
export function formatLinesLocator({ start, end }: LineRange): string {
  return start === end ? `l. ${start}` : `l. ${start}–${end}`;
}

const LINES_LOCATOR = /^l\.\s*(\d+)(?:\s*[-–—]\s*(\d+))?$/i;

/** A locator as the learner writes it («l. 12–18», «l. 12-18», «l. 12»); null if it is not one or the range is empty or reversed. */
export function parseLinesLocator(locator: string): LineRange | null {
  const m = LINES_LOCATOR.exec(locator.trim());
  if (!m) return null;
  const start = Number(m[1]), end = m[2] === undefined ? start : Number(m[2]);
  return start >= 1 && end >= start ? { start, end } : null;
}

/** The range an operation receives as `lines: { start, end? }`; without `end` it is the one line `start`. */
export function lineRange(value: unknown, path = 'lines'): LineRange {
  const r = value as { start?: unknown; end?: unknown } | null;
  if (!r || typeof r !== 'object' || Array.isArray(r) || Object.keys(r).some(k => k !== 'start' && k !== 'end')) throw new StudyError('INVALID_INPUT', `${path} must be { start, end }`);
  const end = r.end === undefined ? r.start : r.end;
  if (!Number.isSafeInteger(r.start) || !Number.isSafeInteger(end) || (r.start as number) < 1 || (end as number) < (r.start as number)) {
    throw new StudyError('INVALID_INPUT', `${path} must be a range of lines from 1, with the end not before the start`);
  }
  return { start: r.start as number, end: end as number };
}

/** Where an operation points in a document: a physical page of a PDF or a range of lines of a text. Exactly one of the two. */
export type Place = { page: number } | { lines: LineRange };

export function placeOf(r: { page?: unknown; lines?: unknown }, path = 'input'): Place {
  if ((r.page === undefined) === (r.lines === undefined)) throw new StudyError('INVALID_INPUT', `${path}: give either page or lines`);
  if (r.lines !== undefined) return { lines: lineRange(r.lines, `${path}.lines`) };
  if (!Number.isSafeInteger(r.page) || (r.page as number) < 1) throw new StudyError('INVALID_INPUT', 'page must be a positive integer');
  return { page: r.page as number };
}

/** A heading of a Markdown text: its title, its level (1 for `#`) and the line it is on. */
export interface Heading { titulo: string; nivel: number; linea: number }

const FENCE = /^ {0,3}(`{3,}|~{3,})/;
const HEADING = /^ {0,3}(#{1,6})[ \t]+(.+?)(?:[ \t]+#+)?[ \t]*$/;

/** The ATX headings of a Markdown text, which make the reader's index; a `#` inside a code fence is code, not a heading. */
export function markdownHeadings(lines: readonly string[]): Heading[] {
  const headings: Heading[] = [];
  // The run that opened the fence: it closes only with a run of the same character at least as long (CommonMark).
  let fence: string | null = null;
  lines.forEach((line, i) => {
    const f = FENCE.exec(line);
    if (f) {
      const run = f[1]!;
      if (fence === null) fence = run;
      else if (run[0] === fence[0] && run.length >= fence.length) fence = null;
      return;
    }
    if (fence !== null) return;
    const h = HEADING.exec(line);
    if (h) headings.push({ titulo: h[2]!, nivel: h[1]!.length, linea: i + 1 });
  });
  return headings;
}

/** `resolve_lines`: whether the literal quote is in the lines of the text. The text's own fingerprint is checked by the caller. */
export function verifyLines(text: string, range: LineRange, quote: string): QuoteCheck {
  if (normalizeQuote(quote) === '') return { estado: 'no_comprobable', motivo: 'no hay cita literal que comprobar' };
  const lines = splitLines(text);
  if (range.end > lines.length) return { estado: 'rota', motivo: `las líneas ${range.start}-${range.end} están fuera del texto (${lines.length} líneas)` };
  const match = contains(lines.slice(range.start - 1, range.end).join('\n'), quote);
  if (match === null) return { estado: 'rota', motivo: `la cita literal no aparece en ${formatLinesLocator(range)}` };
  return { estado: 'resuelta', coincidencia: match, motivo: match === 'exacta' ? 'resuelta' : 'la cita literal coincide sin espacios (palabras partidas en el texto)' };
}
