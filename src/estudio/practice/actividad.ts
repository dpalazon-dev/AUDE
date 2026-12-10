import { localDate } from '../calendar.ts';
import { isEligible } from './policy.ts';
import { SOURCE_OPENED, TASK_KINDS, type PracticeAttempt, type TaskKind } from './types.ts';

/** How many finished attempts a unit has of each kind of task, in the order of `TASK_KINDS`. It describes activity: a
 * kind with none is not a gap, only a kind not practised yet. Nothing is stored: it is read from the attempts. */
export interface TaskCoverage { tarea: TaskKind; intentos: number }

/** The help one finished attempt had, as it was recorded: hints asked, whether the source was opened, and whether the
 * learner had been exposed to the unit in the 24 hours before opening it (which makes it practice, not evidence). */
export interface HelpRecord {
  attemptId: string;
  /** Local date (`YYYY-MM-DD`) the attempt was frozen. */
  dia: string;
  tarea: TaskKind;
  /** Hints asked before freezing; null when the source was opened, because the ladder does not say how many came before. */
  pistas: number | null;
  fuenteAbierta: boolean;
  trasExposicion: boolean;
}

/** A finished attempt is one the learner answered and froze (frozen or graded); an open or abandoned one is not practice yet. */
const finished = (a: PracticeAttempt) => (a.status === 'frozen' || a.status === 'graded') && a.frozenAt !== null;

export function taskCoverage(attempts: readonly PracticeAttempt[]): TaskCoverage[] {
  const done = attempts.filter(finished);
  return TASK_KINDS.map(tarea => ({ tarea, intentos: done.filter(a => a.taskKind === tarea).length }));
}

/** One record per finished attempt, from the most recent to the oldest. */
export function helpRecords(attempts: readonly PracticeAttempt[], exposures: readonly string[], timeZone: string): HelpRecord[] {
  return attempts.filter(finished)
    .sort((a, b) => b.frozenAt!.localeCompare(a.frozenAt!) || b.id.localeCompare(a.id))
    .map(a => {
      const level = a.cueLevelAtFreeze ?? a.cueLevel;
      const fuenteAbierta = level >= SOURCE_OPENED;
      return {
        attemptId: a.id, dia: localDate(a.frozenAt!, timeZone), tarea: a.taskKind,
        pistas: fuenteAbierta ? null : level, fuenteAbierta, trasExposicion: !isEligible(a, exposures),
      };
    });
}
