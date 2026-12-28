import { localDate } from './calendar.ts';
import { helpRecords, taskCoverage, type HelpRecord, type TaskCoverage } from './practice/actividad.ts';
import { effectivePolicy, milestoneOf, regulate, type TraceEntry } from './practice/policy.ts';
import { DOCUMENT_PREFIX } from './practice/prompts.ts';
import { unitStage, type UnitStage } from './practice/stage.ts';
import { SOURCE_OPENED, type AttemptStatus, type Fidelity, type PracticeAttempt, type TaskKind } from './practice/types.ts';
import { inArea, type AreaFilter } from './study/areas.ts';
import { noteState, type Notebook, type NotebookKind, type NoteSymbol } from './notebooks/types.ts';
import type { StudyStore } from './study/store.ts';
import { StudyError, type PlanEstado, type PlanProposal, type StudyPlan, type StudyUnit, type TipoElemento, type UnitKind, type UnitPolicy, type UnitStatus } from './study/types.ts';
import { sugerenciaDeUnaRecomendacion } from './recomendaciones/registro.ts';
import { describirOp } from './study/proposals.ts';
import { cadenaDelCiclo } from './study/requisito.ts';
import type { ConversationView } from './sessions/types.ts';
import { volcadoDe, type HechoCiclo } from './study/hechos.ts';

/** Lo que el armazón de estudio lee de Estudio: el plan del espacio para la barra lateral y la unidad para su
 * página (spec del armazón, ADR 0002). El ciclo se deriva, sin modelo, de los hechos del ciclo (ADR 0004) y de la
 * evidencia de práctica; nada se guarda aquí. */

export type EstadoGrupo = 'hecho' | 'pendiente' | 'vacio';
export interface CicloUnidad { orientar: EstadoGrupo; exponer: EstadoGrupo; reconstruir: EstadoGrupo; mantener: EstadoGrupo }

export interface FuenteUnidad {
  path: string;
  documentoId: string | null;
  titulo: string;
  paginas: number | null;
  localizador: string | null;
  /** Capturas registradas al cerrar el lector de esa fuente desde la unidad (hechos «fuente trabajada»). */
  capturas: number;
  /** Fecha de la última fuente trabajada, o null si nunca se trabajó desde la unidad. */
  ultimaCaptura: string | null;
  /** Después de su última captura hubo un cierre de bloque o un intento sin abrir la fuente. */
  reconstruida: boolean;
}
export interface NotaUnidad { cuadernoId: string; cuaderno: string; id: string; simbolo: string | null; texto: string; cita: string; localizador: string }
/** Una nota `?` o `⚠` sin resolver. Si es un pasaje (tiene cita), lleva su `fuente` (el título del documento o, sin él, el del
 * cuaderno), su documento y su página, que sale de su localizador («p. 4») si lo trae. */
export interface AbiertaUnidad {
  notebookId: string;
  blockId: string;
  symbol: NoteSymbol;
  texto: string;
  /** Vacía si la nota no es un pasaje. */
  cita: string;
  fuente: string | null;
  documentId: string | null;
  pagina: number | null;
}
export interface PreguntaUnidad { cuadernoId: string; cuaderno: string; id: string; pregunta: string }
/** Un cuaderno vinculado a la unidad, aunque aún no tenga bloques. */
export interface CuadernoUnidad { id: string; titulo: string; tipo: NotebookKind; notas: number; preguntas: number; actualizado: string }
export interface IntentoUnidad { id: string; fecha: string; tarea: TaskKind; estado: AttemptStatus; fidelidad: Fidelity | null }


/** Una conversación sobre la unidad con lo que dejó su resumen: de qué trató, qué quedó abierto y qué sigue. */
export interface ConversacionUnidad {
  id: string;
  title: string;
  /** Cuándo se abrió la sesión: la fecha que enseña la lista. */
  createdAt: string;
  updatedAt: string;
  resumen: { tema: string; abierto: string[]; siguiente: string } | null;
  /** El resumen es anterior a los últimos mensajes. */
  resumenAntiguo: boolean;
  /** Por qué falló el último resumen, si falló. */
  resumenError: string | null;
}

export interface UnidadRequerida { id: string; titulo: string; estado: UnitStatus }
/** Un requisito con un motivo comprobable para volver a él. */
export interface RequisitoFlojo { titulo: string; motivo: 'su último intento falló' | 'le toca repaso' | 'aún sin intentos' }

export interface LecturaUnidad {
  id: string;
  revision: number;
  titulo: string;
  estado: UnitStatus;
  /** El espacio de la unidad, o null si no tiene. */
  areaId: string | null;
  /** El plan con un tema enlazado a la unidad, o null si no está en ninguno. */
  plan: { id: string; objetivo: string } | null;
  /** La capacidad y el criterio que sugirió el tutor, pendientes de que quien estudia los acepte o descarte. */
  sugerencia: { capacidad: string; criterio: string } | null;
  capacidad: string;
  criterio: string;
  tipo: UnitKind | null;
  practica: UnitPolicy | null;
  /** La forma de practicar que se aplica: la elegida o la que implica el tipo. */
  practicaEfectiva: UnitPolicy;
  etapa: UnitStage;
  ciclo: CicloUnidad;
  /** «Lo que sabía antes», o null si aún no lo escribió. */
  volcado: { texto: string; fecha: string; origen: 'pagina' | 'sondeo' } | null;
  fuentes: FuenteUnidad[];
  notas: NotaUnidad[];
  preguntas: PreguntaUnidad[];
  /** Las notas `?` y `⚠` abiertas de los cuadernos de la unidad, notas de fuente incluidas, de la más antigua a la más reciente.
   * Las notas no guardan su fecha: el orden es el de creación del cuaderno y, dentro de él, el de la página. */
  abiertas: AbiertaUnidad[];
  /** Del editado más recientemente al más antiguo. */
  cuadernos: CuadernoUnidad[];
  /** Del más reciente al más antiguo. */
  intentos: IntentoUnidad[];
  /** Fecha local del próximo repaso, si el regulador lo fija. */
  proximoRepaso: string | null;
  /** Lo que el regulador hizo con cada intento valorado, del más reciente al más antiguo: explica por qué el repaso cae donde cae. */
  traza: TraceEntry[];
  /** Intentos terminados por tipo de tarea; actividad, no laguna. Derivado de los Intentos, no se guarda. */
  cobertura: TaskCoverage[];
  /** La ayuda de cada intento terminado, del más reciente al más antiguo. Derivado de los Intentos, no se guarda. */
  ayuda: HelpRecord[];
  conversaciones: ConversacionUnidad[];
  /** Falta la Capacidad o el Criterio (tras recortar espacios). Se calcula del estado actual y no se guarda: la
   * pantalla lo dice mientras dure, porque la Rúbrica la dedujo entonces el modelo del título. */
  sinDefinir: boolean;
  /** El Requisito que quien estudia declaró (ADR 0011): lo que conviene trabajar antes. Informa y nunca bloquea. */
  requiere: UnidadRequerida[];
  /** Las unidades que se pueden añadir al Requisito sin cerrar un ciclo, por título. */
  candidatas: UnidadRequerida[];
  /** Las unidades que el tutor propuso añadir al Requisito, pendientes de que quien estudia las acepte o descarte. */
  propuestaRequisito: { requiere: UnidadRequerida[]; motivo: string } | null;
  /** El siguiente paso que la aplicación propone para la unidad (ADR 0004), o null si no hay ninguno. */
  paso: Paso | null;
}

/** Qué hace el paso: el armazón decide a dónde lleva cada tipo. */
export type TipoPaso = 'decidir' | 'definir' | 'volcado' | 'reconstruir' | 'repasar' | 'tutor';
export interface Paso { tipo: TipoPaso; accion: string; motivo: string; boton: string }
export interface PasoDeUnidad extends Paso { unitId: string; titulo: string }

const fechaCorta = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short', timeZone: 'UTC' });
/** La página de un localizador como «p. 4» o «pp. 4-5» (la primera); copia de `paginaDeLocalizador` del cliente. */
const paginaDe = (localizador: string): number | null => {
  const m = /\bpp?\.\s*(\d+)/i.exec(localizador);
  return m && Number(m[1]) > 0 ? Number(m[1]) : null;
};
const notas = (n: number) => (n === 1 ? '1 nota' : `${n} notas`);

/** Capacidad o Criterio sin escribir, tras recortar espacios. Lo único determinista de la calidad: que estén definidos. */
export const faltaDefinir = (capacidad: string, criterio: string) => capacidad.trim() === '' || criterio.trim() === '';

/** Por qué se propone definir. La Rúbrica del modelo sigue siendo posible: el paso no bloquea la práctica. */
const motivoDefinir = () => 'Esta unidad no dice qué persigues ni cómo lo reconocerías. Puedes practicar igualmente; el modelo deducirá la rúbrica del título.';

/** El paso propuesto de una unidad: propuesta, sin volcado, sin definir (solo tras su primera conversación), fuente
 * capturada sin reconstruir, repaso vencido, sin fuentes. El volcado va antes que definir porque la meta se concreta en
 * el sondeo (docs/teaching-methodology.md §1, §10.1): no se le pide a quien estudia que la escriba antes de hablar con el
 * tutor. Nunca bloquea otras acciones: solo las ordena. `sugerenciaPendiente`: la unidad tiene una Propuesta de Capacidad
 * y Criterio sin decidir (la decide quien estudia).
 * Si la unidad tiene un Requisito, el motivo de cualquier paso lo menciona en dos casos: sin Intentos, entero; tras un
 * fallo, solo lo flojo y por qué (`requisitosFlojos`). Nada más cambia, y nunca se dice que sea la causa (ADR 0012). */
export function pasoDe(
  u: Pick<LecturaUnidad, 'estado' | 'capacidad' | 'criterio' | 'volcado' | 'fuentes' | 'proximoRepaso' | 'etapa' | 'requiere' | 'intentos' | 'conversaciones'> & { sugerenciaPendiente: boolean; requisitosFlojos: readonly RequisitoFlojo[] },
  hoy: string,
): Paso | null {
  const paso = pasoBase(u, hoy);
  const antes = u.intentos.length === 0
    ? u.requiere.filter(r => r.estado !== 'archivada').map(r => `«${r.titulo}»`)
    : u.requisitosFlojos.map(r => `«${r.titulo}» (${r.motivo})`);
  return paso && antes.length > 0 ? { ...paso, motivo: `${paso.motivo} Conviene antes: ${antes.join(', ')}.` } : paso;
}

function pasoBase(u: Parameters<typeof pasoDe>[0], hoy: string): Paso | null {
  if (u.estado === 'archivada') return null;
  if (u.estado === 'propuesta') return { tipo: 'decidir', accion: 'Decide si entra en tu plan', motivo: 'El tutor la propuso; no cambia nada hasta que la confirmes.', boton: 'Revisar propuesta' };
  if (!u.volcado) return { tipo: 'volcado', accion: 'Escribe lo que ya sabes', motivo: 'Sin volcado inicial no podrás ver después qué cambió.', boton: 'Escribir volcado' };
  if (u.conversaciones.length > 0 && faltaDefinir(u.capacidad, u.criterio) && !u.sugerenciaPendiente) return { tipo: 'definir', accion: 'Define qué quieres poder hacer y cómo lo comprobarás', motivo: motivoDefinir(), boton: 'Definir' };
  const pendiente = u.fuentes.find(f => f.capturas > 0 && !f.reconstruida);
  if (pendiente) return { tipo: 'reconstruir', accion: 'Reconstruye sin mirar', motivo: `Capturaste ${notas(pendiente.capturas)} de «${pendiente.titulo}» y aún no lo has reconstruido.`, boton: 'Empezar reconstrucción' };
  if (u.proximoRepaso && u.proximoRepaso <= hoy) {
    const cuando = u.proximoRepaso === hoy ? 'para hoy' : `para el ${fechaCorta.format(new Date(`${u.proximoRepaso}T00:00:00Z`)).replace('.', '')}`;
    return { tipo: 'repasar', accion: 'Repasa', motivo: `El regulador lo fijó ${cuando}: ${u.etapa.label.charAt(0).toLowerCase()}${u.etapa.label.slice(1)}.`, boton: 'Practicar ahora' };
  }
  if (u.fuentes.length === 0) return { tipo: 'tutor', accion: 'Estudia con el tutor', motivo: 'Tienes el volcado pero ninguna fuente: empieza exponiéndote.', boton: 'Estudiar con el tutor' };
  return null;
}

/** Una unidad activa (o propuesta de antes) que no está enlazada a ningún tema de un plan vivo. */
export interface UnidadSinPlan { id: string; titulo: string; propuesta: boolean; ciclo: CicloUnidad }
export interface ElementoLeido {
  id: string;
  tipo: TipoElemento;
  titulo: string;
  hecho: boolean;
  /** Solo en un hito con fecha. */
  fecha: string | null;
  /** La unidad de un tema que quien estudia decidió trabajar. */
  unidad: { id: string; titulo: string; estado: UnitStatus; ciclo: CicloUnidad } | null;
}
/** Un cambio del plan que propuso el tutor; `caducado`: por qué ya no se puede aplicar. */
export interface CambioPendiente { id: string; descripcion: string[]; motivo: string; caducado: string | null }
export interface PlanLeido {
  id: string;
  revision: number;
  objetivo: string;
  estado: PlanEstado;
  origen: 'tutor' | 'manual';
  /** Elementos marcados como hechos y total, para el progreso. */
  hechos: number;
  total: number;
  elementos: ElementoLeido[];
  cambios: CambioPendiente[];
}
export interface LecturaPlanes { planes: PlanLeido[]; sinPlan: UnidadSinPlan[] }

export interface LecturasArmazon {
  /** Los planes vivos del espacio (propuestos y activos, el último actualizado primero) y las unidades sin plan. */
  planes(filter: AreaFilter): LecturaPlanes;
  /** Una unidad del espacio; fuera de él no existe. */
  unidad(unitId: string, filter: AreaFilter): LecturaUnidad;
  /** Los pasos propuestos de las unidades activas, en el orden de los planes y de sus temas, y después las que no
   * están en ningún plan. */
  pasos(filter: AreaFilter): PasoDeUnidad[];
  /** La fecha de hoy (`AAAA-MM-DD`) en la zona horaria del espacio, la misma con la que se calculan los repasos vencidos. */
  hoy(): string;
}

export interface OpcionesLecturas {
  now: () => string;
  timeZone: string;
  conversaciones: (filter: AreaFilter) => ConversationView[];
  /** Los planes vivos de un espacio, el último actualizado primero (todos con null). */
  planes: (filter: AreaFilter) => StudyPlan[];
  /** Por qué un cambio pendiente ya no se puede aplicar, o null. */
  caducidad: (proposal: PlanProposal) => string | null;
}

const vigente = (a: PracticeAttempt) => (a.status === 'frozen' || a.status === 'graded') && a.frozenAt !== null;
/** Una respuesta congelada sin haber abierto la fuente es una reconstrucción sin mirar. */
const sinMirar = (a: PracticeAttempt) => vigente(a) && (a.cueLevelAtFreeze ?? a.cueLevel) < SOURCE_OPENED;
const valorado = (a: PracticeAttempt) => a.status === 'graded' && a.grades.length > 0;

/** Lo trabajado de cada documento: capturas, fecha de la última y si se reconstruyó después. Es el único criterio de
 * «reconstruida»: lo usan el armazón y el generador de preguntas. Un documento sin capturas no aparece. */
export function trabajoPorFuente(hechos: readonly HechoCiclo[], attempts: readonly PracticeAttempt[]) {
  const reconstrucciones = [
    ...hechos.filter(h => h.tipo === 'cierre-bloque').map(h => h.fecha),
    ...attempts.filter(sinMirar).map(a => a.frozenAt!),
  ];
  const trabajo = new Map<string, { capturas: number; ultima: string; reconstruida: boolean }>();
  for (const h of hechos) {
    if (h.tipo !== 'fuente-trabajada') continue;
    const t = trabajo.get(h.documentoId);
    trabajo.set(h.documentoId, { capturas: (t?.capturas ?? 0) + h.capturas, ultima: t && t.ultima > h.fecha ? t.ultima : h.fecha, reconstruida: false });
  }
  for (const t of trabajo.values()) t.reconstruida = reconstrucciones.some(r => r > t.ultima);
  return trabajo;
}

interface EntradaCiclo {
  volcado: boolean;
  hechos: readonly HechoCiclo[];
  attempts: readonly PracticeAttempt[];
  etapa: UnitStage['kind'];
  repasoVencido: boolean;
}

/** Las reglas de la spec para los cuatro grupos. Un intento es uno terminado (congelado o valorado): uno abierto o
 * abandonado no es evidencia de nada. */
function cicloDe({ volcado, hechos, attempts, etapa, repasoVencido }: EntradaCiclo): CicloUnidad {
  const trabajo = [...trabajoPorFuente(hechos, attempts).values()];
  const intentos = attempts.some(vigente);
  const cierre = hechos.some(h => h.tipo === 'cierre-bloque');
  return {
    orientar: volcado ? 'hecho' : 'pendiente',
    exponer: trabajo.length > 0 ? 'hecho' : volcado ? 'pendiente' : 'vacio',
    reconstruir: trabajo.some(t => !t.reconstruida) ? 'pendiente' : cierre || intentos ? 'hecho' : 'vacio',
    // Sin intentos no hay nada que mantener. Fuera de los casos de la spec (sin valorar, solo práctica en sesión, o
    // sin repasos como con «localizar») aún no hay un repaso que mantener: sin empezar, nunca pendiente para siempre.
    mantener: !intentos ? 'vacio'
      : repasoVencido || etapa === 'reaprendiendo' ? 'pendiente'
      : etapa === 'intervalo' || etapa === 'mantenimiento' ? 'hecho'
      : 'vacio',
  };
}

export function createLecturas(store: StudyStore, options: OpcionesLecturas): LecturasArmazon {
  const { now, timeZone } = options;

  /** Las capturas de una fuente salen de sus hechos «fuente trabajada»; su última captura es la fecha del último. Una
   * fuente está reconstruida si después hubo un cierre de bloque o un intento sin abrir la fuente. */
  function fuentes(unit: StudyUnit, hechos: HechoCiclo[], attempts: PracticeAttempt[]): FuenteUnidad[] {
    const trabajo = trabajoPorFuente(hechos, attempts);
    return unit.sources.map(source => {
      const documentoId = source.path.startsWith(DOCUMENT_PREFIX) ? source.path.slice(DOCUMENT_PREFIX.length) : null;
      const doc = documentoId ? store.getDocument(documentoId) : null;
      const t = documentoId ? trabajo.get(documentoId) : undefined;
      return {
        path: source.path, documentoId, titulo: doc?.title ?? source.path, paginas: doc?.paginas ?? null,
        localizador: source.locator ?? null, capturas: t?.capturas ?? 0, ultimaCaptura: t?.ultima ?? null, reconstruida: t?.reconstruida ?? false,
      };
    });
  }

  /** Por qué convendría volver a un requisito, o null si está al día, archivado o no se practica. Un intento sin terminar o
   * sin valorar no dice nada. */
  function motivoDeRequisito(unit: StudyUnit, vivos: readonly StudyPlan[], hoy: string): RequisitoFlojo['motivo'] | null {
    if (unit.status === 'archivada' || unit.policy === 'localizar') return null;
    const attempts = store.listAttempts(unit.id);
    if (!attempts.some(vigente)) return 'aún sin intentos';
    const trace: TraceEntry[] = [];
    const { dueDate } = regulate(unit, attempts, store.getExposures(unit.id)?.instants ?? [], now(), timeZone, trace, milestoneOf(unit.id, vivos));
    const ultimo = trace.at(-1);
    if (!ultimo) return null;
    if (ultimo.failureType !== null) return 'su último intento falló';
    return dueDate !== null && dueDate <= hoy ? 'le toca repaso' : null;
  }

  /** Con `completa` falso basta el ciclo: la barra lateral no necesita conversaciones. `vivos` son los planes del almacén, leídos una
   * sola vez por quien lee muchas unidades. */
  function leer(unit: StudyUnit, cuadernosTodos: Notebook[], vivos: readonly StudyPlan[], filter: AreaFilter, completa: boolean): LecturaUnidad {
    const attempts = store.listAttempts(unit.id).sort((a, b) => b.openedAt.localeCompare(a.openedAt));
    const trace: TraceEntry[] = [];
    const regulation = regulate(unit, attempts, store.getExposures(unit.id)?.instants ?? [], now(), timeZone, trace, milestoneOf(unit.id, vivos));
    const valorados = attempts.filter(valorado).length;
    const etapa = unitStage(regulation, valorados);
    // Sin evidencia valorada, la fecha del regulador es la de la primera práctica, no un repaso.
    const proximoRepaso = regulation.mode === 'fuera' || valorados === 0 ? null : regulation.dueDate;
    const hechos = store.getHechos(unit.id)?.hechos ?? [];
    const deFuentes = fuentes(unit, hechos, attempts);
    const volcado = volcadoDe(hechos);
    const cuadernos = cuadernosTodos.filter(nb => nb.unitId === unit.id);
    const notas: NotaUnidad[] = [];
    const preguntas: PreguntaUnidad[] = [];
    for (const nb of cuadernos) for (const b of nb.blocks) {
      if (b.kind === 'nota') notas.push({ cuadernoId: nb.id, cuaderno: nb.title, id: b.id, simbolo: b.symbol, texto: b.text, cita: b.quote, localizador: b.locator });
      if (b.kind === 'recuperacion') preguntas.push({ cuadernoId: nb.id, cuaderno: nb.title, id: b.id, pregunta: b.question });
    }

    const abiertas: AbiertaUnidad[] = [];
    for (const nb of [...cuadernos].sort((a, b) => a.createdAt.localeCompare(b.createdAt))) for (const b of nb.blocks) {
      if (b.kind !== 'nota' || b.symbol === null || noteState(b) !== 'abierta') continue;
      const pasaje = b.quote.trim() !== '';
      abiertas.push({
        notebookId: nb.id, blockId: b.id, symbol: b.symbol, texto: b.text, cita: pasaje ? b.quote.trim() : '',
        fuente: pasaje ? ((nb.documentId ? store.getDocument(nb.documentId)?.title : undefined) ?? nb.title) : null,
        documentId: pasaje ? nb.documentId : null, pagina: pasaje ? paginaDe(b.locator) : null,
      });
    }

    const hoy = localDate(now(), timeZone);
    const ciclo = cicloDe({
      volcado: volcado !== null, hechos, attempts, etapa: etapa.kind,
      repasoVencido: proximoRepaso !== null && proximoRepaso <= hoy,
    });

    const requerida = (id: string): UnidadRequerida[] => { const u = store.getUnit(id); return u ? [{ id: u.id, titulo: u.title, estado: u.status }] : []; };
    const requiere = (unit.requiere ?? []).flatMap(requerida);
    // Solo tras un fallo que quien estudia declaró en su último intento valorado.
    const requisitosFlojos = !trace.at(-1)?.failureType ? [] : (unit.requiere ?? []).flatMap((id): RequisitoFlojo[] => {
      const requisito = store.getUnit(id);
      const motivo = requisito && motivoDeRequisito(requisito, vivos, hoy);
      return motivo ? [{ titulo: requisito.title, motivo }] : [];
    });
    const propuesta = unit.sugerenciaRequisito?.estado === 'pendiente' && unit.status !== 'archivada' ? unit.sugerenciaRequisito : null;
    // Las que se pueden añadir sin cerrar un ciclo: solo las pide la página de la unidad.
    const todas = completa ? store.listUnits() : [];
    const candidatas = todas.filter(c => c.id !== unit.id && c.status !== 'archivada' && !unit.requiere?.includes(c.id) && inArea(c, filter) && !cadenaDelCiclo(unit.id, [c.id], todas))
      .sort((a, b) => a.title.localeCompare(b.title, 'es') || a.id.localeCompare(b.id)).map(c => ({ id: c.id, titulo: c.title, estado: c.status }));

    const plan = completa ? options.planes(null).find(p => p.elementos.some(e => e.unitId === unit.id)) ?? null : null;
    const lectura: LecturaUnidad = {
      id: unit.id, revision: unit.revision, titulo: unit.title, estado: unit.status, areaId: unit.areaId,
      plan: plan && { id: plan.id, objetivo: plan.goal },
      // La de una recomendación vigente la decide su recomendación: la página de la unidad (su ancla) no la repite.
      sugerencia: unit.sugerencia?.estado === 'pendiente' && !sugerenciaDeUnaRecomendacion(unit, store.listRecomendaciones()) ? { capacidad: unit.sugerencia.capability, criterio: unit.sugerencia.criterion } : null,
      capacidad: unit.capability, criterio: unit.criterion, tipo: unit.kind, practica: unit.policy, practicaEfectiva: effectivePolicy(unit),
      etapa, ciclo, volcado: volcado && { texto: volcado.texto, fecha: volcado.fecha, origen: volcado.origen }, fuentes: deFuentes, notas, preguntas, abiertas,
      cuadernos: [...cuadernos].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).map(nb => ({
        id: nb.id, titulo: nb.title, tipo: nb.kind, actualizado: nb.updatedAt,
        notas: nb.blocks.filter(b => b.kind === 'nota').length, preguntas: nb.blocks.filter(b => b.kind === 'recuperacion').length,
      })),
      intentos: attempts.map(a => ({ id: a.id, fecha: a.openedAt, tarea: a.taskKind, estado: a.status, fidelidad: a.grades.at(-1)?.fidelity ?? null })),
      proximoRepaso, traza: trace.reverse(),
      cobertura: taskCoverage(attempts), ayuda: helpRecords(attempts, store.getExposures(unit.id)?.instants ?? [], timeZone),
      conversaciones: completa
        ? options.conversaciones(filter).filter(c => c.links.some(l => l.kind === 'unidad' && l.id === unit.id)).map(c => ({
          id: c.id, title: c.title, createdAt: c.createdAt, updatedAt: c.updatedAt,
          resumen: c.summary && { tema: c.summary.tema, abierto: c.summary.abierto, siguiente: c.summary.siguiente },
          resumenAntiguo: c.summaryStale, resumenError: c.summaryError,
        }))
        : [],
      sinDefinir: faltaDefinir(unit.capability, unit.criterion),
      requiere, candidatas, propuestaRequisito: propuesta && { requiere: propuesta.requiere.flatMap(requerida), motivo: propuesta.motivo },
      paso: null,
    };
    lectura.paso = pasoDe({ ...lectura, requisitosFlojos, sugerenciaPendiente: unit.sugerencia?.estado === 'pendiente' }, hoy);
    return lectura;
  }

  /** Las unidades del espacio en el orden de la barra lateral: las de los temas de cada plan, y detrás las que no están
   * en ningún plan vivo. Una unidad archivada sigue enlazada a su tema, pero no da pasos. */
  function ordenadas(filter: AreaFilter) {
    const planes = options.planes(filter);
    const enlazadas = new Set(options.planes(null).flatMap(p => p.elementos.flatMap(e => (e.unitId ? [e.unitId] : []))));
    const units = store.listUnits().filter(u => inArea(u, filter));
    const byId = new Map(units.map(u => [u.id, u]));
    const enPlan = [...new Set(planes.flatMap(p => p.elementos.flatMap(e => (e.unitId ? [e.unitId] : []))))]
      .map(id => byId.get(id)).filter((u): u is StudyUnit => !!u && u.status !== 'archivada');
    const sinPlan = units.filter(u => u.status !== 'archivada' && !enlazadas.has(u.id))
      .sort((a, b) => Number(a.status !== 'propuesta') - Number(b.status !== 'propuesta') || a.createdAt.localeCompare(b.createdAt) || a.title.localeCompare(b.title, 'es') || a.id.localeCompare(b.id));
    return { planes, enPlan, sinPlan };
  }

  return {
    planes(filter) {
      const { planes, sinPlan } = ordenadas(filter);
      const cuadernos = store.listNotebooks();
      const vivos = store.listPlans();
      const ciclo = (u: StudyUnit) => leer(u, cuadernos, vivos, filter, false).ciclo;
      // La Propuesta de una recomendación vigente la decide su recomendación: ni «Por decidir» ni la página del plan la listan mientras tanto.
      const deRecomendacion = new Set(store.listRecomendaciones().filter(r => r.estado === 'vigente' && r.propuestaId !== null).map(r => r.propuestaId));
      const proposals = store.listProposals().filter(p => p.status === 'pendiente' && !deRecomendacion.has(p.id));
      return {
        planes: planes.map(p => ({
          id: p.id, revision: p.revision, objetivo: p.goal, estado: p.estado, origen: p.origen,
          hechos: p.elementos.filter(e => e.hecho).length, total: p.elementos.length,
          elementos: p.elementos.map(e => {
            const u = e.unitId ? store.getUnit(e.unitId) : null;
            return {
              id: e.id, tipo: e.tipo, titulo: e.titulo, hecho: e.hecho, fecha: e.fecha ?? null,
              unidad: u && { id: u.id, titulo: u.title, estado: u.status, ciclo: ciclo(u) },
            };
          }),
          cambios: proposals.filter(c => c.planId === p.id && c.author === 'tutor').sort((a, b) => a.createdAt.localeCompare(b.createdAt))
            .map(c => ({ id: c.id, descripcion: c.ops.map(op => describirOp(op, p.elementos)), motivo: c.rationale, caducado: options.caducidad(c) })),
        })),
        sinPlan: sinPlan.map(u => ({ id: u.id, titulo: u.title, propuesta: u.status === 'propuesta', ciclo: ciclo(u) })),
      };
    },

    unidad(unitId, filter) {
      const unit = store.getUnit(unitId);
      if (!unit || !inArea(unit, filter)) throw new StudyError('NOT_FOUND', `La unidad ${unitId} no existe`);
      return leer(unit, store.listNotebooks(), store.listPlans(), filter, true);
    },

    hoy: () => localDate(now(), timeZone),

    pasos(filter) {
      const { enPlan, sinPlan } = ordenadas(filter);
      const cuadernos = store.listNotebooks();
      const vivos = store.listPlans();
      return [...enPlan, ...sinPlan].filter(u => u.status === 'activa').flatMap(u => {
        const { paso } = leer(u, cuadernos, vivos, filter, false);
        return paso ? [{ ...paso, unitId: u.id, titulo: u.title }] : [];
      });
    },
  };
}
