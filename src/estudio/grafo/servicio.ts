import type { StoredRecord } from '../kb/repo.ts';
import type { StudyStore } from '../study/store.ts';
import { agruparAreas, type Area } from './areas.ts';
import { contextosParaAreas } from './nacimiento.ts';
import { modeloGrafo, type AristaGrafo, type NodoGrafo } from './modelo.ts';

export type Peldano = 'capturado' | 'producido' | 'consolidado';
/** What the unit's practice says about an area; phase 1 reports none. */
export interface EvidenciaUnidad { unidadId: string; titulo: string; registrosAqui: number; etapa: string }
export interface AreaLectura extends Omit<Area, 'hijas'> {
  hijas: AreaLectura[];
  /** Counts the area's `miembros`, so it includes those of its sub-areas. */
  recuento: Record<Peldano, number>;
  unidades: EvidenciaUnidad[];
}
export interface LecturaGrafo { nodos: (NodoGrafo & { peldano: Peldano })[]; aristas: AristaGrafo[]; areas: AreaLectura[] }
export interface GrafoService { lectura(): LecturaGrafo; invalidate(): void }

/** Fuentes `original` de la base con su hash: lo que casa un documento incorporado con su fuente KBOL. */
export function fuentesOriginales(registros: readonly StoredRecord[]): { id: string; sha256: string }[] {
  return registros.flatMap(r => (r.header.type === 'fuente' && r.header.subtipo === 'original' && typeof r.header.id === 'string' && typeof r.header.sha256 === 'string'
    ? [{ id: r.header.id, sha256: r.header.sha256 }] : []));
}

export function createGrafoService(deps: { registros: () => StoredRecord[]; store: Pick<StudyStore, 'listUnits' | 'listDocuments' | 'listNacimientos'> }): GrafoService {
  let cache: LecturaGrafo | null = null;

  const lectura = (area: Area, peldanos: ReadonlyMap<string, Peldano>): AreaLectura => {
    const recuento: Record<Peldano, number> = { capturado: 0, producido: 0, consolidado: 0 };
    for (const id of area.miembros) recuento[peldanos.get(id) ?? 'capturado']++;
    return { ...area, hijas: area.hijas.map(h => lectura(h, peldanos)), recuento, unidades: [] };
  };

  return {
    lectura() {
      if (cache) return cache;
      const registros = deps.registros();
      const { nodos, aristas } = modeloGrafo(registros);
      // Un nacimiento de un id que no está en la base (un borrador descartado) no llega: solo se consultan los nodos.
      const contextos = contextosParaAreas(nodos, {
        nacimientos: new Map(deps.store.listNacimientos().map(n => [n.id, n])),
        fuentes: fuentesOriginales(registros), unidades: deps.store.listUnits(), documentos: deps.store.listDocuments(),
      });
      const peldanos = new Map(nodos.map(n => [n.id, 'capturado' as Peldano]));
      cache = {
        nodos: nodos.map(n => ({ ...n, peldano: 'capturado' })),
        aristas,
        areas: agruparAreas(nodos, aristas, { contextos }).map(a => lectura(a, peldanos)),
      };
      return cache;
    },
    invalidate() { cache = null; },
  };
}
