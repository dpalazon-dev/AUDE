import { StudyError, type StudyUnit } from './types.ts';

/** The Requisito of a unit is a plain edge list between units; an order that loops back on itself means nothing. This is
 * the whole check (ADR 0011, spec E-32): a walk over the edges in TypeScript, no semantic tooling. */

/** The chain of unit ids that would close a cycle if `unitId` required `requiere`, from the first required unit that
 * leads back to `unitId` (a unit requiring itself is the chain `[unitId]`); null when the edges are acyclic. */
export function cadenaDelCiclo(unitId: string, requiere: readonly string[], units: readonly StudyUnit[]): string[] | null {
  const edges = new Map(units.map(u => [u.id, u.requiere ?? []]));
  const visited = new Set<string>();
  const walk = (id: string, via: string[]): string[] | null => {
    if (id === unitId) return via;
    if (visited.has(id)) return null;
    visited.add(id);
    for (const next of edges.get(id) ?? []) {
      const found = walk(next, [...via, next]);
      if (found) return found;
    }
    return null;
  };
  for (const first of requiere) {
    const found = walk(first, [first]);
    if (found) return found;
  }
  return null;
}

/** The new Requisito of a unit, or a refusal in words for the learner: every id is another existing unit, none repeats
 * and none closes a cycle. An empty list clears it. */
export function comprobarRequisito(unitId: string, requiere: readonly string[], units: readonly StudyUnit[]): string[] {
  const byId = new Map(units.map(u => [u.id, u]));
  const titulo = (id: string) => `«${byId.get(id)?.title ?? id}»`;
  if (new Set(requiere).size !== requiere.length) throw new StudyError('INVALID_INPUT', 'Una unidad no se repite en el Requisito');
  for (const id of requiere) {
    if (id === unitId) throw new StudyError('INVALID_INPUT', `${titulo(id)} no puede ser requisito de sí misma`);
    if (!byId.has(id)) throw new StudyError('NOT_FOUND', `La unidad ${id} no existe`);
  }
  const cadena = cadenaDelCiclo(unitId, requiere, units);
  if (cadena) {
    throw new StudyError('INVALID_INPUT', `Ese requisito cerraría un ciclo: ${[unitId, ...cadena].map(titulo).join(' requiere ')}`);
  }
  return [...requiere];
}
