import type { StoredRecord } from '../kb/repo.ts';
import { agruparAreas, type Area } from './areas.ts';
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

export function createGrafoService(deps: { registros: () => StoredRecord[] }): GrafoService {
  let cache: LecturaGrafo | null = null;

  const lectura = (area: Area, peldanos: ReadonlyMap<string, Peldano>): AreaLectura => {
    const recuento: Record<Peldano, number> = { capturado: 0, producido: 0, consolidado: 0 };
    for (const id of area.miembros) recuento[peldanos.get(id) ?? 'capturado']++;
    return { ...area, hijas: area.hijas.map(h => lectura(h, peldanos)), recuento, unidades: [] };
  };

  return {
    lectura() {
      if (cache) return cache;
      const { nodos, aristas } = modeloGrafo(deps.registros());
      const peldanos = new Map(nodos.map(n => [n.id, 'capturado' as Peldano]));
      cache = {
        nodos: nodos.map(n => ({ ...n, peldano: 'capturado' })),
        aristas,
        areas: agruparAreas(nodos, aristas).map(a => lectura(a, peldanos)),
      };
      return cache;
    },
    invalidate() { cache = null; },
  };
}
