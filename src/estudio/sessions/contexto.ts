import type { LecturasArmazon, EstadoGrupo } from '../armazon.ts';
import { formatLinesLocator, placeOf } from '../documents/lineas.ts';
import { repasoRelativo } from '../calendar.ts';
import { fields, id, text } from '../study/schema.ts';
import type { StudyStore } from '../study/store.ts';
import { describirOp } from '../study/proposals.ts';
import { StudyError } from '../study/types.ts';
import { noteState } from '../notebooks/types.ts';
import type { Recomendaciones } from '../recomendaciones/service.ts';
import type { Origen } from './types.ts';

/** Conversaciones con contexto (ADR 0003): «Estudiar con el tutor», «Preguntar al tutor» por un pasaje y «Discutir»
 * un intento abren una conversación nueva cuyo primer mensaje lleva ese contexto. El núcleo crea la conversación y
 * escribe el mensaje; aquí se compone su texto y se registra la conversación en su espacio y con su unidad. */

export type TipoContexto = Exclude<Origen, 'libre'> | 'recomendacion';

/** Lo que el núcleo escribe como mensaje de contexto: `content` lo lee el modelo; `details`, la tarjeta del chat. */
export interface ContextoConversacion {
  content: string;
  details: {
    tipo: TipoContexto; titulo: string; lineas: string[]; unidadId: string | null;
    /** Solo un pasaje del lector: qué quiere quien estudia del tutor, la nota sobre la que preguntó y lo que falta. */
    intencion?: Intencion; nota?: { notebookId: string; blockId: string }; aviso?: string;
  };
}

/** Las tres intenciones con las que quien estudia pregunta por un pasaje; sin ninguna, el tutor empieza preguntándole qué entiende. */
export const INTENCIONES = ['entender', 'contrastar', 'contradiccion'] as const;
export type Intencion = typeof INTENCIONES[number];

/** La intención con la que se abre la conversación de una unidad desde «Empezar» en un tema del plan: ya está dicha por el clic. */
export const INTENCION_EMPEZAR = 'aprender';

/** Lo que el tutor debe hacer en cada intención, y la variante cuando falta lo que la intención necesita. */
const INSTRUCCION = {
  entender: 'He wants to understand this passage. Explain the specific point it makes, state the assumptions it rests on and close by checking his understanding with one short question. Cite the page when you use it.',
  contrastar: "He wants to check his own explanation of this passage against it, and his explanation is the text of his note above. Examine it: say what it gets right, point out the gaps, imprecisions and conditions it leaves out, and ask him to revise it. Never write a corrected or improved version of his explanation for him to copy; show him where it falls short and let him rewrite it himself. Cite the page when you use it.",
  contrastarSinExplicacion: "He wants to check his own explanation of this passage, but he has not written one yet. Do not explain the passage and do not offer an explanation of your own. First ask him to put it in his own words; once he has, examine it: say what it gets right and point out the gaps and conditions it leaves out, asking him to revise it. Never write a corrected or improved version of his explanation for him to copy.",
  contradiccion: "He suspects that this passage contradicts another one, the linked passage above. Compare the two claims: what each says, its scope and the conditions under which it holds. Do not take for granted that either is false; they may differ in scope, definitions or conditions, and he must see where. Cite the page of each.",
  contradiccionSinSegundo: "He suspects that this passage contradicts another one, but his note is not linked to a second passage yet. Do not invent that passage or guess what it says. Help him find where the other claim is (which source, which section, what to look for) and ask him to link it from his note. Meanwhile you may say which scope and conditions of this claim are worth checking against it.",
};

/** Una cita se copia entera hasta este tamaño; el tutor puede leer el resto con estudio_buscar. */
const PASSAGE_MAX = 2000;
const ANSWER_MAX = 4000;
const DUMP_MAX = 8000;
const REFERENCE_MAX = 4000;
const ATTEMPTS = 5;
const PLAN_ITEMS = 12;

const GRUPO_EN: Record<EstadoGrupo, string> = { hecho: 'done', pendiente: 'pending', vacio: 'not started' };
const GRUPO_ES: Record<EstadoGrupo, string> = { hecho: 'hecho', pendiente: 'pendiente', vacio: 'sin empezar' };
const INTENTO_ES: Record<string, string> = { open: 'en curso', frozen: 'sin valorar', graded: 'valorado', abandoned: 'abandonado' };

const cut = (value: string, max: number) => (value.length > max ? `${value.slice(0, max)}…` : value);
const quoted = (value: string) => value.split('\n').map(line => `> ${line}`);

export interface DepsContexto {
  store: StudyStore;
  lecturas: LecturasArmazon;
  /** El espacio activo, o null con «Todos»: la conversación queda en él cuando su contexto no tiene espacio propio. */
  espacioActivo: () => string | null;
  registrar: (chatId: string, vinculo: { areaId: string | null; unitId: string | null; origen: Origen }) => void;
  /** «Hablarlo» marca aceptada la recomendación de la que se abre la conversación. */
  recomendaciones: Pick<Recomendaciones, 'aceptar'>;
}

export function createContextos(deps: DepsContexto): (input: unknown) => ContextoConversacion {
  const { store } = deps;

  function unidadActiva(unitId: string) {
    const unit = store.getUnit(unitId);
    if (!unit) throw new StudyError('NOT_FOUND', 'La unidad no existe');
    if (unit.status !== 'activa') throw new StudyError('INVALID_TRANSITION', 'Solo se estudian unidades activas');
    return unit;
  }

  function deUnidad(unitId: string, empezar = false): ContextoConversacion {
    unidadActiva(unitId);
    const u = deps.lecturas.unidad(unitId, null);
    const hoy = deps.lecturas.hoy();
    const ciclo = (labels: Record<EstadoGrupo, string>, names: [string, string, string, string]) =>
      [u.ciclo.orientar, u.ciclo.exponer, u.ciclo.reconstruir, u.ciclo.mantener].map((g, i) => `${names[i]} ${labels[g]}`).join('; ');
    const fuentes = u.fuentes.map(f => ({
      en: `«${f.titulo}»: ${f.capturas} note(s) captured${f.capturas > 0 ? (f.reconstruida ? ', reconstructed since' : ', not reconstructed yet') : ''}`,
      es: `«${f.titulo}»: ${f.capturas} nota(s)${f.capturas > 0 ? (f.reconstruida ? ', reconstruida' : ', sin reconstruir') : ''}`,
    }));
    const intentos = u.intentos.slice(0, ATTEMPTS).map(i => ({
      en: `${i.fecha.slice(0, 10)} ${i.tarea}, ${i.estado}${i.fidelidad === null ? '' : `, fidelity ${i.fidelidad}/3`}`,
      es: `${i.fecha.slice(0, 10)} ${i.tarea}, ${INTENTO_ES[i.estado] ?? i.estado}${i.fidelidad === null ? '' : `, fidelidad ${i.fidelidad}/3`}`,
    }));
    const requisito = u.requiere.filter(r => r.estado !== 'archivada');
    const propuestos = (u.propuestaRequisito?.requiere ?? []).filter(r => r.estado !== 'archivada');
    const content = [
      `[Study context] — the learner opened this conversation from the unit «${u.titulo}» to study it with you.`,
      ...(empezar ? ['He opened it with «Empezar»: his intent is already known, to learn something new.'] : []),
      ...(u.capacidad ? [`What he wants to be able to do: ${u.capacidad}`] : []),
      ...(u.criterio ? [`How he will know he can: ${u.criterio}`] : []),
      ...(requisito.length ? [`He declared that it is worth working on these first (it never blocks anything): ${requisito.map(r => `«${r.titulo}»`).join(', ')}.`] : []),
      ...(propuestos.length ? [`The tutor also suggested, still pending his decision, working on these first: ${propuestos.map(r => `«${r.titulo}»`).join(', ')}.`] : []),
      `Stage: ${u.etapa.label}${u.tipo ? ` · knowledge kind: ${u.tipo}` : ''} · practice: ${u.practicaEfectiva}`,
      `Study cycle: ${ciclo(GRUPO_EN, ['orient', 'expose and capture', 'reconstruct and contrast', 'maintain and use'])}.`,
      ...(fuentes.length ? ['Sources:', ...fuentes.map(f => `- ${f.en}`)] : ['No sources linked yet.']),
      ...(intentos.length ? ['Recent attempts, most recent first:', ...intentos.map(i => `- ${i.en}`)] : ['No attempts yet.']),
      ...(u.proximoRepaso ? [`Next review fixed by the regulator: ${u.proximoRepaso} (${repasoRelativo(u.proximoRepaso, hoy)})`] : []),
      ...(u.proximoRepaso && u.proximoRepaso <= hoy ? ['This review is due now. The application fixed that date and it decides when he reviews: do not advise against it or postpone it for spacing, and if he asks whether to review now, say it is due and offer to start.'] : []),
      ...(u.volcado
        ? [`His initial dump for this unit (${u.volcado.fecha.slice(0, 10)}), written by him without AI: what he knew, believed, did not know and wondered before studying it.`, ...quoted(cut(u.volcado.texto, DUMP_MAX))]
        : ['He has not written his initial dump for this unit yet.']),
      '',
      u.volcado
        ? 'Work on this unit unless he asks for something else. Start from his initial dump: do not ask him for it again; open each strand where it shows what he knows, believes wrongly or wonders.'
        : "Work on this unit unless he asks for something else. Once the opening framing is settled, ask for his initial dump with ask_user_question and no options, so he writes freely what he already knows of it, what he believes, what he knows he does not know and the questions he has. His answer is kept as the unit's initial dump.",
    ].join('\n');
    const lineas = [
      ...(u.capacidad ? [`Capacidad: ${u.capacidad}`] : []),
      ...(u.criterio ? [`Criterio: ${u.criterio}`] : []),
      ...(requisito.length ? [`Conviene antes: ${requisito.map(r => `«${r.titulo}»`).join(', ')}`] : []),
      `Etapa: ${u.etapa.label}`,
      `Ciclo: ${ciclo(GRUPO_ES, ['orientar', 'exponer y capturar', 'reconstruir y contrastar', 'mantener y usar'])}`,
      ...fuentes.map(f => `Fuente ${f.es}`),
      ...intentos.map(i => `Intento ${i.es}`),
      ...(u.proximoRepaso ? [`Próximo repaso: ${u.proximoRepaso}`] : []),
      u.volcado ? `Tu volcado inicial: ${cut(u.volcado.texto, 300)}` : 'Sin volcado inicial: el tutor te lo pedirá al empezar.',
    ];
    return { content, details: { tipo: 'unidad', titulo: u.titulo, lineas, unidadId: u.id } };
  }

  /** La nota del lector sobre la que se pregunta, leída aquí y no recibida: su texto, su símbolo, su estado y el pasaje con el que contrasta. */
  function deNota(raw: unknown, documentId: string) {
    const ref = fields(raw, ['notebookId', 'blockId'], 'input.nota');
    const nota = { notebookId: id(ref.notebookId, 'input.nota.notebookId'), blockId: id(ref.blockId, 'input.nota.blockId') };
    const nb = store.getNotebook(nota.notebookId);
    const block = nb?.blocks.find(b => b.id === nota.blockId);
    if (!nb || block?.kind !== 'nota') throw new StudyError('NOT_FOUND', 'La nota no existe');
    if (nb.documentId && nb.documentId !== documentId) throw new StudyError('INVALID_INPUT', 'La nota no es de este documento');
    const otro = block.contrasta ? store.getNotebook(block.contrasta.notebookId) : null;
    const enlazada = otro?.blocks.find(b => b.id === block.contrasta?.blockId);
    // Un enlace cuyo pasaje ya no existe cuenta como si faltara.
    const segundo = otro && enlazada?.kind === 'nota' && enlazada.quote.trim()
      ? { cuaderno: otro.title, fuente: (otro.documentId ? store.getDocument(otro.documentId)?.title : null) ?? null, pagina: enlazada.locator.trim(), cita: cut(enlazada.quote.trim(), PASSAGE_MAX) }
      : null;
    return { ref: nota, simbolo: block.symbol, texto: block.text.trim(), estado: noteState(block), segundo };
  }

  function dePasaje(r: Record<string, unknown>): ContextoConversacion & { areaId: string | null } {
    const doc = store.getDocument(id(r.documentId, 'input.documentId'));
    if (!doc || doc.status !== 'listo') throw new StudyError('INVALID_TRANSITION', 'El documento no está disponible');
    const place = placeOf(r);
    if (!!doc.texto !== ('lines' in place)) throw new StudyError('INVALID_INPUT', doc.texto ? 'Este documento se lee por líneas, no por páginas' : 'Este documento se lee por páginas, no por líneas');
    // A text is cited by lines, a PDF by its page: what the tutor is told to cite follows.
    const where = 'lines' in place ? formatLinesLocator(place.lines) : `p. ${place.page}`;
    const cite = (instruccion: string) => ('lines' in place ? instruccion.replaceAll('the page', 'the lines') : instruccion);
    const quote = cut(text(r.quote, 8000, 'input.quote', { required: true }).trim(), PASSAGE_MAX);
    const unit = r.unitId === undefined || r.unitId === null ? null : unidadActiva(id(r.unitId, 'input.unitId'));
    if (r.intencion !== undefined && !INTENCIONES.includes(r.intencion as Intencion)) throw new StudyError('INVALID_INPUT', `input.intencion must be ${INTENCIONES.join(', ')}`);
    const intencion = r.intencion as Intencion | undefined;
    const nota = r.nota === undefined || r.nota === null ? null : deNota(r.nota, doc.id);
    const estadoEn = nota?.estado === 'abierta' ? 'open' : nota?.estado === 'resuelta' ? 'resolved' : null;
    const sinExplicacion = !nota || nota.texto === '';
    const sinSegundo = !nota?.segundo;
    const instruccion = cite(intencion === 'entender' ? INSTRUCCION.entender
      : intencion === 'contrastar' ? (sinExplicacion ? INSTRUCCION.contrastarSinExplicacion : INSTRUCCION.contrastar)
      : intencion === 'contradiccion' ? (sinSegundo ? INSTRUCCION.contradiccionSinSegundo : INSTRUCCION.contradiccion)
      : 'He wants to talk about this passage. Before explaining, ask what he understands of it in his own words; cite the page when you use it.');
    const content = [
      `[Study context] — the learner opened this conversation from the reader, about this passage of «${doc.title}», ${'lines' in place ? `lines ${place.lines.start}${place.lines.end === place.lines.start ? '' : `–${place.lines.end}`}` : `page ${place.page}`}:`,
      ...quoted(quote),
      ...(unit ? [`He was reading it while studying the unit «${unit.title}».`] : []),
      ...(nota ? [
        nota.texto
          ? `His note on this passage${nota.simbolo ? `, marked «${nota.simbolo}»` : ''}${estadoEn ? ` (${estadoEn})` : ''}, says:`
          : `He has a note on this passage${nota.simbolo ? `, marked «${nota.simbolo}»` : ''}${estadoEn ? ` (${estadoEn})` : ''}, but he has not written anything in it yet.`,
        ...(nota.texto ? quoted(cut(nota.texto, ANSWER_MAX)) : []),
        ...(nota.segundo
          ? [`His note is set against this other passage, ${nota.segundo.fuente ? `from «${nota.segundo.fuente}»` : 'from another source'}${nota.segundo.pagina ? `, ${nota.segundo.pagina}` : ''} (in the notebook «${nota.segundo.cuaderno}»):`, ...quoted(nota.segundo.cita)]
          : intencion === 'contradiccion' ? ['His note is not linked to any second passage.'] : []),
      ] : []),
      '',
      instruccion,
    ].join('\n');
    const simbolo = nota?.simbolo ? ` con ${nota.simbolo}` : '';
    const estado = nota?.estado ? ` (${nota.estado})` : '';
    const lineas = [
      quote,
      ...(unit ? [`Unidad: ${unit.title}`] : []),
      ...(nota ? [nota.texto ? `Tu nota${simbolo}${estado} dice «${cut(nota.texto, 300)}».` : `Tu nota${simbolo}${estado} todavía no tiene texto.`] : []),
      ...(nota?.segundo ? [`Lo contrastas con «${cut(nota.segundo.cita, 300)}», de ${nota.segundo.fuente ? `«${nota.segundo.fuente}»` : 'otra fuente'}${nota.segundo.pagina ? `, ${nota.segundo.pagina}` : ''}, en la nota «${nota.segundo.cuaderno}».`] : []),
      ...(intencion === 'contrastar' && sinExplicacion ? ['Todavía no has escrito tu explicación; el tutor te pedirá primero que la formules.'] : []),
    ];
    const aviso = intencion === 'contradiccion' && sinSegundo ? 'Falta el segundo pasaje de la contradicción. El tutor te ayudará a localizarlo, sin inventarlo.' : undefined;
    return {
      content, areaId: unit?.areaId ?? doc.areaId,
      details: {
        tipo: 'pasaje', titulo: `${doc.title}, ${where}`, lineas, unidadId: unit?.id ?? null,
        ...(intencion ? { intencion } : {}), ...(nota ? { nota: nota.ref } : {}), ...(aviso ? { aviso } : {}),
      },
    };
  }

  function deIntento(attemptId: string): ContextoConversacion & { areaId: string | null } {
    const attempt = store.getAttempt(attemptId);
    if (!attempt) throw new StudyError('NOT_FOUND', 'El intento no existe');
    if (attempt.status !== 'frozen' && attempt.status !== 'graded') throw new StudyError('INVALID_TRANSITION', 'Solo se discute un intento terminado');
    const unit = store.getUnit(attempt.unitId);
    const task = store.getTask(attempt.taskId);
    const title = unit?.title ?? attempt.unitId;
    const answer = cut(attempt.answer.trim(), ANSWER_MAX);
    const judgment = attempt.judgments.at(-1);
    const grade = attempt.grades.at(-1);
    const content = [
      `[Study context] — the learner opened this conversation to discuss a finished retrieval attempt on the unit «${title}» (${(attempt.frozenAt ?? attempt.openedAt).slice(0, 10)}).`,
      ...(task ? [`Task (${task.kind}): ${task.prompt}`] : [`Task kind: ${attempt.taskKind}`]),
      `His answer, frozen before he saw the contrast${attempt.cueLevelAtFreeze === 6 ? ' (he opened the source: not recalled)' : ''}:`,
      ...(answer ? quoted(answer) : ['> (empty)']),
      ...(task ? ['Reference:', ...quoted(cut(task.reference, REFERENCE_MAX)), ...(task.rubric.length ? ['Rubric:', ...task.rubric.map(x => `- ${x}`)] : [])] : []),
      ...(judgment ? [`Model's contrast: fidelity ${judgment.fidelity}/3${judgment.failureType ? `, failure ${judgment.failureType}` : ''}. ${judgment.rationale}`] : []),
      ...(grade ? [`His own grade: fidelity ${grade.fidelity}/3${grade.failureType ? `, failure ${grade.failureType}` : ''}`] : []),
      '',
      'Help him learn from the gap between his answer and the reference. Ask him first what he thinks he missed and why, before explaining.',
    ].join('\n');
    const lineas = [
      ...(task ? [`Tarea: ${task.prompt}`] : []),
      `Tu respuesta: ${answer || '(vacía)'}`,
      ...(judgment ? [`Contraste: fidelidad ${judgment.fidelity}/3. ${judgment.rationale}`] : []),
      ...(grade ? [`Tu valoración: fidelidad ${grade.fidelity}/3`] : []),
    ];
    return { content, areaId: unit?.areaId ?? null, details: { tipo: 'intento', titulo: `Intento sobre ${title}`, lineas, unidadId: attempt.unitId } };
  }

  /** Una recomendación del tutor, aceptada al abrirla: lo que el tutor vio y lo que recomendó, más de qué habla (la tarea del plan o la unidad). */
  function deRecomendacion(recomendacionId: string, chatId: string): ContextoConversacion & { areaId: string | null } {
    const { recomendacion: r, sobre } = deps.recomendaciones.aceptar(recomendacionId, chatId);
    const pasos = r.motivo.pasos ?? [];
    const visto = [
      `What the tutor saw: ${r.motivo.visto}`, `What the tutor recommended: ${r.motivo.recomendado}`,
      ...(pasos.length > 0 ? ['Steps the tutor proposed:', ...pasos.map((p, i) => `${i + 1}. ${p}`)] : []),
    ];
    // Lo que la conversación muestra del contexto: lo visto, lo recomendado y, si los hay, los pasos numerados.
    const lineas = [r.motivo.visto, r.motivo.recomendado, ...pasos.map((p, i) => `${i + 1}. ${p}`)];
    if (sobre.tipo === 'unidad') {
      const u = deps.lecturas.unidad(sobre.unidad.id, null);
      const abandonado = r.tipo === 'tema-abandonado';
      const intentos = u.intentos.slice(0, ATTEMPTS).map(i => `${i.fecha.slice(0, 10)} ${i.tarea}, ${INTENTO_ES[i.estado] ?? i.estado}${i.fidelidad === null ? '' : `, fidelidad ${i.fidelidad}/3`}`);
      const content = [
        abandonado
          ? `[Study context] — the learner opened this conversation from a tutor recommendation to pick the unit «${u.titulo}» up again: he started it, has not yet practised it successfully and has not touched it for a while, while working on other units.`
          : `[Study context] — the learner opened this conversation from a tutor recommendation to change approach on the unit «${u.titulo}», where the practice keeps getting stuck.`,
        ...(u.capacidad ? [`What he wants to be able to do: ${u.capacidad}`] : []),
        ...(u.criterio ? [`How he will know he can: ${u.criterio}`] : []),
        ...visto,
        // La Propuesta de la recomendación: la capacidad y el criterio que el tutor redactó y que siguen esperando a quien estudia (ahora en «Por decidir»).
        ...(u.sugerencia ? ['The tutor also drafted this new definition of the unit, still pending his decision:', `- Capability: ${u.sugerencia.capacidad}`, `- Criterion: ${u.sugerencia.criterio}`] : []),
        ...(intentos.length ? ['Recent attempts, most recent first:', ...intentos.map(i => `- ${i}`)] : []),
        ...(u.fuentes.length ? ['Sources:', ...u.fuentes.map(f => `- «${f.titulo}»: ${f.capturas} note(s) captured`)] : ['No sources linked yet.']),
        '',
        abandonado
          ? 'He wants to talk about picking this unit up again, not to be told what to study next. Ask him first why he left it; then help him see what he already worked on and how a short practice could get him back into it. Do not choose the practice task: that is up to the regulator.'
          : 'He wants to talk about why this unit is stuck, not to be told what to study next. Ask him first what he thinks is going wrong; then explore ways to approach it differently outside the practice tasks (another source, worked examples, re-explaining it, or redefining the capability and criterion; any change to the definition is his to accept, so you may suggest one but do not apply it). The kind of practice task is up to the regulator, not you: do not choose it.',
      ].join('\n');
      return {
        content, areaId: sobre.unidad.areaId,
        details: { tipo: 'recomendacion', titulo: abandonado ? `Retomar «${u.titulo}»` : `Cambiar de enfoque en «${u.titulo}»`, lineas, unidadId: u.id },
      };
    }
    if (sobre.tipo === 'hito') {
      const { plan, hito } = sobre;
      const hasta = plan.elementos.slice(0, plan.elementos.findIndex(e => e.id === hito.id) + 1).filter(e => !e.hecho);
      // La Propuesta de la recomendación: el cambio que el tutor redactó y que sigue esperando a quien estudia (ahora en «Por decidir»).
      const cambio = r.propuestaId ? store.getProposal(r.propuestaId) : null;
      const enRiesgo = r.tipo === 'plan-en-riesgo';
      const content = [
        enRiesgo
          ? `[Study context] — the learner opened this conversation from a tutor recommendation because what is left before an upcoming milestone of his plan «${plan.goal}» does not fit at his recent study pace.`
          : `[Study context] — the learner opened this conversation from a tutor recommendation to prepare an upcoming milestone of his plan «${plan.goal}».`,
        `Milestone: ${hito.titulo}${hito.fecha ? ` (${hito.fecha})` : ''}`,
        ...visto,
        'Pending elements of the plan up to the milestone, in order:',
        ...hasta.slice(0, PLAN_ITEMS).map(e => `- ${e.tipo}: ${e.titulo}`),
        ...(cambio?.status === 'pendiente' ? ['The tutor also drafted this change to the plan, still pending his decision:', ...cambio.ops.map(op => `- ${describirOp(op, plan.elementos)}`), ...(cambio.rationale ? [`Why: ${cambio.rationale}`] : [])] : []),
        '',
        enRiesgo
          ? 'He wants to talk about whether the plan fits before this milestone, not to be told what to study next. Ask him first how he sees the time he has left and what he thinks can wait; then help him weigh what is essential for the milestone against what could move after it or be dropped. Any change to the plan is his to make: you may suggest one, but do not apply it.'
          : 'He wants to talk through how to get ready for this milestone, not to be told what to study next. Ask him first how prepared he feels and what he thinks the milestone will ask of him; then help him see what he already has, what is missing and how to spread the time he has left. Any change to the plan is his to make: you may suggest one, but do not apply it.',
      ].join('\n');
      return {
        content, areaId: plan.areaId,
        details: { tipo: 'recomendacion', titulo: enRiesgo ? `Plan en riesgo antes de «${hito.titulo}»` : `Preparar «${hito.titulo}»`, lineas, unidadId: null },
      };
    }
    if (sobre.tipo === 'tema') {
      const { plan, tema } = sobre;
      // La Propuesta de la recomendación: el cambio que el tutor redactó y que sigue esperando a quien estudia (ahora en «Por decidir»).
      const cambio = r.propuestaId ? store.getProposal(r.propuestaId) : null;
      const content = [
        `[Study context] — the learner opened this conversation from a tutor recommendation to give priority to a topic of his plan «${plan.goal}» that is falling behind the rest.`,
        `Topic: ${tema.titulo}`,
        ...visto,
        'Pending elements of the plan, in order:',
        ...plan.elementos.filter(e => !e.hecho).slice(0, PLAN_ITEMS).map(e => `- ${e.tipo}: ${e.titulo}`),
        ...(cambio?.status === 'pendiente' ? ['The tutor also drafted this change to the plan, still pending his decision:', ...cambio.ops.map(op => `- ${describirOp(op, plan.elementos)}`), ...(cambio.rationale ? [`Why: ${cambio.rationale}`] : [])] : []),
        '',
        'He wants to talk about where his practice is going, not to be told what to study next. Ask him first why he has been practising the other topic and what he thinks of this one; then help him see what each needs from him. Any change to the plan is his to make: you may suggest one, but do not apply it.',
      ].join('\n');
      return {
        content, areaId: plan.areaId,
        details: { tipo: 'recomendacion', titulo: `Priorizar «${tema.titulo}»`, lineas, unidadId: null },
      };
    }
    const { plan, tarea } = sobre;
    const content = [
      `[Study context] — the learner opened this conversation from a tutor recommendation about how to approach a task of his plan «${plan.goal}».`,
      `Task: ${tarea.titulo}`,
      ...visto,
      'Pending elements of the plan, in order:',
      ...plan.elementos.filter(e => !e.hecho).slice(0, PLAN_ITEMS).map(e => `- ${e.tipo}: ${e.titulo}`),
      '',
      pasos.length > 0
        ? 'He wants to talk through how to tackle this task, not to be told what to study next. Take the steps the tutor proposed as the starting point: ask him first what he thinks of them and what the task asks for, then adjust them with him and agree how he will know it is done.'
        : 'He wants to talk through how to tackle this task, not to be told what to study next. Ask him first what he thinks the task asks for; then help him break it into parts and agree how he will know it is done.',
    ].join('\n');
    return {
      content, areaId: plan.areaId,
      details: { tipo: 'recomendacion', titulo: `Planificar «${tarea.titulo}»`, lineas, unidadId: null },
    };
  }

  return input => {
    const r = fields(input, ['chatId', 'tipo', 'unitId', 'documentId', 'page', 'lines', 'quote', 'intencion', 'nota', 'attemptId', 'recomendacionId'], 'input');
    const empezar = r.tipo === 'unidad' && r.intencion === INTENCION_EMPEZAR;
    if (r.tipo !== 'pasaje' && !empezar && (r.intencion !== undefined || r.nota !== undefined)) throw new StudyError('INVALID_INPUT', 'input.intencion and input.nota only apply to a passage (a unit only takes «aprender»)');
    const chatId = id(r.chatId, 'input.chatId');
    let contexto: ContextoConversacion;
    let areaId: string | null;
    if (r.tipo === 'unidad') {
      contexto = deUnidad(id(r.unitId, 'input.unitId'), empezar);
      areaId = store.getUnit(contexto.details.unidadId!)!.areaId;
    } else if (r.tipo === 'pasaje') {
      ({ areaId, ...contexto } = dePasaje(r));
    } else if (r.tipo === 'intento') {
      ({ areaId, ...contexto } = deIntento(id(r.attemptId, 'input.attemptId')));
    } else if (r.tipo === 'recomendacion') {
      ({ areaId, ...contexto } = deRecomendacion(id(r.recomendacionId, 'input.recomendacionId'), chatId));
    } else throw new StudyError('INVALID_INPUT', 'input.tipo must be unidad, pasaje, intento or recomendacion');
    // La conversación queda en el espacio de lo que la origina; sin espacio propio, en el activo.
    // Una conversación que nace de una recomendación no es de una unidad ni de un pasaje: en la lista es una libre.
    const origen = contexto.details.tipo === 'recomendacion' ? 'libre' : contexto.details.tipo;
    deps.registrar(chatId, { areaId: areaId ?? deps.espacioActivo(), unitId: contexto.details.unidadId, origen });
    return contexto;
  };
}
