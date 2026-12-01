import { accessFromCue, regulate } from '../practice/policy.ts';
import { unitStage } from '../practice/stage.ts';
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
  /** La nota propia de David; null donde no hay valoración. */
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

/** Un intento valorado como prueba; el éxito es el criterio del regulador: acceso sin pistas y fidelidad 3. */
function pruebaDeIntento(a: PracticeAttempt, sobreAnterior: boolean): Prueba {
  const nota = a.grades.at(-1)!.fidelity;
  const notaModelo = a.judgments.at(-1)?.fidelity ?? null;
  const pista = a.cueLevelAtFreeze;
  return {
    fecha: a.frozenAt ?? a.openedAt, tipo: 'intento', attemptId: a.id, unidadId: a.unitId, nota, notaModelo, pista,
    exito: pista !== null && accessFromCue(pista) === 3 && nota === 3,
    discrepancia: Math.abs(nota - (notaModelo ?? nota)) >= 2, sobreAnterior,
  };
}

/** Capturado es estar en la base; producido, una prueba propia con nota 2 o más; consolidado, que el regulador deje
 * una unidad en el paso 1 o más con los intentos de este registro. */
export function peldanoRegistro(recordId: string, deps: DepsRegistro): { peldano: Peldano; pruebas: Prueba[] } {
  const registrosDe = new Map(deps.tareas.map(t => [t.id, t.registros ?? []]));
  const propios: PracticeAttempt[] = [];
  const pruebas: Prueba[] = [];
  for (const a of deps.intentos.filter(valorado)) {
    const registros = registrosDe.get(a.taskId) ?? [];
    if (registros.includes(recordId)) { propios.push(a); pruebas.push(pruebaDeIntento(a, false)); }
    else if (registros.some(r => deps.anteriores.includes(r))) pruebas.push(pruebaDeIntento(a, true));
  }
  pruebas.sort(porFecha);

  const consolidado = deps.unidades.some(u => u.policy !== 'localizar'
    && regulate({ ...u, status: 'activa' }, propios.filter(a => a.unitId === u.id), deps.exposiciones(u.id), deps.now, deps.timeZone).step >= 1);
  const producido = pruebas.some(p => !p.sobreAnterior && p.nota !== null && p.nota >= 2);
  return { peldano: consolidado ? 'consolidado' : producido ? 'producido' : 'capturado', pruebas };
}

/** Toda la evidencia de una unidad, con o sin registros declarados, y la etapa que el regulador le da. */
export function evidenciaUnidad(unidadId: string, deps: DepsUnidad): { etapa: string; pruebas: Prueba[] } {
  const unidad = deps.unidades.find(u => u.id === unidadId);
  if (!unidad) throw new Error(`Unknown unit ${unidadId}`);
  const intentos = deps.intentos.filter(a => a.unitId === unidadId);
  const regulacion = regulate({ ...unidad, status: 'activa' }, intentos, deps.exposiciones(unidadId), deps.now, deps.timeZone);
  const hechos = deps.hechos.flatMap((h): Prueba[] => h.tipo === 'fuente-trabajada' ? [] : [{
    fecha: h.fecha, tipo: h.tipo === 'volcado' ? 'volcado' : 'reconstruccion', unidadId, nota: null, notaModelo: null, pista: null,
    exito: false, discrepancia: false, sobreAnterior: false,
  }]);
  const pruebas = [...intentos.filter(valorado).map(a => pruebaDeIntento(a, false)), ...hechos].sort(porFecha);
  return { etapa: unitStage(regulacion, intentos.filter(valorado).length).label, pruebas };
}
