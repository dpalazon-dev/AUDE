import type { ContextoHerramientas, Herramientas } from './entorno.ts';
import type { StudyOperations } from './operations.ts';
import type { LecturasArmazon } from './armazon.ts';
import type { KbService } from './kb/service.ts';
import type { SearchResult } from './kb/search.ts';
import { StudyError } from './study/types.ts';
import { CIERRE_LINEA_MAX } from './study/hechos.ts';
import { repasoRelativo } from './calendar.ts';

type AgentTool = ReturnType<Herramientas['create']>[number];
type ToolResult = Awaited<ReturnType<AgentTool['execute']>>;

const ELEMENT_TYPE = { type: 'string', enum: ['tema', 'tarea', 'hito'], description: 'tema: something to learn; tarea: something to do (read chapter 3, solve exercise X); hito: a checkpoint or deadline.' };
const ELEMENT = {
  type: 'object',
  properties: {
    tipo: ELEMENT_TYPE,
    titulo: { type: 'string', minLength: 1, maxLength: 500, description: 'One short line, in Spanish.' },
    fecha: { type: 'string', description: 'Only on a hito, when the learner gave a date: YYYY-MM-DD.' },
  },
  required: ['tipo', 'titulo'],
  additionalProperties: false,
};
const PLAN_OP = {
  type: 'object',
  properties: {
    op: { type: 'string', enum: ['add', 'remove', 'move'] },
    tipo: ELEMENT_TYPE,
    titulo: { type: 'string', maxLength: 500, description: 'For add.' },
    fecha: { type: 'string', description: 'For add of a hito: YYYY-MM-DD.' },
    elementoId: { type: 'string', description: 'For remove and move.' },
    index: { type: 'integer', minimum: 0, description: 'Position (0-based); for add it is optional and defaults to the end.' },
  },
  required: ['op'],
  additionalProperties: false,
};

function ok(text: string, details: unknown): ToolResult {
  return { content: [{ type: 'text', text }], details };
}

function refused(error: unknown): ToolResult {
  if (error instanceof StudyError) return { content: [{ type: 'text', text: `Refused: ${error.message}` }], details: { ok: false, code: error.code }, isError: true } as ToolResult;
  throw error;
}

export function describeState(ops: StudyOperations, lecturas: Pick<LecturasArmazon, 'unidad' | 'hoy'>, filter: string | null = null): string {
  const plans = ops.plans(filter);
  const { units, proposals } = ops.state(filter);
  const byId = new Map(units.map(u => [u.id, u]));
  const linked = new Set(ops.plans(null).flatMap(p => p.elementos.flatMap(e => (e.unitId ? [e.unitId] : []))));
  // The learner's Requisito of a unit (never a block): what he declared worth working on first.
  const requires = (u: { requiere?: string[] }) => (u.requiere?.length ? `; requires first: ${u.requiere.map(r => `[${r}]${byId.has(r) ? ` ${byId.get(r)!.title}` : ''}`).join(', ')}` : '');
  // His graded attempts and the next review the regulator fixed, as the unit's own reading gives them (the unit study context reads the same).
  const hoy = lecturas.hoy();
  const practice = (u: { id: string }) => {
    const read = lecturas.unidad(u.id, null);
    const graded = read.intentos.filter(i => i.estado === 'graded' && i.fidelidad !== null);
    if (graded.length === 0) return '; no graded attempts yet';
    const last = graded[0]!;
    return `; graded attempts: ${graded.length} (last ${last.fecha.slice(0, 10)}, fidelity ${last.fidelidad}/3)${read.proximoRepaso ? `; next review: ${read.proximoRepaso} (${repasoRelativo(read.proximoRepaso, hoy)})` : ''}`;
  };
  const parts: string[] = [];
  if (plans.length === 0) parts.push('No study plan yet.');
  for (const plan of plans) {
    const lines = plan.elementos.map(e => {
      const u = e.unitId ? byId.get(e.unitId) : undefined;
      return `- [${e.id}] ${e.tipo}: ${e.titulo}${e.fecha ? ` (${e.fecha})` : ''}${e.hecho ? ' (done)' : ''}${u ? ` → unit [${u.id}] (${u.status})${u.capability ? `: ${u.capability}` : ''}${requires(u)}${practice(u)}` : ''}`;
    });
    parts.push(`Plan [${plan.id}] (${plan.estado === 'propuesto' ? 'proposed, awaiting the learner' : 'active'}) goal: ${plan.goal}\n${lines.length ? lines.join('\n') : '(no elements yet)'}`);
  }
  const loose = units.filter(u => u.status === 'activa' && !linked.has(u.id));
  if (loose.length) parts.push(`Units not in any plan:\n${loose.map(u => `- [${u.id}] ${u.title}${u.capability ? `: ${u.capability}` : ''}${requires(u)}${practice(u)}`).join('\n')}`);
  const open = proposals.filter(p => p.status === 'pendiente');
  if (open.length) {
    parts.push(`Pending plan changes awaiting the learner:\n${open.map(p => `- [${p.id}] on plan [${p.planId}]: ${p.ops.map(o => (o.op === 'add' ? `add ${o.tipo} "${o.titulo}"` : `${o.op} ${o.elementoId}`)).join(', ')}${p.rationale ? ` — ${p.rationale}` : ''}`).join('\n')}`);
  }
  return parts.join('\n\n');
}

/** What the tutor is told about the open entity class: the ones already in use (existing and pending), to reuse before inventing another. */
function claseEntidad(kb: KbService): string {
  const inUse = [...new Set(kb.entities().map(e => e.clase))];
  return `A free label for the kind of entity, in the learner's subject (lower case, no accents); omitted, it is concepto. Reuse a class already in use before inventing another. In use: ${inUse.length ? inUse.join(', ') : 'none yet'}.`;
}

/** Un texto de más de 500 caracteres se corta en vez de hacer fallar el cierre entero. */
const corto = (v: unknown) => (typeof v === 'string' ? v.slice(0, CIERRE_LINEA_MAX) : v);

/** Records a block closing (ADR 0004) on a unit; `unidad` is the unit the conversation was opened about. */
export interface CierreBloque {
  /** Devuelve la posición del hecho nuevo entre los de la unidad: con la unidad, el id de la superficie `CierreDeBloque`. */
  registrar(unitId: string, chatId: string, linea: { delta?: unknown; dudas?: unknown }): number;
  unidad(): string | null;
}

/** `area` is the conversation's space (or the active one): the plan the tutor reads and what it proposes belong to it. */
export function createStudyTools(ops: StudyOperations, lecturas: Pick<LecturasArmazon, 'unidad' | 'hoy'>, context: ContextoHerramientas, active: () => void, kb?: KbService, searchKb?: (input: unknown) => SearchResult,
  area: () => string | null = () => null, cierre?: CierreBloque): AgentTool[] {
  const guard = (signal?: AbortSignal) => { if (signal?.aborted) throw new Error('Cancelled'); active(); };
  const searchTools: AgentTool[] = searchKb ? [{
    name: 'estudio_buscar', label: 'Search study knowledge',
    description: "Search the learner's knowledge base (confirmed claims, entities, questions, syntheses) and the text of incorporated documents. Returns hits with their page locator, related records one hop away, and what was covered. Use it before teaching or proposing claims about a document. Matching is by exact words, not meaning, and sources may be in Spanish or English: put 3-8 key terms in Spanish and the same terms in English together in one `consulta`, keeping identifiers and proper names as they are.",
    parameters: { type: 'object', properties: { consulta: { type: 'string', maxLength: 1000 }, entidad: { type: 'string', description: 'Entity id to restrict to.' }, tipos: { type: 'array', items: { type: 'string' } }, k: { type: 'integer', minimum: 1, maximum: 20 } }, additionalProperties: false } as never,
    execute: async (_id, input, signal) => {
      guard(signal);
      try {
        const r = searchKb(input);
        const line = (h: SearchResult['hits'][number]) => `- [${h.id}] (${h.kind}${h.locator ? `, ${h.locator}` : ''}${h.via ? `, via ${h.via}` : ''}) ${h.title}: ${h.snippet}`;
        const parts = [r.vacio === 'base_vacia' ? 'The knowledge base and document index are empty.' : r.vacio === 'sin_coincidencias' ? 'No matches.' : r.vacio === 'consulta_vacia' ? 'The query has only stopwords; use content words.' : r.hits.map(line).join('\n')];
        if (r.relacionados.length) parts.push(`Related:\n${r.relacionados.map(line).join('\n')}`);
        parts.push(`Coverage: ${r.cobertura.registros} records, ${r.cobertura.secciones} source sections, ${r.cobertura.conversaciones} past conversations, ${r.cobertura.notas ?? 0} of his notebooks, ${r.cobertura.coincidencias} matches${r.cobertura.truncado ? ' (truncated)' : ''}${r.cobertura.documentosNoListos ? `, ${r.cobertura.documentosNoListos} sources not searchable yet` : ''}.`);
        return ok(parts.join('\n\n'), { ok: true, hits: r.hits.length });
      } catch (error) { return refused(error); }
    },
  }] : [];
  const kbTools: AgentTool[] = kb ? [{
    name: 'estudio_proponer_hecho', label: 'Propose a document claim',
    description: 'Propose a claim made by an incorporated document, with the literal quote and where it is: its physical page (a PDF, or a PowerPoint slide) or, in a text, Markdown, code, Word, spreadsheet or HTML file, its range of lines. Give `page` or `lines`, never both. The quote is verified there; the claim waits as a draft until the learner confirms it into the knowledge base.',
    parameters: {
      type: 'object',
      properties: {
        documentId: { type: 'string' },
        page: { type: 'integer', minimum: 1, description: 'Physical page of a PDF, or slide of a PowerPoint file.' },
        lines: {
          type: 'object', description: 'Range of lines of a document read by lines (a text, Markdown, code, Word, spreadsheet or HTML file), counted from 1, as the reader numbers them; `end` omitted means the single line `start`.',
          properties: { start: { type: 'integer', minimum: 1 }, end: { type: 'integer', minimum: 1 } }, required: ['start'], additionalProperties: false,
        },
        quote: { type: 'string', minLength: 1, maxLength: 2000, description: 'Exact text as it appears on that page or in those lines.' },
        afirmacion: { type: 'string', minLength: 1, maxLength: 4000, description: 'What the document claims, in Spanish, with its conditions.' },
        titulo: { type: 'string', maxLength: 300 },
        fecha: { type: 'string', description: 'Publication date of the document: YYYY, YYYY-MM or YYYY-MM-DD.' },
        sustituyeA: { type: 'array', maxItems: 20, items: { type: 'string' }, description: 'Only to replace a claim the learner already confirmed (read the wrong thing, or a better quote): the id of that confirmed claim. It stays as the previous one; the new claim waits as a draft like any other. Do not use it for sources that disagree.' },
        entidades: { type: 'array', maxItems: 20, description: 'Entities the claim is about. Give `id` to reuse a known entity, or `nombre` (an existing name or alias is reused; a new one needs `clase_entidad`, default concepto).', items: { type: 'object', properties: { id: { type: 'string' }, nombre: { type: 'string' }, clase_entidad: { type: 'string', maxLength: 100, description: claseEntidad(kb) }, alias: { type: 'array', items: { type: 'string' } } }, additionalProperties: false } },
      },
      required: ['documentId', 'quote', 'afirmacion'],
      additionalProperties: false,
    } as never,
    execute: async (_id, input, signal) => {
      guard(signal);
      try {
        const unidadId = cierre?.unidad();
        const draft = await kb.captureFact(input, 'tutor', { chatId: context.chatId, ...(unidadId ? { unidadId } : {}) });
        return ok(`Claim drafted (${draft.id}). It waits for the learner to confirm it.`, { ok: true, draftId: draft.id });
      } catch (error) { return refused(error); }
    },
  }] : [];
  // The unit of a lesson (one per conversation): only the teacher proposes it, and only while the conversation has none (checked again on execute).
  const unitTool: AgentTool[] = cierre && context.agent === 'teacher' && cierre.unidad() == null ? [{
    name: 'estudio_proponer_unidad', label: 'Propose the unit of this lesson',
    description: 'Propose the study unit this lesson works on: a title, the capability (what he should be able to do) and the criterion (observable performance that would show it, after an interval and without help). Call it once, in the turn where you present the plan map, only in a conversation that has no unit yet. The unit is added to an active plan: pass planId when he has more than one (estudio_estado lists them). If the plan already has the tema this unit works on (for example one you just added with estudio_cambiar_plan), pass its id as temaId so the unit attaches to it instead of adding a new tema. It stays proposed until the learner accepts or discards it; accepting ties this conversation to the unit, so the block closing and his practice land on it.',
    parameters: {
      type: 'object',
      properties: {
        title: { type: 'string', minLength: 1, maxLength: 500, description: 'Short name of the unit, in Spanish.' },
        capability: { type: 'string', minLength: 1, maxLength: 4000, description: 'E.g. "explain why the derivative is a limit".' },
        criterion: { type: 'string', minLength: 1, maxLength: 4000 },
        planId: { type: 'string', description: 'The active plan the unit is added to as a tema; needed when the space has more than one.' },
        temaId: { type: 'string', description: 'The id of an existing tema of that plan, without a unit, that this unit works on (estudio_estado lists them). Omit it to add the unit as a new tema.' },
      },
      required: ['title', 'capability', 'criterion'],
      additionalProperties: false,
    } as never,
    execute: async (toolCallId: string, input: unknown, signal?: AbortSignal) => {
      guard(signal);
      if (cierre.unidad() != null) return refused(new StudyError('INVALID_INPUT', 'This conversation already has a unit'));
      try {
        const { unit, plan } = ops.proposeUnit(input, { chatId: context.chatId, toolCallId }, area());
        return ok(`Proposed unit [${unit.id}] "${unit.title}"${plan ? ` for plan "${plan.goal}"` : ''}. It waits for the learner to accept or discard it.`, { ok: true, unitId: unit.id });
      } catch (error) { return refused(error); }
    },
  } as AgentTool] : [];
  return [
    {
      name: 'estudio_estado', label: 'Study plan',
      description: "Read the learner's study plans in this space (proposed and active, each with its elements and the units linked to its temas), units not in any plan and pending plan changes. For each unit it also gives his graded attempts and the next review the regulator fixed.",
      parameters: { type: 'object', properties: {}, additionalProperties: false } as never,
      execute: async (_id, _input, signal) => { guard(signal); return ok(describeState(ops, lecturas, area()), { chatId: context.chatId }); },
    },
    {
      name: 'estudio_proponer_plan', label: 'Propose study plan',
      description: 'Propose a whole new study plan in one call: a goal and a short flat list of elements (temas to learn, tareas to do, hitos as checkpoints). It stays proposed until the learner accepts or discards it. It creates no study units: the learner turns a tema into a unit when he decides to work on it. When the space already has an active plan with no elements, fill that plan with estudio_cambiar_plan instead: this tool refuses.',
      parameters: {
        type: 'object',
        properties: {
          goal: { type: 'string', minLength: 1, maxLength: 4000, description: 'What the learner wants to achieve, in his words where possible.' },
          elementos: { type: 'array', minItems: 1, maxItems: 100, items: ELEMENT },
        },
        required: ['goal', 'elementos'],
        additionalProperties: false,
      } as never,
      execute: async (_id, input, signal) => {
        guard(signal);
        try {
          const plan = ops.proposePlan(input, context.chatId, area());
          return ok(`Proposed plan [${plan.id}] with ${plan.elementos.length} elements. The learner will accept or discard it.`, { ok: true, planId: plan.id });
        } catch (error) { return refused(error); }
      },
    },
    {
      name: 'estudio_cambiar_plan', label: 'Propose plan change',
      description: 'Propose adding, removing or reordering elements of an active study plan. Nothing changes until the learner applies the proposal.',
      parameters: {
        type: 'object',
        properties: {
          planId: { type: 'string' },
          ops: { type: 'array', minItems: 1, maxItems: 100, items: PLAN_OP },
          rationale: { type: 'string', maxLength: 4000 },
        },
        required: ['planId', 'ops', 'rationale'],
        additionalProperties: false,
      } as never,
      execute: async (_id, input, signal) => {
        guard(signal);
        try {
          const proposal = ops.proposePlanChange(input);
          return ok(`Proposal [${proposal.id}] recorded for plan [${proposal.planId}]. It waits for the learner.`, { ok: true, proposalId: proposal.id });
        } catch (error) { return refused(error); }
      },
    },
    ...kbTools,
    ...searchTools,
    ...(cierre ? [{
      name: 'estudio_proponer_capacidad', label: 'Suggest capability and criterion',
      description: "Suggest the capability (what the learner should be able to do) and the criterion (observable performance that would show it, after an interval and without help) of a study unit. It waits on the unit until the learner accepts or discards it; a new suggestion replaces the previous one. Without unitId it applies to the unit this conversation was opened about.",
      parameters: {
        type: 'object',
        properties: {
          capability: { type: 'string', minLength: 1, maxLength: 4000, description: 'E.g. "explain why the derivative is a limit".' },
          criterion: { type: 'string', minLength: 1, maxLength: 4000 },
          unitId: { type: 'string' },
        },
        required: ['capability', 'criterion'],
        additionalProperties: false,
      } as never,
      execute: async (_id: string, input: unknown, signal?: AbortSignal) => {
        guard(signal);
        const { unitId: given, ...rest } = (input ?? {}) as { unitId?: unknown };
        const unitId = given ?? cierre.unidad();
        if (typeof unitId !== 'string') return refused(new StudyError('INVALID_INPUT', 'This conversation is not about a unit: give its unitId'));
        try {
          ops.suggestCapability(unitId, rest, context.chatId);
          return ok('Suggestion recorded on the unit. The learner will accept or discard it.', { ok: true, unitId });
        } catch (error) { return refused(error); }
      },
    } as AgentTool, {
      name: 'estudio_proponer_requisito', label: 'Suggest a prerequisite unit',
      description: "Suggest study units that are worth working on before this one (its Requisito), by unit id as estudio_estado lists them. It only informs: it never blocks anything and the learner decides when to work on what. It waits on the unit until the learner accepts or discards it; accepting adds the units to the ones he already declared. A new suggestion replaces the previous one. A suggestion that would make a unit require itself, even through other units, is refused. Without unitId it applies to the unit of this conversation.",
      parameters: {
        type: 'object',
        properties: {
          requiere: { type: 'array', minItems: 1, maxItems: 20, items: { type: 'string' }, description: 'Ids of the units that are worth working on first.' },
          motivo: { type: 'string', maxLength: 4000, description: 'Why, in Spanish and in a sentence.' },
          unitId: { type: 'string' },
        },
        required: ['requiere'],
        additionalProperties: false,
      } as never,
      execute: async (_id: string, input: unknown, signal?: AbortSignal) => {
        guard(signal);
        const { unitId: given, ...rest } = (input ?? {}) as { unitId?: unknown };
        const unitId = given ?? cierre.unidad();
        if (typeof unitId !== 'string') return refused(new StudyError('INVALID_INPUT', 'This conversation is not about a unit: give its unitId'));
        try {
          ops.suggestRequisito(unitId, rest, context.chatId);
          return ok('Suggestion recorded on the unit. The learner will accept or discard it.', { ok: true, unitId });
        } catch (error) { return refused(error); }
      },
    } as AgentTool, {
      name: 'estudio_cerrar_bloque', label: 'Record block closing',
      description: "Record on a study unit that a work block was closed: his reconstruction without looking, your contrast, his repair and his line of change (Δ) and doubts (?). Pass his line of change (delta) and his open doubts (dudas) as he said them; never invent them. Call it once, after he gave that line. Without unitId it records it on the unit this conversation was opened about.",
      parameters: {
        type: 'object',
        properties: {
          unitId: { type: 'string' },
          delta: { type: 'string', description: 'What changed in his understanding, in his words (at most 500 characters; more is cut).' },
          dudas: { type: 'string', description: 'The doubts still open, in his words (at most 500 characters; more is cut).' },
        },
        additionalProperties: false,
      } as never,
      execute: async (_id: string, input: unknown, signal?: AbortSignal) => {
        guard(signal);
        const { unitId: given, delta, dudas } = (input ?? {}) as { unitId?: unknown; delta?: unknown; dudas?: unknown };
        const unitId = given ?? cierre.unidad();
        if (typeof unitId !== 'string') return refused(new StudyError('INVALID_INPUT', 'This conversation is not about a unit: give its unitId'));
        try {
          const n = cierre.registrar(unitId, context.chatId, { delta: corto(delta), dudas: corto(dudas) });
          return ok('Block closing recorded on the unit.', { ok: true, unitId, cierreId: `${unitId}:${n}` });
        } catch (error) { return refused(error); }
      },
    } as AgentTool] : []),
    ...unitTool,
  ];
}
