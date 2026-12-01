import type { StoredRecord } from '../kb/repo.ts';
import { tipoApp } from '../kb/types.ts';

export type TipoNodo = 'hecho' | 'sintesis' | 'pregunta' | 'entidad';
export type CampoArista = 'basada_en' | 'afecta_a' | 'dependencias';

export interface NodoGrafo { id: string; tipo: TipoNodo; titulo: string; texto: string; citas: string[]; anteriores: string[] }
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

/** Nodes and edges of the knowledge graph; sources stay as citations and obsolete records give way to their last successor. */
export function modeloGrafo(records: readonly StoredRecord[]): { nodos: NodoGrafo[]; aristas: AristaGrafo[] } {
  const visibles = records
    .filter(r => typeof r.header.id === 'string' && TIPOS.includes(String(r.header.type)))
    .sort((a, b) => porId(sinAncla(a.header.id as string), sinAncla(b.header.id as string)));
  const existentes = new Set(visibles.map(r => sinAncla(r.header.id as string)));

  const sucesores = new Map<string, string[]>();
  for (const r of visibles) {
    const id = sinAncla(r.header.id as string);
    for (const viejo of ids(r.header.supersedes)) {
      if (viejo === id || !existentes.has(viejo)) continue;
      sucesores.set(viejo, [...(sucesores.get(viejo) ?? []), id].sort(porId));
    }
  }

  // Follows the first successor until none is left; a chain that comes back on itself leaves the record in place.
  const ultimo = (inicio: string): string => {
    const vistos = new Set([inicio]);
    let actual = inicio;
    for (;;) {
      const siguiente = sucesores.get(actual)?.[0];
      if (!siguiente) return actual;
      if (vistos.has(siguiente)) return inicio;
      vistos.add(siguiente);
      actual = siguiente;
    }
  };
  const canonico = new Map([...existentes].map(id => [id, ultimo(id)]));

  const anteriores = new Map<string, string[]>();
  for (const [id, destino] of canonico) if (id !== destino) anteriores.set(destino, [...(anteriores.get(destino) ?? []), id]);

  const nodos: NodoGrafo[] = [];
  const aristas = new Map<string, AristaGrafo>();
  for (const r of visibles) {
    const id = sinAncla(r.header.id as string);
    const desde = canonico.get(id)!;
    if (desde === id) {
      nodos.push({
        id,
        tipo: tipoApp(r.header.type) as TipoNodo,
        titulo: texto(r.header.title) || id,
        texto: texto(r.header.claim) || texto(r.header.description),
        citas: citasDe(r.header),
        anteriores: (anteriores.get(id) ?? []).sort(porId),
      });
    }
    for (const [campo, clave] of CAMPOS) {
      for (const destino of ids(r.header[clave])) {
        const hacia = canonico.get(destino);
        if (hacia === undefined || hacia === desde) continue;
        aristas.set(`${desde}|${hacia}|${campo}`, { desde, hacia, campo });
      }
    }
  }
  const ordenadas = [...aristas.values()].sort((a, b) => porId(a.desde, b.desde) || porId(a.hacia, b.hacia) || porId(a.campo, b.campo));
  return { nodos, aristas: ordenadas };
}
