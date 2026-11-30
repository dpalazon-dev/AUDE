import { localDate } from '../assessment/calendar.ts';
import { fields, id } from '../study/schema.ts';
import { inArea, type AreaFilter } from '../study/areas.ts';
import type { StudyStore } from '../study/store.ts';
import { rejectProposal, retirarPropuesta } from '../study/proposals.ts';
import { StudyError, type ElementoPlan, type PlanProposal, type StudyPlan, type StudyUnit } from '../study/types.ts';
import type { GeneradorDePropuestas, ResultadoDeGenerar } from './propuesta.ts';
import { candidatasDe, mismaClave, objetoDe, ORDEN_DE_TIPOS, RECOMENDADO_CON_PASOS, RECOMENDADO_CON_PROPUESTA_DE_CAPACIDAD, type Candidata } from './catalogo.ts';
import { leerEstado, type FuentesDeEstado, type ResumenDeEstado } from './estado.ts';
import { llevaLaMarca, marcaDeRecomendacion, type RecomendacionTutor } from './registro.ts';

/** Las recomendaciones del tutor en el servidor: el registro de dominio y su ciclo de vida. Detectar, elegir y
 * dosificar es determinista y no usa ningún modelo (spec, «Motor y coste»). Se evalúa por eventos, nunca por un reloj
 * periódico: tras una escritura del dominio, al asentarse un turno, al abrir la aplicación y al cambiar de día local.
 * Las evaluaciones seguidas se agrupan, y una lectura evalúa antes lo que esté pendiente.
 *
 * Las tres recomendaciones piden al modelo económico lo que redactan cuando están a punto de hacerse vigentes (una llamada como mucho por recomendación,
 * con el mismo libro, tope y corte por fallos): el cambio de plan de «Preparar un hito», los pasos de «Planificar una tarea» y el diagnóstico de
 * «Cambiar de enfoque». Sin modelo, o si la llamada falla, la segunda frase es la de plantilla y nada avisa.
 *
 * «Preparar un hito» trae una Propuesta: un cambio de plan del tutor (un `PlanProposal`, el mismo registro de siempre) que el
 * modelo económico redacta cuando la recomendación está a punto de hacerse vigente. La llamada no bloquea nada: mientras dura,
 * la evaluación sigue su camino y la recomendación se hace vigente en cuanto la Propuesta está o la llamada falla (entonces, sin ella).
 *
 * «Cambiar de enfoque» trae, cuando el problema es cómo está definida la unidad, una Propuesta de capacidad y criterio: la sugerencia de la
 * unidad de siempre (`SugerenciaUnidad`), que la recomendación referencia con `propuestaId` = el id de la unidad y que se reconoce como suya por
 * su `chatId` (`recomendacion:<id>`). Aceptarla acepta la recomendación; descartar la recomendación la descarta; si la recomendación caduca,
 * la sugerencia deja de estar pendiente (queda descartada: una sugerencia no tiene estado «obsoleta»). */

/** Una recomendación sin atender caduca a los siete días. */
export const CADUCA_DIAS = 7;
/** Presupuesto de atención (ticket 04): cifras iniciales, en código y no en Ajustes, con presupuesto propio que no descuenta del modo proactivo de Cuadernos.
 * Como mucho tantas nuevas por día local; el tope protege de un disparador defectuoso. */
export const TOPE_POR_DIA = 3;
/** Entre el cierre de una y la vigencia de la siguiente pasa al menos esto. */
export const SEPARACION_MS = 3_600_000;
/** Una nueva no aparece en los segundos siguientes a la última edición de un cuaderno. */
export const SILENCIO_CUADERNO_MS = 8000;
/** Lo que se espera a más eventos antes de evaluar. */
const AGRUPAR_MS = 250;
const DIA_MS = 86_400_000;

export interface DepsRecomendaciones extends Omit<FuentesDeEstado, 'recomendaciones' | 'cambios' | 'hechos' | 'now' | 'timeZone'> {
  /** Redacta el cambio de plan de una recomendación con el modelo económico; nunca lanza. */
  propuestas: GeneradorDePropuestas;
  /** Guarda un cambio de plan del tutor. */
  proponer: (input: unknown) => PlanProposal;
  /** Guarda una sugerencia de capacidad y criterio en una unidad. */
  sugerir: (unitId: string, input: unknown, chatId: string) => StudyUnit;
  /** Por qué un cambio pendiente ya no se puede aplicar, o null. */
  caducidad: (proposal: PlanProposal) => string | null;
  /** El espacio activo, o null con «Todos»: el tutor solo mira ese. */
  filter: () => AreaFilter;
  /** El interruptor «Recomendaciones del tutor» de Ajustes, leído en cada evaluación. */
  activas: () => boolean;
  now: () => string;
  newId: () => string;
  timeZone: string;
  /** Avisa a las pantallas de que una recomendación nació o se cerró. */
  avisar: () => void;
}

/** De qué habla una recomendación aceptada: una tarea, un hito o un tema de su plan, o una unidad. */
export type SobreLoQueHabla = { tipo: 'tarea'; plan: StudyPlan; tarea: ElementoPlan } | { tipo: 'hito'; plan: StudyPlan; hito: ElementoPlan } | { tipo: 'tema'; plan: StudyPlan; tema: ElementoPlan } | { tipo: 'unidad'; unidad: StudyUnit };

export interface Recomendaciones {
  /** Algo cambió: se evalúa en cuanto pasen las evaluaciones seguidas. */
  pedir(): void;
  /** Las vigentes del espacio activo (una por objeto como mucho), por orden de tipos y después por creación; vacío con el interruptor apagado. */
  vigentes(): RecomendacionTutor[];
  /** «Descartar»: se cierra y calla ese tipo sobre su plan hasta que el plan cambie. */
  descartar(input: unknown): RecomendacionTutor;
  /** «Más tarde»: sigue vigente; queda anotado cuándo la dejó para luego. */
  aplazar(input: unknown): RecomendacionTutor;
  /** El spotlight se abrió: queda anotado (la primera vez); sigue vigente. */
  mostrada(input: unknown): RecomendacionTutor;
  /** «Hablarlo»: la marca aceptada con la conversación que se abre y devuelve de qué habla. */
  aceptar(recomendacionId: string, chatId: string): { recomendacion: RecomendacionTutor; sobre: SobreLoQueHabla };
  /** Pone al día las recomendaciones con lo decidido sobre su Propuesta (en la página del plan, en «Por decidir»...): se llama antes de decidirla. */
  sincronizar(): void;
  detener(): void;
}

export function createRecomendaciones(store: StudyStore, deps: DepsRecomendaciones): Recomendaciones {
  const { now } = deps;
  const fuentes: FuentesDeEstado = { ...deps, recomendaciones: () => store.listRecomendaciones(), cambios: () => store.listProposals(), hechos: unitId => store.getHechos(unitId)?.hechos ?? [] };
  /** Lo que el modelo devolvió para (plan, hito, revisión del plan) hoy: no se paga dos veces lo mismo en el día, ni aunque la recomendación caduque
   * por espacio, ajuste o desaparición y la candidata vuelva. Y las claves que tienen la llamada en vuelo. */
  const generadas = new Map<string, { dia: string; generada: ResultadoDeGenerar }>();
  const enVuelo = new Set<string>();
  const claveDe = (c: Candidata) => {
    // Un plan cambia con su revisión; una unidad, con su definición y con lo que se vio de sus intentos (la sugerencia que se guarda también sube su revisión: no sirve).
    if (c.ancla.tipo === 'unidad') { const u = store.getUnit(c.ancla.id); return `${c.tipo}:${c.ancla.id}::${u?.capability ?? ''}|${u?.criterion ?? ''}|${c.motivo.visto}`; }
    return `${c.tipo}:${c.ancla.id}:${c.elementoId ?? ''}:${store.getPlan(c.ancla.id)?.revision ?? 0}`;
  };
  let pendiente = false;
  let detenido = false;
  let diaEvaluado: string | null = null;
  /** Para registrar un fallo repetido una sola vez. */
  let ultimoFallo = '';
  let agrupar: ReturnType<typeof setTimeout> | undefined;
  let cambioDeDia: ReturnType<typeof setTimeout> | undefined;
  /** El aviso de un solo disparo para cuando termine una espera que ningún otro evento anuncia (la hora de separación, los ocho segundos del cuaderno). */
  let reintento: ReturnType<typeof setTimeout> | undefined;

  const hoy = () => localDate(now(), deps.timeZone);

  function guardar(r: RecomendacionTutor, cambios: Partial<RecomendacionTutor>): RecomendacionTutor {
    return store.saveRecomendacion({ ...r, ...cambios, revision: r.revision + 1 }, r.revision);
  }

  function existente(value: unknown): RecomendacionTutor {
    const r = store.getRecomendacion(id(value, 'input.id'));
    if (!r) throw new StudyError('NOT_FOUND', 'La recomendación no existe');
    return r;
  }

  function vigenteDe(r: RecomendacionTutor): RecomendacionTutor {
    if (r.estado !== 'vigente') throw new StudyError('INVALID_TRANSITION', 'Esta recomendación ya no está vigente');
    return r;
  }

  /** Descartar y caducar por tiempo callan ese tipo sobre su objeto hasta que cambie su evidencia: en un plan, el plan
   * editado o una conversación con actividad posterior al cierre sobre la tarea que nombraba la recomendación; en una
   * unidad, un intento calificado después del cierre; en un hito, además, un intento calificado nuevo en la unidad de un elemento débil que citó. */
  function silenciada(candidata: { tipo: RecomendacionTutor['tipo']; ancla: { tipo: string; id: string } }, estado: ResumenDeEstado, cerradas: RecomendacionTutor[]): boolean {
    return cerradas.some(r => {
      if (r.tipo !== candidata.tipo || r.ancla.id !== candidata.ancla.id || r.cerradaEn === null) return false;
      // Aceptar (aceptar la Propuesta o «Hablarlo») da la unidad por atendida hasta que haya un intento calificado nuevo.
      if (!(r.estado === 'descartada' || (r.estado === 'caducada' && r.caducidad === 'tiempo') || (r.estado === 'aceptada' && r.ancla.tipo === 'unidad'))) return false;
      const cierre = r.cerradaEn;
      if (r.ancla.tipo === 'unidad') {
        const unidad = estado.unidades.find(u => u.id === r.ancla.id);
        return !!unidad && !unidad.intentos.some(i => i.congeladoEn > cierre);
      }
      const plan = estado.planes.find(p => p.id === r.ancla.id);
      if (!plan || plan.actualizado > cierre || estado.conversaciones.some(c => c.planId === plan.id && c.elementoId === r.elementoId && c.actualizada > cierre)) return false;
      // «Preparar un hito» también mira lo que citó: un intento calificado nuevo en la unidad de uno de sus elementos débiles es evidencia nueva.
      const unidades = new Set(plan.elementos.filter(e => r.filas.includes(e.id) && e.unitId !== null).map(e => e.unitId));
      return !estado.unidades.some(u => unidades.has(u.id) && u.intentos.some(i => i.congeladoEn > cierre));
    });
  }

  /** Lo que impide ahora que una nueva se haga vigente: null si nada; si no, los milisegundos tras los que reintentar, o 0
   * si solo lo libera un evento que ya llega (terminar el intento o el turno, o el cambio de día). Un cierre por cambio de
   * espacio o por apagar el interruptor no cuenta para la separación: no es David dejando de atender, y el tope por día sí lo cuenta. */
  function bloqueo(ahora: string, todas: RecomendacionTutor[]): number | null {
    if (store.listAttempts().some(a => a.status === 'open' || a.status === 'frozen')) return 0;
    if (fuentes.sesiones().some(s => s.busy)) return 0;
    const t = Date.parse(ahora);
    const editado = Math.max(0, ...store.listNotebooks().map(n => Date.parse(n.updatedAt)));
    if (t - editado < SILENCIO_CUADERNO_MS) return editado + SILENCIO_CUADERNO_MS - t;
    const dia = localDate(ahora, deps.timeZone);
    if (todas.filter(r => localDate(r.creadaEn, deps.timeZone) === dia).length >= TOPE_POR_DIA) return 0;
    const cierre = Math.max(0, ...todas.filter(r => r.cerradaEn !== null && !(r.estado === 'caducada' && (r.caducidad === 'espacio' || r.caducidad === 'ajuste'))).map(r => Date.parse(r.cerradaEn!)));
    return t - cierre < SEPARACION_MS ? cierre + SEPARACION_MS - t : null;
  }

  /** Caduca las vigentes que ya no se justifican o llevan siete días, y da vigencia a las candidatas de los objetos que no tienen vigente, hasta el tope del día. */
  function evaluar(): boolean {
    // Apagado y sin ninguna vigente que retirar, no hay nada que hacer: no se lee el estado en cada evento.
    if (!deps.activas() && !store.listRecomendaciones().some(r => r.estado === 'vigente')) return false;
    const estado = leerEstado(fuentes, deps.filter());
    // Apagado, no hay candidatas: la vigente se retira como caducada (nunca descartada, así que no calla nada) y no nace ninguna.
    const activas = deps.activas();
    const candidatas = activas ? candidatasDe(estado) : [];
    let cambio = false;
    for (const r of estado.recomendaciones.filter(x => x.estado === 'vigente')) {
      const vencida = Date.parse(estado.ahora) - Date.parse(r.creadaEn) >= CADUCA_DIAS * DIA_MS;
      if (!vencida && candidatas.some(c => mismaClave(c, r))) continue;
      // El interruptor apagado manda; después el tiempo; si no, un espacio que ya no es el activo se distingue de un disparador que dejó de cumplirse.
      guardar(r, { estado: 'caducada', cerradaEn: estado.ahora, caducidad: !activas ? 'ajuste' : vencida ? 'tiempo' : !inArea(r, deps.filter()) ? 'espacio' : 'disparador' });
      // Si caduca la recomendación, su Propuesta caduca con ella.
      retirar(r, estado.ahora);
      cambio = true;
    }
    // Lo generado en días anteriores no vale.
    for (const [clave, { dia }] of [...generadas]) if (dia !== estado.hoy) generadas.delete(clave);
    const todas = store.listRecomendaciones();
    const cerradas = todas.filter(r => r.estado !== 'vigente');
    // Como mucho una vigente por objeto: el objeto que ya tiene una espera a que se cierre, y de los demás nace la primera candidata del orden.
    const ocupados = new Set(todas.filter(r => r.estado === 'vigente').map(objetoDe));
    const elegidas = candidatas.filter(c => {
      if (silenciada(c, estado, cerradas) || ocupados.has(objetoDe(c))) return false;
      ocupados.add(objetoDe(c));
      return true;
    });
    if (elegidas.length === 0) return cambio;
    const espera = bloqueo(estado.ahora, todas);
    if (espera !== null) {
      // Las candidatas no se guardan: esperan y se hacen vigentes en cuanto nada las frene, con el estado de entonces.
      if (espera > 0) { clearTimeout(reintento); reintento = setTimeout(pedir, espera); reintento.unref?.(); }
      return cambio;
    }
    const creadasHoy = todas.filter(r => localDate(r.creadaEn, deps.timeZone) === estado.hoy).length;
    for (const candidata of elegidas.slice(0, Math.max(TOPE_POR_DIA - creadasHoy, 0))) {
      // Todas esperan a lo que redacta el modelo (el cambio, los pasos, el diagnóstico): se pide ahora, sin esperar aquí, y vuelve a evaluarse cuando llegue.
      const recomendacionId = deps.newId();
      const clave = claveDe(candidata);
      // El cambio de «Priorizar un área» ya viene hecho por código: ni modelo ni libro.
      const hecha = candidata.cambio ? { generada: { resultado: 'propuesta', ...candidata.cambio } as ResultadoDeGenerar } : generadas.get(clave);
      if (!hecha) { if (!enVuelo.has(clave)) lanzarGeneracion(candidata, clave, estado); continue; }
      // Se conserva para reutilizarla si esta recomendación se cierra y la candidata vuelve con la misma clave; sin llamada no hay nada que guardar.
      if (hecha.generada.resultado === 'no-llamado') generadas.delete(clave);
      const propuestaId = crearPropuesta(candidata, hecha.generada, recomendacionId);
      const { definicion: _definicion, cambio: _cambio, ...registro } = candidata;
      registro.motivo = conLoRedactado(registro.motivo, hecha.generada, propuestaId);
      store.saveRecomendacion({
        id: recomendacionId, revision: 1, ...registro, estado: 'vigente', creadaEn: estado.ahora, cerradaEn: null, aplazadaEn: null, mostradaEn: null, caducidad: null, conversacionId: null, propuestaId,
      }, null);
      cambio = true;
    }
    return cambio;
  }

  /** La segunda frase de la recomendación con lo que redactó el modelo: los pasos (con su frase de introducción), el diagnóstico o, con una Propuesta de
   * capacidad y criterio sin diagnóstico, la frase corta que apunta a ella. Sin nada de eso, la de plantilla. */
  function conLoRedactado(motivo: Candidata['motivo'], generada: ResultadoDeGenerar, propuestaId: string | null): Candidata['motivo'] {
    if (generada.resultado === 'pasos') return { ...motivo, recomendado: RECOMENDADO_CON_PASOS, pasos: generada.pasos };
    if (generada.resultado === 'diagnostico') return { ...motivo, recomendado: generada.diagnostico };
    if (generada.resultado === 'capacidad' && generada.diagnostico) return { ...motivo, recomendado: generada.diagnostico };
    // Con Propuesta, la segunda frase es corta y apunta a ella; sin ella, el texto de siempre.
    return propuestaId && generada.resultado === 'capacidad' ? { ...motivo, recomendado: RECOMENDADO_CON_PROPUESTA_DE_CAPACIDAD } : motivo;
  }

  /** Pide al modelo económico lo que la recomendación lleva (el cambio de plan, los pasos, el diagnóstico con la capacidad y el criterio) sin bloquear: al terminar, con ello o sin ello, se vuelve a evaluar. */
  function lanzarGeneracion(candidata: Candidata, clave: string, estado: ResumenDeEstado): void {
    const plan = candidata.ancla.tipo === 'plan' ? store.getPlan(candidata.ancla.id) : null;
    const unidad = candidata.tipo === 'cambiar-enfoque' ? store.getUnit(candidata.ancla.id) : null;
    const intentos = estado.unidades.find(u => u.id === candidata.ancla.id)?.intentos ?? [];
    // Una tarea no lleva unidad propia: se toma la del tema con unidad que la precede más de cerca en el plan, si sigue activa.
    const indiceDeLaTarea = plan?.elementos.findIndex(e => e.id === candidata.elementoId) ?? -1;
    const vinculadaId = plan?.elementos.slice(0, Math.max(indiceDeLaTarea, 0)).reverse().find(e => e.tipo === 'tema' && e.unitId)?.unitId;
    const unidadVinculada = vinculadaId ? store.getUnit(vinculadaId) : null;
    const vinculada = unidadVinculada?.status === 'activa' ? unidadVinculada : null;
    const generar = plan ? (candidata.tipo === 'planificar-tarea'
      ? deps.propuestas.pasos(candidata, plan, vinculada ? { unidad: vinculada, intentos: estado.unidades.find(u => u.id === vinculada.id)?.intentos ?? [] } : null)
      : deps.propuestas.generar(candidata, plan)) : unidad ? deps.propuestas.diagnosticar(candidata, unidad, intentos) : null;
    if (!generar) { generadas.set(clave, { dia: hoy(), generada: { resultado: 'no-llamado' } }); pedir(); return; }
    enVuelo.add(clave);
    void generar.catch((): ResultadoDeGenerar => ({ resultado: 'fallo' })).then(resultado => {
      enVuelo.delete(clave);
      // Cerrar la aplicación a mitad de la llamada no deja nada guardado: la próxima vez se pide de nuevo.
      if (detenido || resultado.resultado === 'abortado') return;
      generadas.set(clave, { dia: hoy(), generada: resultado });
      pedir();
    });
  }

  /** El registro de la Propuesta de una recomendación que se hace vigente (un cambio del tutor, o la sugerencia de la unidad), o null si no hay Propuesta (o ya no encaja). */
  function crearPropuesta(candidata: Candidata, generada: ResultadoDeGenerar, recomendacionId: string): string | null {
    try {
      if (generada.resultado === 'propuesta') return deps.proponer({ planId: candidata.ancla.id, ops: generada.ops, rationale: generada.rationale }).id;
      if (generada.resultado === 'capacidad') return deps.sugerir(candidata.ancla.id, { capability: generada.capacidad, criterion: generada.criterio }, marcaDeRecomendacion(recomendacionId)).id;
    } catch { /* ya no encaja: la recomendación sale sin Propuesta */ }
    return null;
  }

  /** La sugerencia de la unidad, si es la Propuesta de esta recomendación. */
  function sugerenciaDe(r: RecomendacionTutor): { unidad: StudyUnit; sugerencia: NonNullable<StudyUnit['sugerencia']> } | null {
    const unidad = r.propuestaId ? store.getUnit(r.propuestaId) : null;
    return unidad?.sugerencia && llevaLaMarca(unidad.sugerencia, r.id) ? { unidad, sugerencia: unidad.sugerencia } : null;
  }

  /** La sugerencia de la recomendación deja de esperar a David (descartada) sin tocar la capacidad ni el criterio de la unidad. */
  function cerrarSugerencia(r: RecomendacionTutor, instante: string): void {
    const suya = sugerenciaDe(r);
    if (!suya || suya.sugerencia.estado !== 'pendiente') return;
    store.saveUnit({ ...suya.unidad, revision: suya.unidad.revision + 1, updatedAt: instante, sugerencia: { ...suya.sugerencia, estado: 'descartada' } }, suya.unidad.revision);
  }

  /** Retira la Propuesta de una recomendación que caduca. */
  function retirar(r: RecomendacionTutor, instante: string): void {
    if (!r.propuestaId) return;
    if (r.tipo === 'cambiar-enfoque') cerrarSugerencia(r, instante); else retirarPropuesta(store, r.propuestaId, instante);
  }

  /** Una decisión sobre la Propuesta vale para la recomendación vigente que la trae: aplicarla la acepta, descartarla la descarta y, si
   * caduca (otro cambio tocó sus elementos), la recomendación caduca con ella. Se mira donde sea que David la decidiera. */
  function sincronizar(): boolean {
    let cambio = false;
    for (const r of store.listRecomendaciones().filter(x => x.estado === 'vigente' && x.propuestaId !== null)) {
      if (r.tipo === 'cambiar-enfoque') { cambio = sincronizarCapacidad(r) || cambio; continue; }
      const propuesta = store.getProposal(r.propuestaId!);
      if (propuesta?.status === 'pendiente') {
        // Los lugares del cambio son posicionales: si el plan cambió desde que se redactó, ya no apunta a donde el modelo quiso.
        const cambiado = store.getPlan(propuesta.planId)?.revision !== propuesta.baseRevision;
        if (!cambiado && deps.caducidad(propuesta) === null) continue;
        retirarPropuesta(store, propuesta.id, now());
        guardar(r, { estado: 'caducada', cerradaEn: now(), caducidad: 'disparador' });
      } else if (propuesta?.status === 'aplicada') guardar(r, { estado: 'aceptada', cerradaEn: propuesta.decidedAt ?? now() });
      else if (propuesta?.status === 'rechazada') guardar(r, { estado: 'descartada', cerradaEn: propuesta.decidedAt ?? now() });
      else guardar(r, { estado: 'caducada', cerradaEn: propuesta?.decidedAt ?? now(), caducidad: 'disparador' });
      cambio = true;
    }
    return cambio;
  }

  /** Lo mismo para la sugerencia de capacidad y criterio: aceptada = recomendación aceptada, descartada = descartada, y si ya no es la suya (la sustituyó otra) o la unidad se archivó, caduca. */
  function sincronizarCapacidad(r: RecomendacionTutor): boolean {
    const suya = sugerenciaDe(r);
    if (suya && suya.unidad.status !== 'archivada') {
      if (suya.sugerencia.estado === 'pendiente') return false;
      guardar(r, suya.sugerencia.estado === 'aceptada' ? { estado: 'aceptada', cerradaEn: now() } : { estado: 'descartada', cerradaEn: now() });
      return true;
    }
    cerrarSugerencia(r, now());
    guardar(r, { estado: 'caducada', cerradaEn: now(), caducidad: 'disparador' });
    return true;
  }

  /** Evalúa lo pendiente, y lo que el cambio de día deja pendiente aunque su evento no haya llegado. */
  function alDia(): void {
    if (detenido) return;
    let cambio = false;
    try { cambio = sincronizar(); } catch (error) { console.error('[estudio] No se pudo sincronizar la Propuesta de una recomendación del tutor:', error); }
    // Una recomendación cerrada deja sitio a la siguiente: se evalúa en esta misma pasada.
    if (cambio) pendiente = true;
    const dia = hoy();
    if (dia !== diaEvaluado) pendiente = true;
    if (!pendiente) return;
    pendiente = false;
    diaEvaluado = dia;
    // Un fallo al evaluar no debe tumbar la lectura ni el proceso: el siguiente evento lo reintenta. Queda en el registro del servidor.
    try { cambio = evaluar() || cambio; ultimoFallo = ''; } catch (error) {
      const mensaje = error instanceof Error ? error.message : String(error);
      if (mensaje !== ultimoFallo) console.error('[estudio] No se pudieron evaluar las recomendaciones del tutor:', error);
      ultimoFallo = mensaje;
    }
    if (cambio) deps.avisar();
  }

  function pedir(): void {
    if (detenido) return;
    pendiente = true;
    if (agrupar) return;
    agrupar = setTimeout(() => { agrupar = undefined; alDia(); }, AGRUPAR_MS);
    agrupar.unref?.();
  }

  /** Milisegundos transcurridos del día local en ese instante. */
  function msDelDiaLocal(instante: number): number {
    const partes = new Intl.DateTimeFormat('en-GB', { timeZone: deps.timeZone, hourCycle: 'h23', hour: 'numeric', minute: 'numeric', second: 'numeric' }).formatToParts(instante);
    const [h, m, s] = (['hour', 'minute', 'second'] as const).map(t => Number(partes.find(p => p.type === t)?.value ?? 0));
    return ((h! * 60 + m!) * 60 + s!) * 1000;
  }

  /** El evento de cambio de día local: un solo aviso hasta la siguiente medianoche, que vuelve a armarse. En un cambio de
   * hora el día dura 23 o 25 horas: se corrige el instante estimado con el desfase que tenga la hora local de destino. */
  function armarCambioDeDia(): void {
    const ahora = Date.parse(now());
    let medianoche = ahora + DIA_MS - msDelDiaLocal(ahora);
    for (let i = 0; i < 2; i++) {
      const hora = msDelDiaLocal(medianoche);
      medianoche += hora < DIA_MS / 2 ? -hora : DIA_MS - hora;
    }
    cambioDeDia = setTimeout(() => { pedir(); armarCambioDeDia(); }, Math.max(medianoche - ahora, 0) + 1000);
    cambioDeDia.unref?.();
  }

  // La apertura de la aplicación es un evento más; el siguiente cambio de día ya queda esperándose.
  armarCambioDeDia();
  pedir();

  return {
    pedir,

    vigentes() {
      alDia();
      // Con el interruptor apagado no se sirve ninguna, aunque quede una guardada (p. ej. si evaluar falló al retirarla).
      if (!deps.activas()) return [];
      return store.listRecomendaciones().filter(r => r.estado === 'vigente' && inArea(r, deps.filter()))
        .sort((a, b) => ORDEN_DE_TIPOS.indexOf(a.tipo) - ORDEN_DE_TIPOS.indexOf(b.tipo) || a.creadaEn.localeCompare(b.creadaEn));
    },

    descartar(input) {
      sincronizar();
      const r = vigenteDe(existente(fields(input, ['id'], 'input').id));
      // Descartar la recomendación rechaza su Propuesta.
      if (r.tipo === 'cambiar-enfoque') cerrarSugerencia(r, now());
      else if (r.propuestaId && store.getProposal(r.propuestaId)?.status === 'pendiente') rejectProposal(store, r.propuestaId, now());
      return guardar(r, { estado: 'descartada', cerradaEn: now() });
    },

    aplazar(input) {
      sincronizar();
      const r = vigenteDe(existente(fields(input, ['id'], 'input').id));
      return r.aplazadaEn ? r : guardar(r, { aplazadaEn: now() });
    },

    mostrada(input) {
      sincronizar();
      const r = vigenteDe(existente(fields(input, ['id'], 'input').id));
      return r.mostradaEn ? r : guardar(r, { mostradaEn: now() });
    },

    aceptar(recomendacionId, chatId) {
      alDia();
      const r = vigenteDe(existente(recomendacionId));
      let sobre: SobreLoQueHabla;
      if (r.ancla.tipo === 'unidad') {
        const unidad = store.getUnit(r.ancla.id);
        if (!unidad || unidad.status !== 'activa') throw new StudyError('NOT_FOUND', 'La unidad de esta recomendación ya no está activa');
        sobre = { tipo: 'unidad', unidad };
      } else {
        const plan = store.getPlan(r.ancla.id);
        const tarea = plan?.elementos.find(e => e.id === r.elementoId);
        if (!plan || !tarea) throw new StudyError('NOT_FOUND', r.tipo === 'preparar-hito' || r.tipo === 'plan-en-riesgo' ? 'El hito de esta recomendación ya no está en el plan' : r.tipo === 'priorizar-area' ? 'El tema de esta recomendación ya no está en el plan' : 'La tarea de esta recomendación ya no está en el plan');
        sobre = r.tipo === 'preparar-hito' || r.tipo === 'plan-en-riesgo' ? { tipo: 'hito', plan, hito: tarea } : r.tipo === 'priorizar-area' ? { tipo: 'tema', plan, tema: tarea } : { tipo: 'tarea', plan, tarea };
      }
      return { recomendacion: guardar(r, { estado: 'aceptada', cerradaEn: now(), conversacionId: chatId }), sobre };
    },

    sincronizar() {
      if (sincronizar()) { pendiente = true; deps.avisar(); }
    },

    detener() {
      detenido = true;
      clearTimeout(agrupar);
      clearTimeout(cambioDeDia);
      clearTimeout(reintento);
    },
  };
}
