import type { StoredRecord } from '../kb/repo.ts';
import { tipoApp } from '../kb/types.ts';
import { sucesoresPorAnterior, versionVigente } from '../kb/vigencia.ts';

export type TipoNodo = 'hecho' | 'sintesis' | 'pregunta' | 'entidad';
export type CampoArista = 'basada_en' | 'afecta_a' | 'dependencias';

export interface NodoGrafo { id: string; tipo: TipoNodo; titulo: string; texto: string; citas: string[]; anteriores: string[];
  /** Los hechos sustituidos que este registro sigue citando (por `based_on`, `affects` o `dependencies`): un derivado por regla que invita a revisarlo, no un cambio. */
  apoyaEn: string[];
  /** «Discutido»: las preguntas de discrepancia abiertas que afectan a este registro. Un derivado por regla, no un estado guardado ni una operación (ADR 0012). */
  discutidoPor: string[];
  /** Las preguntas de discrepancia abiertas que afectaban a un hecho al que este sustituye: no lo discuten a él, pero quien estudia puede retirarlas si la discusión se resolvió. */
  discutidoAntes: string[] }
export interface AristaGrafo { desde: string; hacia: string; campo: CampoArista }

const TIPOS: readonly string[] = ['fact', 'synthesis', 'question', 'entity'];
/** Cada arista conserva el nombre que la interfaz le da; aquí, el campo de KBOL que la origina. */
const CAMPOS: readonly (readonly [CampoArista, string])[] = [['basada_en', 'based_on'], ['afecta_a', 'affects'], ['dependencias', 'dependencies']];

const sinAncla = (id: string): string => id.split('#')[0] ?? id;
const texto = (v: unknown): string => (typeof v === 'string' ? v : '');
const ids = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').map(sinAncla) : []);
const porId = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

function citasDe(header: Record<string, unknown>): string[] {
  const recursos = Array.isArray(header.sources)
    ? header.sources.map(s => (s && typeof s === 'object' ? (s as { resource?: unknown }).resource : undefined))
    : [];
  const todas = [...ids(header.based_on), ...ids(recursos)].filter(id => id.startsWith('SRC-'));
  return [...new Set(todas)].sort(porId);
}

/** Nodes and edges of the knowledge graph; sources stay as citations and obsolete records give way to their last successor.
 * Only what points at an obsolete record is redirected to its successor; what leaves it stays with it. */
export function modeloGrafo(records: readonly StoredRecord[]): { nodos: NodoGrafo[]; aristas: AristaGrafo[] } {
  const visibles = records
    .filter(r => typeof r.header.id === 'string' && TIPOS.includes(String(r.header.type)))
    .sort((a, b) => porId(sinAncla(a.header.id as string), sinAncla(b.header.id as string)));
  const existentes = new Set(visibles.map(r => sinAncla(r.header.id as string)));

  // La relación de sustitución se lee en `kb/vigencia.ts`: aquí solo se lleva cada registro a su versión vigente.
  const sucesores = sucesoresPorAnterior(visibles.map(r => r.header));
  const canonico = new Map([...existentes].map(id => [id, versionVigente(id, sucesores)]));

  const anteriores = new Map<string, string[]>();
  for (const [id, destino] of canonico) if (id !== destino) anteriores.set(destino, [...(anteriores.get(destino) ?? []), id]);

  const nodos: NodoGrafo[] = [];
  const aristas = new Map<string, AristaGrafo>();
  const discutidoPor = new Map<string, Set<string>>();
  const discutidoAntes = new Map<string, Set<string>>();
  const anota = (mapa: Map<string, Set<string>>, registro: string, pregunta: string) => mapa.set(registro, (mapa.get(registro) ?? new Set<string>()).add(pregunta));
  for (const r of visibles) {
    const id = sinAncla(r.header.id as string);
    // Lo que declara un registro sustituido se queda con él: el sucesor declara lo suyo y no hereda sus aristas.
    if (canonico.get(id) !== id) continue;
    const apoyaEn = new Set<string>();
    const discrepa = r.header.type === 'question' && r.header.subtype === 'discrepancy' && r.header.state === 'open';
    for (const [campo, clave] of CAMPOS) {
      for (const destino of ids(r.header[clave])) {
        const hacia = canonico.get(destino);
        if (hacia === undefined || hacia === id) continue;
        aristas.set(`${id}|${hacia}|${campo}`, { desde: id, hacia, campo });
        if (hacia !== destino) apoyaEn.add(destino);
        if (discrepa && campo === 'afecta_a') anota(hacia !== destino ? discutidoAntes : discutidoPor, hacia, id);
      }
    }
    nodos.push({
      id,
      tipo: tipoApp(r.header.type) as TipoNodo,
      titulo: texto(r.header.title) || id,
      texto: texto(r.header.claim) || texto(r.header.description),
      citas: citasDe(r.header),
      anteriores: (anteriores.get(id) ?? []).sort(porId),
      apoyaEn: [...apoyaEn].sort(porId),
      discutidoPor: [], discutidoAntes: [],
    });
  }
  for (const n of nodos) {
    n.discutidoPor = [...(discutidoPor.get(n.id) ?? [])].sort(porId);
    // Una pregunta que sigue afectando al sucesor por otro camino lo discute: no se ofrece como la de antes.
    n.discutidoAntes = [...(discutidoAntes.get(n.id) ?? [])].filter(q => !n.discutidoPor.includes(q)).sort(porId);
  }
  const ordenadas = [...aristas.values()].sort((a, b) => porId(a.desde, b.desde) || porId(a.hacia, b.hacia) || porId(a.campo, b.campo));
  return { nodos, aristas: ordenadas };
}
