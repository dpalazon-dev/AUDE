export type UnitKind = 'concepto' | 'procedimiento' | 'argumento' | 'modelo';
export type UnitPolicy = 'recordar' | 'reconstruir' | 'ejecutar' | 'localizar';
export type UnitStatus = 'propuesta' | 'activa' | 'archivada';

export const UNIT_KINDS: readonly UnitKind[] = ['concepto', 'procedimiento', 'argumento', 'modelo'];
export const UNIT_POLICIES: readonly UnitPolicy[] = ['recordar', 'reconstruir', 'ejecutar', 'localizar'];
export const UNIT_STATUSES: readonly UnitStatus[] = ['propuesta', 'activa', 'archivada'];

export interface SourceRef { path: string; locator?: string }

export interface UnitOrigin {
  kind: 'sondeo' | 'manual' | 'tutor';
  chatId?: string;
  toolCallId?: string;
  strand?: string;
  /** Only for kind 'tutor': the plan the unit proposed for a lesson joins as a tema when the learner accepts it. */
  planId?: string;
  /** Only for kind 'tutor' with a planId: the tema of that plan, without a unit, the unit attaches to when the learner accepts it. */
  temaId?: string;
}

/** A capability the learner wants to be able to perform, not a single graph proposition. */
export interface StudyUnit {
  id: string;
  revision: number;
  createdAt: string;
  updatedAt: string;
  status: UnitStatus;
  title: string;
  capability: string;
  criterion: string;
  kind: UnitKind | null;
  policy: UnitPolicy | null;
  sources: SourceRef[];
  origin: UnitOrigin;
  notes: string;
  /** Space the unit belongs to; null when it belongs to none (records older than spaces read as null). */
  areaId: string | null;
  /** Capability and criterion the tutor suggested from a conversation about the unit; the learner accepts or discards it (it stays, with its estado). */
  sugerencia?: SugerenciaUnidad;
  /** Units the learner declared worth working on before this one (Requisito, ADR 0011). Absent when none. It informs and never blocks. */
  requiere?: string[];
  /** Units the tutor proposed to add to `requiere`; the learner accepts or discards it (it stays, with its estado). */
  sugerenciaRequisito?: SugerenciaRequisito;
}

export type EstadoSugerencia = 'pendiente' | 'aceptada' | 'descartada';
/** Se conserva con su estado tras decidirla, hasta que otra la sustituya: la superficie de `PropuestaDeCapacidad` se lee de ahí. */
export interface SugerenciaUnidad { capability: string; criterion: string; chatId: string; createdAt: string; estado: EstadoSugerencia }

/** Units to add to the unit's `requiere`; accepting it merges them with what the learner already declared. */
export interface SugerenciaRequisito { requiere: string[]; motivo: string; chatId: string; createdAt: string; estado: EstadoSugerencia }

export type PlanEstado = 'propuesto' | 'activo' | 'archivado';
export type TipoElemento = 'tema' | 'tarea' | 'hito';
export const PLAN_ESTADOS: readonly PlanEstado[] = ['propuesto', 'activo', 'archivado'];
export const TIPOS_ELEMENTO: readonly TipoElemento[] = ['tema', 'tarea', 'hito'];

/** One line of a plan. A tema is what to learn and becomes a unit when the learner works on it; a tarea is something to do;
 * a hito is a checkpoint, with an optional date that the regulator reads to shorten (never lengthen) the reviews of the units
 * of the temas before it; dates of reviews still come from the regulator. */
export interface ElementoPlan {
  id: string;
  tipo: TipoElemento;
  titulo: string;
  /** Marked by the learner; the cycle of a linked unit never marks it. */
  hecho: boolean;
  /** Only on a tema: the unit created when the learner chose to work on it. */
  unitId?: string;
  /** Only on a hito: local date YYYY-MM-DD. */
  fecha?: string;
}

/** A goal with a flat, ordered list of light elements. A space may have several. */
export interface StudyPlan {
  id: string;
  revision: number;
  createdAt: string;
  updatedAt: string;
  goal: string;
  /** A plan the tutor drafted stays `propuesto` until the learner accepts or discards it whole. */
  estado: PlanEstado;
  elementos: ElementoPlan[];
  origen: 'tutor' | 'manual';
  /** Conversation where the tutor drafted it. */
  chatId?: string;
  areaId: string | null;
  /** Last proposal applied to this plan; tells an already-applied proposal from a stale one. */
  lastAppliedProposalId?: string;
}

/** A subject the learner studies: everything he creates while it is active belongs to it. */
export interface StudyArea {
  id: string;
  revision: number;
  name: string;
  description: string;
  archived: boolean;
  createdAt: string;
  updatedAt: string;
}

/** Estudio's own settings, one record. `activeAreaId` null means «Todos». */
export interface StudyPreferences {
  id: 'estudio';
  revision: number;
  activeAreaId: string | null;
}

/** A change to the elements of a plan. `add` creates a new element; its id is given when it is applied. */
export type PlanOp =
  | { op: 'add'; tipo: TipoElemento; titulo: string; fecha?: string; index?: number }
  | { op: 'remove'; elementoId: string }
  | { op: 'move'; elementoId: string; index: number };

/** The learner's own edits, applied at once: the proposal ops plus editing an element in place. `fecha: null` clears it. */
export type CambioPlan =
  | PlanOp
  | { op: 'edit'; elementoId: string; titulo?: string; hecho?: boolean; fecha?: string | null };

export type ProposalStatus = 'pendiente' | 'aplicada' | 'rechazada' | 'obsoleta';

/** A change the tutor suggests for an active plan; only the learner's confirmation applies it. */
export interface PlanProposal {
  id: string;
  revision: number;
  planId: string;
  baseRevision: number;
  ops: PlanOp[];
  rationale: string;
  author: 'tutor' | 'estudiante';
  status: ProposalStatus;
  createdAt: string;
  decidedAt?: string;
}

export type StudyErrorCode = 'INVALID_INPUT' | 'NOT_FOUND' | 'CONFLICT' | 'CORRUPT_DATA' | 'INVALID_TRANSITION';

export class StudyError extends Error {
  readonly code: StudyErrorCode;
  constructor(code: StudyErrorCode, message: string) {
    super(message);
    this.name = 'StudyError';
    this.code = code;
  }
}

/** Why a model call gave nothing usable: the provider failed, the reply has no JSON object, or it does not fit the format. */
export type ModelReplyKind = 'provider' | 'no-json' | 'format';

/** A failed call to the model, with what the screen needs to explain it: the model that was asked and the reason.
 * `message` stays the whole text (`summary: detail`) for logs and for clients that show it as is. `excerpt` is the start
 * of the reply text, for the log. */
export class ModelReplyError extends StudyError {
  readonly summary: string;
  readonly detail: string;
  readonly model: string;
  readonly kind: ModelReplyKind;
  readonly excerpt: string;
  constructor(summary: string, detail: string, model: string, kind: ModelReplyKind, excerpt = '') {
    super('INVALID_INPUT', `${summary}: ${detail}`);
    this.name = 'ModelReplyError';
    this.summary = summary;
    this.detail = detail;
    this.model = model;
    this.kind = kind;
    this.excerpt = excerpt;
  }
}

const MODEL_REPLY_KINDS: readonly string[] = ['provider', 'no-json', 'format'];

/** Whether `error` is a ModelReplyError, by its shape rather than `instanceof`: the server bundler can load this module
 * more than once (the route and the code that throws get their own copies of the class), and then `instanceof` is false
 * for a real error. */
export function isModelReplyError(error: unknown): error is ModelReplyError {
  if (!(error instanceof Error) || error.name !== 'ModelReplyError') return false;
  const { summary, detail, model, kind } = error as Partial<Record<keyof ModelReplyError, unknown>>;
  return typeof summary === 'string' && typeof detail === 'string' && typeof model === 'string'
    && typeof kind === 'string' && MODEL_REPLY_KINDS.includes(kind);
}
