/** `structure-v1`, generic profile, as produced by KBOL's tools/di (generic.py). Only what the app reads is typed. */
export type Region = { p: number; r: [string, string, string, string] };
export type PartType = 'abstract' | 'introduction' | 'related_work' | 'method' | 'experiments' | 'results'
  | 'conclusions' | 'references' | 'appendix' | 'acknowledgments' | null;

export interface EstructuraUnit {
  key: string;
  pages: number[];
  regions?: Region[];
  text: string;
  title?: string | null;
  number?: string | null;
  path?: string[];
  part_type?: PartType;
  caption?: string | null;
  references?: string[];
}

export interface EstructuraV1 {
  profile: 'structure-v1';
  original_sha256: string;
  pages: { p: number; width?: number; height?: number }[];
  units: EstructuraUnit[];
  references?: { key: string; text: string; pages?: number[]; section?: string }[];
  warnings?: string[];
}

export type UnitKind = 'seccion' | 'tabla' | 'figura';

/** The kind lives in the key's suffix: `section=N;page=P`, `section=N;table=M`, `section=N;figure=M`. */
export function unitKind(key: string): UnitKind {
  if (/;table=\d+$/.test(key)) return 'tabla';
  if (/;figure=\d+$/.test(key)) return 'figura';
  return 'seccion';
}

/** Text of a page as `kbol citations` reads it: every unit on that page, tables and figures included. Null if the page does not exist. */
export function pageText(estructura: EstructuraV1, page: number): string | null {
  if (!estructura.pages.some(p => p.p === page)) return null;
  return estructura.units.filter(u => u.pages.includes(page)).map(u => u.text).join('\n');
}

export function parseEstructura(value: unknown): EstructuraV1 {
  const e = value as Partial<EstructuraV1> | null;
  if (!e || typeof e !== 'object' || e.profile !== 'structure-v1') throw new Error('La representación no es structure-v1');
  if (typeof e.original_sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(e.original_sha256)) throw new Error('structure-v1 sin huella del original');
  if (!Array.isArray(e.pages) || !Array.isArray(e.units)) throw new Error('structure-v1 sin páginas o unidades');
  for (const u of e.units) {
    if (!u || typeof u.key !== 'string' || typeof u.text !== 'string' || !Array.isArray(u.pages)) throw new Error('structure-v1 con una unidad mal formada');
  }
  return e as EstructuraV1;
}

/** «2.1 Método»: the number once, even when the extracted title already starts with it. */
export function sectionLabel(numero: string | null | undefined, titulo: string | null | undefined): string {
  const t = (titulo ?? '').trim();
  const n = (numero ?? '').trim();
  if (!n) return t;
  if (!t) return n;
  return t === n || t.startsWith(`${n} `) || t.startsWith(`${n}.`) ? t : `${n} ${t}`;
}
