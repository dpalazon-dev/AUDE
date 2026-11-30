import type { KbRepo, StoredRecord } from './repo.ts';

const ENLACES = ['basada_en', 'afecta_a', 'dependencias', 'derivada_de'] as const;
const lista = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
const sinAncla = (ref: string) => { const i = ref.indexOf('#'); return i < 0 ? ref : ref.slice(0, i); };

/** Lectura de la base KBOL con lo que las vistas piden una y otra vez: el registro por id y quién apunta a quién. */
export interface KbCache {
  list(): StoredRecord[];
  get(id: string): StoredRecord | null;
  /** Ids de los registros que apuntan a `id` por `basada_en`, `afecta_a`, `dependencias` o `derivada_de`, sin anclas. */
  inbound(id: string): string[];
  /** Descarta lo leído: tras cualquier escritura en la base. */
  invalidate(): void;
}

export function createKbCache(repo: Pick<KbRepo, 'list'>): KbCache {
  let datos: { registros: StoredRecord[]; porId: Map<string, StoredRecord>; entrantes: Map<string, string[]> } | null = null;

  function cargar() {
    if (datos) return datos;
    // Si `list()` falla no se guarda nada: la siguiente petición vuelve a leer.
    const registros = repo.list();
    const porId = new Map<string, StoredRecord>();
    const entrantes = new Map<string, string[]>();
    for (const r of registros) {
      const id = r.header.id;
      if (typeof id !== 'string') continue;
      if (!porId.has(id)) porId.set(id, r);
      const destinos = new Set(ENLACES.flatMap(k => lista(r.header[k]).map(sinAncla)));
      for (const destino of destinos) {
        const origenes = entrantes.get(destino);
        if (origenes) origenes.push(id); else entrantes.set(destino, [id]);
      }
    }
    datos = { registros, porId, entrantes };
    return datos;
  }

  return {
    list: () => cargar().registros,
    get: id => cargar().porId.get(id) ?? null,
    inbound: id => [...(cargar().entrantes.get(id) ?? [])],
    invalidate: () => { datos = null; },
  };
}
