import { addDays } from '../assessment/calendar.ts';
import { INTERVALS, regulate, type TraceEntry } from '../practice/policy.ts';
import { unitStage, type UnitStage } from '../practice/stage.ts';
import type { PracticeAttempt, PracticeTask } from '../practice/types.ts';
import type { HechoCiclo } from '../study/hechos.ts';
import type { StudyUnit } from '../study/types.ts';
import type { Peldano } from './servicio.ts';

/** Una constancia de evidencia: un intento de práctica, una reconstrucción al cerrar un bloque o un volcado. */
export interface Prueba {
  fecha: string;
  tipo: 'intento' | 'reconstruccion' | 'volcado';
  attemptId?: string;
  unidadId: string;
  /** La nota propia de quien estudia; null donde no hay valoración. */
  nota: number | null;
  /** La nota del modelo, cuando juzgó. */
  notaModelo: number | null;
  pista: number | null;
  exito: boolean;
  discrepancia: boolean;
  /** La prueba es sobre una versión anterior del registro: se enseña, pero no cuenta para el peldaño. */
  sobreAnterior: boolean;
}

export interface DepsEvidencia {
  tareas: readonly PracticeTask[];
  intentos: readonly PracticeAttempt[];
  unidades: readonly StudyUnit[];
  exposiciones: (unitId: string) => readonly string[];
  now: string;
  timeZone: string;
}
export interface DepsRegistro extends DepsEvidencia { anteriores: readonly string[] }
/** Los hechos del ciclo de la unidad: de ellos salen las reconstrucciones y los volcados. */
export interface DepsUnidad extends DepsEvidencia { hechos: readonly HechoCiclo[] }

const valorado = (a: PracticeAttempt) => a.status === 'graded' && a.grades.length > 0;
const porFecha = (a: Prueba, b: Prueba) => a.fecha.localeCompare(b.fecha);

/** Replays the unit's attempts as an active unit, so archived evidence still counts, and reads what the regulator
 * traced: the attempts that were a success and eligible, and how many of those are spaced. A success counts when it
 * falls at least INTERVALS[0] days after the last counted one; an eligible failure with low access (the regulator's
 * step -1) starts the count over; any other attempt leaves it as it is. */
function contar(unidad: StudyUnit, intentos: readonly PracticeAttempt[], deps: DepsEvidencia): { espaciados: number; exitos: ReadonlySet<string> } {
  const trace: TraceEntry[] = [];
  regulate({ ...unidad, status: 'activa' }, intentos, deps.exposiciones(unidad.id), deps.now, deps.timeZone, trace);
  let espaciados = 0;
  let ultimo: string | null = null;
  for (const t of trace) {
    if (!t.eligible) continue;
    if (t.success) {
      if (ultimo === null || addDays(ultimo, INTERVALS[0]) <= t.day) { espaciados++; ultimo = t.day; }
    } else if (t.access <= 1) { espaciados = 0; ultimo = null; }
  }
  return { espaciados, exitos: new Set(trace.filter(t => t.success && t.eligible).map(t => t.attemptId)) };
}

/** Un intento valorado como prueba. `exito` es lo que el regulador cuenta como éxito elegible; un intento que no traza
 * (unidad desconocida, política localizar, sin congelar) o que es sobre una versión anterior no es éxito. */
function pruebaDeIntento(a: PracticeAttempt, sobreAnterior: boolean, exitos: ReadonlySet<string>): Prueba {
  const nota = a.grades.at(-1)!.fidelity;
  const notaModelo = a.judgments.at(-1)?.fidelity ?? null;
  return {
    fecha: a.frozenAt ?? a.openedAt, tipo: 'intento', attemptId: a.id, unidadId: a.unitId, nota, notaModelo, pista: a.cueLevelAtFreeze,
    exito: !sobreAnterior && exitos.has(a.id),
    discrepancia: Math.abs(nota - (notaModelo ?? nota)) >= 2, sobreAnterior,
  };
}

/** Capturado es estar en la base; producido, una prueba propia con nota 2 o más; consolidado, dos éxitos elegibles del
 * regulador, separados por INTERVALS[0] días o más, en una misma unidad con los intentos de este registro. Los intentos de una unidad que ya no existe cuentan
 * para producido, no para consolidado: no hay unidad sobre la que regular. */
export function peldanoRegistro(recordId: string, deps: DepsRegistro): { peldano: Peldano; pruebas: Prueba[] } {
  const registrosDe = new Map(deps.tareas.map(t => [t.id, t.registros ?? []]));
  const propios: PracticeAttempt[] = [];
  const anteriores: PracticeAttempt[] = [];
  for (const a of deps.intentos.filter(valorado)) {
    const registros = registrosDe.get(a.taskId) ?? [];
    if (registros.includes(recordId)) propios.push(a);
    else if (registros.some(r => deps.anteriores.includes(r))) anteriores.push(a);
  }
  const conteos = deps.unidades.map(u => contar(u, propios.filter(a => a.unitId === u.id), deps));
  const exitos = new Set(conteos.flatMap(c => [...c.exitos]));
  const pruebas = [...propios.map(a => pruebaDeIntento(a, false, exitos)), ...anteriores.map(a => pruebaDeIntento(a, true, exitos))].sort(porFecha);
  const consolidado = conteos.some(c => c.espaciados >= 2);
  const producido = pruebas.some(p => !p.sobreAnterior && p.nota !== null && p.nota >= 2);
  return { peldano: consolidado ? 'consolidado' : producido ? 'producido' : 'capturado', pruebas };
}

/** Toda la evidencia de una unidad, con o sin registros declarados. La etapa describe la unidad tal cual está (una
 * archivada no tiene repaso); la evidencia cuenta como si estuviera activa. `hechos` son solo los de esta unidad. */
export function evidenciaUnidad(unidadId: string, deps: DepsUnidad): { etapa: UnitStage; pruebas: Prueba[] } {
  const unidad = deps.unidades.find(u => u.id === unidadId);
  if (!unidad) throw new Error(`Unknown unit ${unidadId}`);
  const intentos = deps.intentos.filter(a => a.unitId === unidadId);
  const valorados = intentos.filter(valorado);
  const { exitos } = contar(unidad, intentos, deps);
  const etapa = unitStage(regulate(unidad, intentos, deps.exposiciones(unidadId), deps.now, deps.timeZone), valorados.length);
  const hechos = deps.hechos.flatMap((h): Prueba[] => h.tipo === 'fuente-trabajada' ? [] : [{
    fecha: h.fecha, tipo: h.tipo === 'volcado' ? 'volcado' : 'reconstruccion', unidadId, nota: null, notaModelo: null, pista: null,
    exito: false, discrepancia: false, sobreAnterior: false,
  }]);
  return { etapa, pruebas: [...valorados.map(a => pruebaDeIntento(a, false, exitos)), ...hechos].sort(porFecha) };
}
