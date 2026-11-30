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
// A key (citation or context) shared by more nodes than this says nothing about any of them, like a stopword: it is ignored.
const GRUPO_MAX = 500;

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

/** Every pair that shares a key gets the full weight, so a group holds together whatever its size and no id order matters. */
function enlazarGrupos(pesos: Pesos, grupos: Map<string, number[]>, peso: number): void {
  for (const miembros of grupos.values()) {
    if (miembros.length > GRUPO_MAX) continue;
    for (let a = 0; a < miembros.length; a++) for (let b = a + 1; b < miembros.length; b++) pesos.sumar(miembros[a]!, miembros[b]!, peso);
  }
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

interface Candidato { sim: number; a: number; b: number }

/** Max-heap by similarity; ties go to the lowest cluster ids so the merge order is deterministic. */
class Monton {
  private readonly d: Candidato[] = [];
  private static antes(x: Candidato, y: Candidato): boolean {
    return x.sim !== y.sim ? x.sim > y.sim : x.a !== y.a ? x.a < y.a : x.b < y.b;
  }
  push(sim: number, a: number, b: number): void {
    const d = this.d;
    d.push({ sim, a: Math.min(a, b), b: Math.max(a, b) });
    for (let i = d.length - 1; i > 0;) {
      const p = (i - 1) >> 1;
      if (!Monton.antes(d[i]!, d[p]!)) break;
      [d[i], d[p]] = [d[p]!, d[i]!];
      i = p;
    }
  }
  pop(): Candidato | undefined {
    const d = this.d;
    const top = d[0];
    const ultimo = d.pop();
    if (top && ultimo && d.length > 0) {
      d[0] = ultimo;
      for (let i = 0;;) {
        const l = 2 * i + 1;
        let m = i;
        if (l < d.length && Monton.antes(d[l]!, d[m]!)) m = l;
        if (l + 1 < d.length && Monton.antes(d[l + 1]!, d[m]!)) m = l + 1;
        if (m === i) break;
        [d[i], d[m]] = [d[m]!, d[i]!];
        i = m;
      }
    }
    return top;
  }
}

/** Average-linkage agglomeration over the sparse affinity graph; returns the roots of the forest it builds. */
function aglomerar(n: number, pesos: Pesos): Dendro[] {
  const vivos = new Map<number, Dendro>();
  const adj = new Map<number, Map<number, number>>();
  for (let i = 0; i < n; i++) {
    vivos.set(i, { id: i, hojas: [i], altura: Infinity, izq: null, der: null });
    adj.set(i, new Map());
  }
  const monton = new Monton();
  for (const [k, w] of pesos.aristas) {
    const [i, j] = pesos.extremos(k);
    adj.get(i)!.set(j, w);
    adj.get(j)!.set(i, w);
    monton.push(w, i, j);
  }
  let siguiente = n;
  for (let e = monton.pop(); e; e = monton.pop()) {
    const A = vivos.get(e.a);
    const B = vivos.get(e.b);
    if (!A || !B) continue;
    if (adj.get(e.a)!.get(e.b)! / (A.hojas.length * B.hojas.length) !== e.sim) continue;
    const id = siguiente++;
    const fusion: Dendro = { id, hojas: [...A.hojas, ...B.hojas], altura: e.sim, izq: A, der: B };
    const vecinos = new Map<number, number>();
    for (const origen of [e.a, e.b]) {
      for (const [c, wc] of adj.get(origen)!) if (c !== e.a && c !== e.b) vecinos.set(c, (vecinos.get(c) ?? 0) + wc);
    }
    for (const origen of [e.a, e.b]) {
      for (const c of adj.get(origen)!.keys()) adj.get(c)?.delete(origen);
      adj.delete(origen);
      vivos.delete(origen);
    }
    vivos.set(id, fusion);
    adj.set(id, vecinos);
    for (const [c, wc] of vecinos) {
      adj.get(c)!.set(id, wc);
      monton.push(wc / (fusion.hojas.length * vivos.get(c)!.hojas.length), id, c);
    }
  }
  return [...vivos.values()].sort((a, b) => a.id - b.id);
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
 * shared citation 0.6, shared context 0.4, text 0.3 x TF-IDF cosine (closest neighbours only).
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
  const porClave = (claves: (nodo: NodoGrafo) => readonly string[]): Map<string, number[]> => {
    const grupos = new Map<string, number[]>();
    ordenados.forEach((nodo, i) => {
      for (const c of new Set(claves(nodo))) { const g = grupos.get(c); if (g) g.push(i); else grupos.set(c, [i]); }
    });
    return grupos;
  };
  enlazarGrupos(pesos, porClave(nodo => nodo.citas), PESO_CITA);
  const contextos = extra.contextos;
  if (contextos) enlazarGrupos(pesos, porClave(nodo => contextos.get(nodo.id) ?? []), PESO_CONTEXTO);
  enlazarTexto(pesos, ordenados);

  const adyacencia: Map<number, number>[] = Array.from({ length: n }, () => new Map());
  for (const [k, w] of pesos.aristas) {
    const [i, j] = pesos.extremos(k);
    adyacencia[i]!.set(j, w);
    adyacencia[j]!.set(i, w);
  }

  const cortes = aglomerar(n, pesos).flatMap(r => cortar(r, UMBRAL_BASE));
  const grandes: Grande[] = cortes.filter(c => c.hojas.length >= tamanoMin).map(dendro => ({ dendro, extra: [] }));
  const pertenece = new Map<number, number>();
  grandes.forEach((g, gi) => { for (const h of g.dendro.hojas) pertenece.set(h, gi); });

  // A small group joins the big one it is most tied to; whatever has no tie goes to «Sin agrupar».
  const sueltos: number[] = [];
  for (const pequeno of cortes.filter(c => c.hojas.length < tamanoMin)) {
    const afinidad = new Map<number, number>();
    for (const h of pequeno.hojas) {
      for (const [v, w] of adyacencia[h]!) { const gi = pertenece.get(v); if (gi !== undefined) afinidad.set(gi, (afinidad.get(gi) ?? 0) + w); }
    }
    let mejor = -1;
    let mejorPeso = 0;
    for (const [gi, w] of [...afinidad].sort((a, b) => a[0] - b[0])) if (w > mejorPeso) { mejor = gi; mejorPeso = w; }
    if (mejor >= 0) grandes[mejor]!.extra.push(...pequeno.hojas);
    else sueltos.push(...pequeno.hojas);
  }

  /** The title of the member most tied to the rest of the group. */
  const nombreDe = (hojas: number[]): string => {
    const dentro = new Set(hojas);
    let mejor = -1;
    let mejorPeso = -1;
    for (const h of [...hojas].sort((a, b) => a - b)) {
      let peso = 0;
      for (const [v, w] of adyacencia[h]!) if (dentro.has(v)) peso += w;
      if (peso > mejorPeso) { mejor = h; mejorPeso = peso; }
    }
    const elegido = ordenados[mejor]!;
    return elegido.titulo.trim() || elegido.id;
  };

  const crear = (hojas: number[], dendro: Dendro, profundidad: number, nivel: number): Area => {
    const hijas: Area[] = [];
    if (profundidad + 1 < profundidadMax) {
      for (let u = nivel + 1; u <= NIVELES_UMBRAL && hijas.length === 0; u++) {
        const partes = cortar(dendro, UMBRAL_BASE * 2 ** u).filter(p => p.hojas.length >= tamanoMin);
        if (partes.length >= 2 || (partes.length === 1 && partes[0]!.hojas.length < dendro.hojas.length)) {
          for (const p of partes) hijas.push(crear(p.hojas, p, profundidad + 1, u));
        }
      }
    }
    hijas.sort((a, b) => porId(a.id, b.id));
    const miembros = hojas.map(h => ordenados[h]!.id).sort(porId);
    return { id: `area-${hash(miembros.join('|'))}`, nombre: nombreDe(hojas), profundidad, miembros, hijas };
  };

  const areas = grandes.map(g => crear([...g.dendro.hojas, ...g.extra], g.dendro, 0, 0));
  areas.sort((a, b) => porId(a.id, b.id));
  if (sueltos.length > 0) {
    areas.push({ id: SIN_AGRUPAR_ID, nombre: 'Sin agrupar', profundidad: 0, miembros: sueltos.map(h => ordenados[h]!.id).sort(porId), hijas: [] });
  }
  return areas;
}
