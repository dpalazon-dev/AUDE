import { tokenize } from '../kb/search.ts';
import type { AristaGrafo, NodoGrafo } from './modelo.ts';

export interface Area { id: string; nombre: string; profundidad: number; miembros: string[]; hijas: Area[] }
/** Context key per node (for example `unidad:U1` or `plan:P1`), filled in by the births index. */
export interface SenalesExtra { contextos?: ReadonlyMap<string, readonly string[]> }
export interface OpcionesAreas { profundidadMax: number; tamanoMin: number }

const POR_DEFECTO: OpcionesAreas = { profundidadMax: 3, tamanoMin: 3 };
export const SIN_AGRUPAR_ID = 'sin-agrupar';

// Affinity weights, in the order of the design (4.3): KBOL edge, shared citation, shared context, text.
const PESO_ARISTA = 1;
const PESO_CITA = 0.6;
const PESO_CONTEXTO = 0.4;
const PESO_TEXTO = 0.3;
// A merge is kept while its average affinity reaches the threshold; each level down doubles it.
const UMBRAL_BASE = 0.2;
const NIVELES_UMBRAL = 6;
// Text neighbours kept per node, the minimum cosine to count and the terms too common to be worth scanning.
const VECINOS_TEXTO = 2;
const COSENO_MIN = 0.2;
const POSTING_MAX = 200;
const porId = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

interface Dendro { id: number; hojas: number[]; altura: number; izq: Dendro | null; der: Dendro | null }
interface Grande { dendro: Dendro; extra: number[] }

function hash(texto: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < texto.length; i++) {
    const c = texto.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h1 >>> 0).toString(36) + (h2 >>> 0).toString(36);
}

/** Symmetric sparse affinity between node indexes. */
class Pesos {
  readonly aristas = new Map<number, number>();
  constructor(private readonly n: number) {}
  private clave(i: number, j: number): number { return i < j ? i * this.n + j : j * this.n + i; }
  sumar(i: number, j: number, peso: number): void {
    if (i === j) return;
    const k = this.clave(i, j);
    this.aristas.set(k, (this.aristas.get(k) ?? 0) + peso);
  }
  fijarMax(i: number, j: number, peso: number): void {
    if (i === j) return;
    const k = this.clave(i, j);
    this.aristas.set(k, Math.max(this.aristas.get(k) ?? 0, peso));
  }
  extremos(k: number): [number, number] { return [Math.floor(k / this.n), k % this.n]; }
}

/** TF-IDF cosine over title and text; only each node's closest neighbours become edges. */
function enlazarTexto(pesos: Pesos, nodos: readonly NodoGrafo[]): void {
  const n = nodos.length;
  const tf = nodos.map(nodo => {
    const m = new Map<string, number>();
    for (const t of tokenize(`${nodo.titulo} ${nodo.texto}`)) m.set(t, (m.get(t) ?? 0) + 1);
    return m;
  });
  const df = new Map<string, number>();
  for (const m of tf) for (const t of m.keys()) df.set(t, (df.get(t) ?? 0) + 1);
  const vectores = tf.map(m => {
    const v = new Map<string, number>();
    let norma = 0;
    for (const [t, c] of m) {
      const w = (1 + Math.log(c)) * Math.log(1 + n / df.get(t)!);
      v.set(t, w);
      norma += w * w;
    }
    norma = Math.sqrt(norma) || 1;
    for (const [t, w] of v) v.set(t, w / norma);
    return v;
  });
  const postings = new Map<string, number[]>();
  vectores.forEach((v, i) => { for (const t of v.keys()) { const p = postings.get(t); if (p) p.push(i); else postings.set(t, [i]); } });
  for (let i = 0; i < n; i++) {
    const acumulado = new Map<number, number>();
    for (const [t, w] of vectores[i]!) {
      const p = postings.get(t)!;
      if (p.length > POSTING_MAX) continue;
      for (const j of p) if (j !== i) acumulado.set(j, (acumulado.get(j) ?? 0) + w * vectores[j]!.get(t)!);
    }
    const mejores = [...acumulado].filter(([, c]) => c >= COSENO_MIN).sort((a, b) => b[1] - a[1] || a[0] - b[0]).slice(0, VECINOS_TEXTO);
    for (const [j, c] of mejores) pesos.fijarMax(i, j, PESO_TEXTO * c);
  }
}

/** A shared key (a source or a context) with its affinity weight; its pairs are never materialised. */
interface Claves { peso: number[]; porNodo: number[][] }

interface Cluster { id: number; tam: number; dendro: Dendro; adj: Map<number, number>; claves: Map<number, number> }

/**
 * Average-linkage agglomeration (nearest-neighbour chain; the linkage is reducible, so it builds the same
 * dendrogram as the greedy order). The affinity between clusters A and B is
 * (explicit(A,B) + sum over shared keys k of w_k * nA_k * nB_k) / (|A| * |B|): every cluster keeps a histogram
 * of how many of its members carry each key and merging adds histograms, so no pair of a key is enumerated.
 * Returns the roots of the forest.
 */
function aglomerar(n: number, pesos: Pesos, claves: Claves): Dendro[] {
  const vivos = new Map<number, Cluster>();
  const miembrosClave: Set<number>[] = claves.peso.map(() => new Set<number>());
  for (let i = 0; i < n; i++) {
    const hist = new Map(claves.porNodo[i]!.map(k => [k, 1] as const));
    for (const k of hist.keys()) miembrosClave[k]!.add(i);
    vivos.set(i, { id: i, tam: 1, dendro: { id: i, hojas: [i], altura: Infinity, izq: null, der: null }, adj: new Map(), claves: hist });
  }
  for (const [k, w] of pesos.aristas) {
    const [i, j] = pesos.extremos(k);
    vivos.get(i)!.adj.set(j, w);
    vivos.get(j)!.adj.set(i, w);
  }

  // Affinities are rounded so that A to B and B to A compare equal despite the order of the float sums.
  const redondear = (x: number): number => Math.round(x * 1e9) / 1e9;
  /** Closest cluster to `a` (ties: the previous one in the chain, then the lowest id), or null if none is tied to it. */
  const vecino = (a: Cluster, previo: number): { b: number; sim: number } | null => {
    const acumulado = new Map(a.adj);
    for (const [k, na] of a.claves) {
      const w = claves.peso[k]! * na;
      for (const b of miembrosClave[k]!) if (b !== a.id) acumulado.set(b, (acumulado.get(b) ?? 0) + w * vivos.get(b)!.claves.get(k)!);
    }
    let mejor: { b: number; sim: number } | null = null;
    for (const [b, w] of acumulado) {
      if (w <= 0) continue;
      const sim = redondear(w / (a.tam * vivos.get(b)!.tam));
      if (!mejor || sim > mejor.sim || (sim === mejor.sim && mejor.b !== previo && (b === previo || b < mejor.b))) mejor = { b, sim };
    }
    return mejor;
  };

  let siguiente = n;
  const fusionar = (a: Cluster, b: Cluster, sim: number): Cluster => {
    const id = siguiente++;
    const adj = new Map<number, number>();
    for (const origen of [a, b]) for (const [c, w] of origen.adj) if (c !== a.id && c !== b.id) adj.set(c, (adj.get(c) ?? 0) + w);
    for (const [c, w] of adj) { const vecino = vivos.get(c)!.adj; vecino.delete(a.id); vecino.delete(b.id); vecino.set(id, w); }
    const hist = new Map(a.claves);
    for (const [k, c] of b.claves) hist.set(k, (hist.get(k) ?? 0) + c);
    for (const k of hist.keys()) { const m = miembrosClave[k]!; m.delete(a.id); m.delete(b.id); m.add(id); }
    vivos.delete(a.id);
    vivos.delete(b.id);
    const dendro: Dendro = { id, hojas: [...a.dendro.hojas, ...b.dendro.hojas], altura: sim, izq: a.dendro, der: b.dendro };
    const fusion: Cluster = { id, tam: a.tam + b.tam, dendro, adj, claves: hist };
    vivos.set(id, fusion);
    return fusion;
  };

  const pendientes = new Set(vivos.keys());
  while (pendientes.size > 0) {
    const cadena = [pendientes.values().next().value as number];
    while (cadena.length > 0) {
      const a = vivos.get(cadena[cadena.length - 1]!)!;
      const previo = cadena.length > 1 ? cadena[cadena.length - 2]! : -1;
      const v = vecino(a, previo);
      if (!v) { pendientes.delete(a.id); break; }
      if (v.b !== previo) { cadena.push(v.b); continue; }
      cadena.length -= 2;
      pendientes.delete(a.id);
      pendientes.delete(v.b);
      pendientes.add(fusionar(a, vivos.get(v.b)!, v.sim).id);
    }
  }
  return [...vivos.values()].map(c => c.dendro).sort((a, b) => a.id - b.id);
}

/** Highest subtrees whose merge keeps an average affinity of at least `umbral` (merge heights never grow downwards). */
function cortar(d: Dendro, umbral: number, salida: Dendro[] = []): Dendro[] {
  if (!d.izq || !d.der || d.altura >= umbral) salida.push(d);
  else { cortar(d.izq, umbral, salida); cortar(d.der, umbral, salida); }
  return salida;
}

/**
 * Hierarchical areas over the visible nodes. Deterministic (input order does not matter): average-linkage
 * agglomeration over a weighted affinity graph, cut at doubling thresholds per level. Weights: KBOL edge 1,
 * shared citation 0.6, shared context 0.4, text 0.3 x TF-IDF cosine (closest neighbours only). Edge and text
 * weights share one pairwise slot and combine by maximum, so text never adds on top of an edge; shared citations
 * and contexts are kept as keys and add to the pair's affinity during agglomeration.
 */
export function agruparAreas(
  nodos: readonly NodoGrafo[],
  aristas: readonly AristaGrafo[],
  extra: SenalesExtra = {},
  opciones: Partial<OpcionesAreas> = {},
): Area[] {
  const { profundidadMax, tamanoMin } = { ...POR_DEFECTO, ...opciones };
  const ordenados = [...nodos].sort((a, b) => porId(a.id, b.id));
  const n = ordenados.length;
  if (n === 0 || profundidadMax < 1) return [];
  const indice = new Map(ordenados.map((nodo, i) => [nodo.id, i]));

  const pesos = new Pesos(n);
  for (const a of aristas) {
    const i = indice.get(a.desde);
    const j = indice.get(a.hacia);
    if (i !== undefined && j !== undefined) pesos.fijarMax(i, j, PESO_ARISTA);
  }
  // Shared keys (cited source, birth context) stay as keys: a key carried by a single node is dropped.
  const contextos = extra.contextos;
  const porClave = new Map<string, { peso: number; nodos: number[] }>();
  ordenados.forEach((nodo, i) => {
    const propias = [
      ...nodo.citas.map(c => ({ clave: `cita:${c}`, peso: PESO_CITA })),
      ...(contextos?.get(nodo.id) ?? []).map(c => ({ clave: `contexto:${c}`, peso: PESO_CONTEXTO })),
    ];
    for (const { clave, peso } of propias) {
      const g = porClave.get(clave);
      if (!g) porClave.set(clave, { peso, nodos: [i] });
      else if (g.nodos[g.nodos.length - 1] !== i) g.nodos.push(i);
    }
  });
  const claves: Claves = { peso: [], porNodo: Array.from({ length: n }, () => [] as number[]) };
  for (const { peso, nodos: miembros } of porClave.values()) {
    if (miembros.length < 2) continue;
    const k = claves.peso.push(peso) - 1;
    for (const i of miembros) claves.porNodo[i]!.push(k);
  }
  enlazarTexto(pesos, ordenados);

  const adyacencia: Map<number, number>[] = Array.from({ length: n }, () => new Map());
  for (const [k, w] of pesos.aristas) {
    const [i, j] = pesos.extremos(k);
    adyacencia[i]!.set(j, w);
    adyacencia[j]!.set(i, w);
  }

  const cortes = aglomerar(n, pesos, claves).flatMap(r => cortar(r, UMBRAL_BASE));
  const grandes: Grande[] = cortes.filter(c => c.hojas.length >= tamanoMin).map(dendro => ({ dendro, extra: [] }));
  const pertenece = new Map<number, number>();
  const clavesDeGrande = new Map<number, Map<number, number>>();
  grandes.forEach((g, gi) => {
    for (const h of g.dendro.hojas) {
      pertenece.set(h, gi);
      for (const k of claves.porNodo[h]!) {
        const por = clavesDeGrande.get(k) ?? new Map<number, number>();
        por.set(gi, (por.get(gi) ?? 0) + 1);
        clavesDeGrande.set(k, por);
      }
    }
  });

  // A small group joins the big one it is most tied to; whatever has no tie goes to «Sin agrupar».
  const sueltos: number[] = [];
  for (const pequeno of cortes.filter(c => c.hojas.length < tamanoMin)) {
    const afinidad = new Map<number, number>();
    for (const h of pequeno.hojas) {
      for (const [v, w] of adyacencia[h]!) { const gi = pertenece.get(v); if (gi !== undefined) afinidad.set(gi, (afinidad.get(gi) ?? 0) + w); }
      for (const k of claves.porNodo[h]!) {
        for (const [gi, cuenta] of clavesDeGrande.get(k) ?? []) afinidad.set(gi, (afinidad.get(gi) ?? 0) + claves.peso[k]! * cuenta);
      }
    }
    let mejor = -1;
    let mejorPeso = 0;
    for (const [gi, w] of [...afinidad].sort((a, b) => a[0] - b[0])) if (w > mejorPeso) { mejor = gi; mejorPeso = w; }
    if (mejor >= 0) grandes[mejor]!.extra.push(...pequeno.hojas);
    else sueltos.push(...pequeno.hojas);
  }

  const terminos = ordenados.map(nodo => new Set(tokenize(`${nodo.titulo} ${nodo.texto}`)));
  const dfGlobal = new Map<string, number>();
  for (const t of terminos) for (const x of t) dfGlobal.set(x, (dfGlobal.get(x) ?? 0) + 1);

  /** Up to three terms that most set the group apart from the rest; a term must be in at least two members. */
  const terminosDe = (hojas: number[]): string => {
    const dfArea = new Map<string, number>();
    for (const h of hojas) for (const t of terminos[h]!) dfArea.set(t, (dfArea.get(t) ?? 0) + 1);
    const minimo = Math.min(2, hojas.length);
    const mejores = [...dfArea]
      .filter(([, c]) => c >= minimo)
      .map(([t, c]) => ({ t, puntos: (c / hojas.length) * Math.log(1 + n / dfGlobal.get(t)!) }))
      .sort((a, b) => b.puntos - a.puntos || porId(a.t, b.t))
      .slice(0, 3)
      .map(x => x.t);
    return mejores.join(', ').replace(/^./u, c => c.toUpperCase());
  };

  /**
   * Candidate names, in order: the entities by centrality, then the syntheses, then the group's own terms, and
   * only then the rest. Central means the most affinity inside the group; ties go to the lowest id.
   */
  const candidatosDe = (hojas: number[]): string[] => {
    const dentro = new Set(hojas);
    const cuentas = new Map<number, number>();
    for (const h of hojas) for (const k of claves.porNodo[h]!) cuentas.set(k, (cuentas.get(k) ?? 0) + 1);
    const centralidad = new Map<number, number>();
    for (const h of hojas) {
      let peso = 0;
      for (const [v, w] of adyacencia[h]!) if (dentro.has(v)) peso += w;
      for (const k of claves.porNodo[h]!) peso += claves.peso[k]! * (cuentas.get(k)! - 1);
      centralidad.set(h, peso);
    }
    const centrales = [...hojas].sort((a, b) => centralidad.get(b)! - centralidad.get(a)! || a - b);
    const titulos = (ok: (nodo: NodoGrafo) => boolean): string[] =>
      centrales.map(h => ordenados[h]!).filter(ok).map(nodo => nodo.titulo.trim()).filter(t => t !== '');
    const propios = terminosDe(hojas);
    return [
      ...titulos(nodo => nodo.tipo === 'entidad'),
      ...titulos(nodo => nodo.tipo === 'sintesis'),
      ...(propios ? [propios] : []),
      ...titulos(nodo => nodo.tipo !== 'entidad' && nodo.tipo !== 'sintesis'),
      ordenados[centrales[0]!]!.id,
    ];
  };

  /** The first candidate that no ancestor already uses. */
  const nombreDe = (hojas: number[], antepasados: readonly string[]): string => {
    const usados = new Set(antepasados.map(a => a.toLowerCase()));
    const candidatos = candidatosDe(hojas);
    return candidatos.find(c => !usados.has(c.toLowerCase())) ?? candidatos[0]!;
  };

  /**
   * Sub-areas of an area. An only child would add a level that says nothing, so it is folded: its own
   * children rise to take its place.
   */
  const hijasDe = (dendro: Dendro, profundidad: number, nivel: number, antepasados: readonly string[]): Area[] => {
    if (profundidad + 1 >= profundidadMax) return [];
    for (let u = nivel + 1; u <= NIVELES_UMBRAL; u++) {
      const partes = cortar(dendro, UMBRAL_BASE * 2 ** u).filter(p => p.hojas.length >= tamanoMin);
      if (partes.length >= 2) return partes.map(p => crear(p.hojas, p, profundidad + 1, u, antepasados)).sort((a, b) => porId(a.id, b.id));
      if (partes.length === 1 && partes[0]!.hojas.length < dendro.hojas.length) {
        const subidas = hijasDe(partes[0]!, profundidad, u, antepasados);
        if (subidas.length > 0) return subidas;
      }
    }
    return [];
  };

  const crear = (hojas: number[], dendro: Dendro, profundidad: number, nivel: number, antepasados: readonly string[]): Area => {
    const nombre = nombreDe(hojas, antepasados);
    const miembros = hojas.map(h => ordenados[h]!.id).sort(porId);
    const hijas = hijasDe(dendro, profundidad, nivel, [...antepasados, nombre]);
    return { id: `area-${hash(miembros.join('|'))}`, nombre, profundidad, miembros, hijas };
  };

  const areas = grandes.map(g => crear([...g.dendro.hojas, ...g.extra], g.dendro, 0, 0, []));
  areas.sort((a, b) => porId(a.id, b.id));
  if (sueltos.length > 0) {
    areas.push({ id: SIN_AGRUPAR_ID, nombre: 'Sin agrupar', profundidad: 0, miembros: sueltos.map(h => ordenados[h]!.id).sort(porId), hijas: [] });
  }
  return areas;
}
