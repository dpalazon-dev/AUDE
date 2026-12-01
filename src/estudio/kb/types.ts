/** KBOL records as kbol/schema.py (KBOL 0.13, public) accepts them in proposal mode: exactly these fields, nothing else. */
export interface KbSource {
  id: string;
  resource: string;
  representation_id?: string;
  hash?: string;
  anchor?: string;
  context?: string;
}

interface Common {
  id: string;
  class: 'record';
  title: string;
  description: string;
  scope: string;
  author: string;
  events: [];
  sources: KbSource[];
}

/** One criterion of a derived source's `quality`: what was measured, how it came out and what it does not cover. */
export interface Evaluation { method: string; result: 'conforming' | 'partial' | 'non_conforming'; limits: string }

export interface KbSourceOriginal extends Common {
  type: 'source';
  state: 'registered';
  subtype: 'original';
  origin: string;
  location: string;
  format: string;
  sha256: string;
  access: string;
}

export interface KbSourceDerived extends Common {
  type: 'source';
  state: 'registered';
  subtype: 'derived';
  location: string;
  format: string;
  sha256: string;
  access: string;
  derived_from: string[];
  processor: string;
  processor_version: string;
  configuration_ref: string;
  processed_at: string;
  processing: 'processed';
  quality: Record<string, Evaluation | 'not_evaluated'>;
}

export interface KbFact extends Common {
  type: 'fact';
  state: 'proposed';
  claim: string;
  evidence_class: 'declared' | 'observed' | 'computed' | 'modeled' | 'predicted' | 'assumed';
  precision: 'instant' | 'day' | 'month' | 'year';
  date: string;
  based_on: string[];
  affects?: string[];
}

export interface KbEntity extends Common {
  type: 'entity';
  state: 'proposed';
  name: string;
  aliases: string[];
  entity_class: string;
}

export interface KbQuestion extends Common {
  type: 'question';
  state: 'open';
  subtype: 'unknown' | 'discrepancy';
  owner: string;
  closing_condition: string;
  based_on?: string[];
  affects?: string[];
}

export interface KbSynthesis extends Common {
  type: 'synthesis';
  state: 'draft';
  dependencies: string[];
  /** The app never writes evaluations: the field is required by KBOL and stays empty. */
  evaluations: [];
}

export interface KbPerson extends Common {
  type: 'person';
  state: 'proposed';
  nature: 'human';
  identity_ref: string;
  holds: { role: string; from: string }[];
}

export interface KbRole extends Common {
  type: 'role';
  state: 'proposed';
  scopes: string[];
  capabilities: string[];
  approval_rule: 'one';
}

export type KbSourceRecord = KbSourceOriginal | KbSourceDerived;
export type KbRecord = KbSourceRecord | KbFact | KbEntity | KbQuestion | KbSynthesis | KbPerson | KbRole;

export const ENTITY_CLASSES = ['tarea', 'metodo', 'dataset', 'metrica', 'concepto', 'familia_modelo'] as const;
export type EntityClass = typeof ENTITY_CLASSES[number];

export const PREFIX: Record<KbRecord['type'], string> = {
  source: 'SRC', fact: 'FACT', entity: 'ENT', question: 'Q', synthesis: 'SYN', person: 'PER', role: 'ROLE',
};

/** Folders under `kb/` are free in KBOL; the app keeps its own names. */
export const FOLDER: Record<KbRecord['type'], string> = {
  source: 'fuentes', fact: 'hechos', entity: 'entidades', question: 'preguntas', synthesis: 'sintesis', person: 'personas', role: 'personas',
};

/** The app's own name for each record type (search kinds, graph nodes, the tutor's tools): what crosses into the interface. */
export const TIPO_APP: Record<KbRecord['type'], string> = {
  source: 'fuente', fact: 'hecho', entity: 'entidad', question: 'pregunta', synthesis: 'sintesis', person: 'persona', role: 'rol',
};

/** The app's name for a record's `type` as read from a header; an unknown type is shown as KBOL wrote it. */
export const tipoApp = (type: unknown): string => (typeof type === 'string' && Object.hasOwn(TIPO_APP, type) ? TIPO_APP[type as KbRecord['type']] : String(type));
