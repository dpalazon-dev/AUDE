import { borradorDeConocimiento } from '../core/a2ui/borrador-de-conocimiento.ts';
import { cierreDeBloque } from '../core/a2ui/cierre-de-bloque.ts';
import { dibujoDelTutor, partesDeDibujo } from '../core/a2ui/dibujo-del-tutor.ts';
import { ofertaDelMargen, partesDeOferta } from '../core/a2ui/oferta-del-margen.ts';
import { recomendacionDelTutor } from '../core/a2ui/recomendacion-del-tutor.ts';
import { describirRecomendacion, empezarDe } from './recomendaciones/descripcion.ts';
import { consejoDe } from './recomendaciones/consejo.ts';
import { esDeLaRecomendacion } from './recomendaciones/registro.ts';
import { propuestaDeCapacidad } from '../core/a2ui/propuesta-de-capacidad.ts';
import { propuestaDeUnidad } from '../core/a2ui/propuesta-de-unidad.ts';
import { cambioDelPlan, esComponenteDeRegistro, propuestaDePlan } from '../core/a2ui/propuestas-del-plan.ts';
import type { A2uiCreateSurface } from '../core/a2ui/protocolo.ts';
import { localDate } from './calendar.ts';
import { parsePdfAnchor } from './documents/citas.ts';
import { formatLinesLocator, parseLinesAnchor } from './documents/lineas.ts';
import type { KbService } from './kb/service.ts';
import { describirOp } from './study/proposals.ts';
import { fields, id, text } from './study/schema.ts';
import type { StudyStore } from './study/store.ts';
import { StudyError, type PlanProposal, type StudyPlan } from './study/types.ts';

/** Proyección de los registros de dominio a superficies A2UI (spec, decisión de cierre 5): el chat y las páginas leen lo
 * mismo, con el estado que tenga el registro al leerlo. Las plantillas son las del núcleo; aquí solo se elige el
 * estado. El aviso de que algo cambió es el de siempre (`estudio-changed`): quien pinta relee. */
export interface Superficies {
  /** `{ componente, id }` → la superficie del registro, o null si ese registro no existe (o no es una propuesta del tutor).
   *  El id es el del plan, el del cambio, el de la unidad (capacidad), `<unidad>:<n>` (cierre) o el del borrador. */
  leer(input: unknown): { surface: A2uiCreateSurface } | null;
}

export function createSuperficies(store: StudyStore, caducidad: (proposal: PlanProposal) => string | null, timeZone: string, kb: Pick<KbService, 'homonimos'>): Superficies {
  function propuesta(planId: string): A2uiCreateSurface | null {
    const plan: StudyPlan | null = store.getPlan(planId);
    // Descartar un plan propuesto lo lleva a la papelera: sin registro vivo, una copia ahí es un plan descartado.
    const descartado = plan ? null : store.getTrashedPlan(planId);
    const registro = plan ?? descartado;
    if (!registro || registro.origen !== 'tutor') return null;
    return propuestaDePlan({
      id: registro.id, revision: registro.revision, objetivo: registro.goal, elementos: registro.elementos,
      estado: descartado ? 'descartado' : registro.estado === 'propuesto' ? 'pendiente' : 'aceptado',
    });
  }

  function cambio(proposalId: string): A2uiCreateSurface | null {
    const proposal = store.getProposal(proposalId);
    if (!proposal || proposal.author !== 'tutor') return null;
    const plan = store.getPlan(proposal.planId);
    const pendiente = proposal.status === 'pendiente';
    return cambioDelPlan({
      id: proposal.id, planId: proposal.planId, objetivo: plan?.goal ?? '', cambios: proposal.ops.map(op => describirOp(op, plan?.elementos ?? [])), motivo: proposal.rationale,
      estado: pendiente ? 'pendiente' : proposal.status === 'aplicada' ? 'aplicado' : proposal.status === 'rechazada' ? 'descartado' : 'caducado',
      caducado: pendiente ? (plan ? caducidad(proposal) : 'el plan ya no existe') : null,
    });
  }

  function capacidad(unitId: string): A2uiCreateSurface | null {
    const unit = store.getUnit(unitId);
    if (!unit?.sugerencia) return null;
    return propuestaDeCapacidad({
      id: unit.id, revision: unit.revision, unidad: unit.title, capacidad: unit.sugerencia.capability, criterio: unit.sugerencia.criterion,
      // Una unidad archivada ya no puede aceptar la sugerencia: la que seguía pendiente se lee como descartada.
      estado: unit.sugerencia.estado === 'pendiente' && unit.status === 'archivada' ? 'descartada' : unit.sugerencia.estado,
    });
  }

  /** La unidad que el tutor propone para la lección: pendiente mientras es `propuesta`, aceptada una vez activa, descartada si se archivó. */
  function unidadPropuesta(unitId: string): A2uiCreateSurface | null {
    const unit = store.getUnit(unitId);
    if (!unit || unit.origin.kind !== 'tutor' || !unit.origin.toolCallId) return null;
    const plan = unit.origin.planId ? store.getPlan(unit.origin.planId) : null;
    // Pendiente, solo se nombra el plan al que de verdad se añadiría (uno activo); resuelta, el que se eligió.
    const nombrado = unit.status === 'propuesta' ? (plan?.estado === 'activo' ? plan : null) : plan;
    // El tema que nombró el tutor: pendiente, solo si sigue siendo un tema sin unidad; resuelta, el que quedó con la unidad.
    const temaId = unit.origin.temaId;
    const elemento = !nombrado || !temaId ? undefined : nombrado.elementos.find(e => (unit.status === 'propuesta' ? e.id === temaId && !e.unitId : e.id === temaId && e.unitId === unit.id));
    const tema = elemento?.tipo === 'tema' ? elemento.titulo : undefined;
    return propuestaDeUnidad({
      id: unit.id, revision: unit.revision, unidad: unit.title, capacidad: unit.capability, criterio: unit.criterion, ...(nombrado ? { plan: nombrado.goal } : {}),
      ...(tema ? { tema } : {}),
      estado: unit.status === 'propuesta' ? 'pendiente' : unit.status === 'activa' ? 'aceptada' : 'descartada',
    });
  }

  function cierre(cierreId: string): A2uiCreateSurface | null {
    const m = /^([A-Za-z0-9_-]+):(\d+)$/.exec(cierreId);
    if (!m) return null;
    const unit = store.getUnit(m[1]!);
    const hecho = store.getHechos(m[1]!)?.hechos[Number(m[2])];
    if (!unit || hecho?.tipo !== 'cierre-bloque') return null;
    return cierreDeBloque({ id: cierreId, unitId: unit.id, unidad: unit.title, fecha: localDate(hecho.fecha, timeZone), delta: hecho.delta, dudas: hecho.dudas,
      // Practicar solo se ofrece con la unidad activa; la ruta es la de `rutaPracticar` (components/estudio/intento.tsx).
      ...(unit.status === 'activa' ? { rutaPracticar: `/practicar/${unit.id}` } : {}) });
  }

  function borrador(draftId: string): A2uiCreateSurface | null {
    const draft = store.getDraft(draftId);
    if (!draft) return null;
    const principal = draft.records[0]!.record as { description?: unknown; sources?: { context?: string; anchor?: string; representation_id?: string }[] };
    const fuente = draft.kind === 'hecho' ? principal.sources?.find(s => s.context) : undefined;
    const pagina = fuente?.anchor ? parsePdfAnchor(fuente.anchor)?.p : undefined;
    const lineas = fuente?.anchor ? parseLinesAnchor(fuente.anchor) : null;
    return borradorDeConocimiento({
      id: draft.id, tipo: draft.kind, origen: draft.origin, estado: draft.status, resumen: draft.summary,
      homonimos: draft.status === 'pendiente' ? kb.homonimos(draft.id) : undefined,
      formulacion: draft.kind !== 'hecho' && typeof principal.description === 'string' ? principal.description : undefined,
      cita: fuente?.context ? {
        texto: fuente.context, pagina,
        // Un texto se cita por líneas; si la cita lleva representación, el texto es una conversión del original y se avisa.
        ...(lineas ? { lineas: formatLinesLocator(lineas), ...(fuente.representation_id ? { convertida: true as const } : {}) } : {}),
      } : undefined,
    });
  }

  function oferta(ofertaId: string): A2uiCreateSurface | null {
    const partes = partesDeOferta(ofertaId);
    const notebook = partes && store.getNotebook(partes.cuadernoId);
    const comentario = notebook?.comments?.find(c => c.id === partes!.comentarioId);
    const propuesta = comentario?.propuestas?.find(p => p.id === partes!.propuestaId);
    if (!partes || !notebook || !comentario || !propuesta) return null;
    // Caduca cuando deja de aplicar (lo mismo que rechaza aceptarla): el comentario se descartó o el párrafo del que cuelga ya no está.
    const caducada = propuesta.estado !== 'pendiente' ? null
      : comentario.state === 'descartado' ? 'El comentario se descartó.'
      : propuesta.tipo === 'recuperacion' && !notebook.blocks.some(b => b.id === comentario.anchor.blockId) ? 'El párrafo de este comentario ya no está en la página.'
      : null;
    const base = { ...partes, estado: propuesta.estado, caducada };
    return ofertaDelMargen(propuesta.tipo === 'recuperacion' ? { ...base, tipo: 'recuperacion', pregunta: propuesta.pregunta, respuesta: propuesta.respuesta }
      : propuesta.tipo === 'hecho' ? { ...base, tipo: 'hecho', afirmacion: propuesta.afirmacion, cita: propuesta.cita, pagina: propuesta.pagina }
      : {
        ...base, tipo: 'conexion', titulo: propuesta.titulo, motivo: propuesta.motivo, destino: propuesta.destino.tipo,
        ruta: propuesta.destino.tipo === 'unidad' ? `/unidad/${encodeURIComponent(propuesta.destino.id)}` : `/cuadernos/${encodeURIComponent(propuesta.destino.id)}`,
      });
  }

  function dibujo(dibujoId: string): A2uiCreateSurface | null {
    const partes = partesDeDibujo(dibujoId);
    const notebook = partes && store.getNotebook(partes.cuadernoId);
    const comentario = notebook?.comments?.find(c => c.id === partes!.comentarioId);
    const d = comentario?.dibujos?.find(x => x.id === partes!.dibujoId);
    // Un comentario descartado se lleva su dibujo, como en la página.
    if (!partes || !comentario || !d || comentario.state === 'descartado') return null;
    return dibujoDelTutor({ ...partes, codigo: d.mermaid, firma: comentario.firma ?? (comentario.persona === 'tutor' ? 'Tutor' : 'Personaje borrado') });
  }

  function recomendacion(recomendacionId: string): A2uiCreateSurface | null {
    const r = store.getRecomendacion(recomendacionId);
    if (!r) return null;
    // De qué habla: la tarea o el hito (o, si ya no está, el plan).
    const { titulo } = describirRecomendacion(store, r);
    // La Propuesta, mientras la recomendación está vigente y el cambio sigue pendiente: sus líneas son las de «Por decidir».
    const cambioPendiente = r.estado === 'vigente' && r.propuestaId ? store.getProposal(r.propuestaId) : null;
    const plan = cambioPendiente?.status === 'pendiente' ? store.getPlan(cambioPendiente.planId) : null;
    // O, en «Cambiar de enfoque», la sugerencia de capacidad y criterio de la unidad: sus dos líneas, y «Aceptar» con la revisión de la unidad.
    const unidad = r.estado === 'vigente' && r.tipo === 'cambiar-enfoque' && r.propuestaId ? store.getUnit(r.propuestaId) : null;
    const sugerencia = unidad?.sugerencia && esDeLaRecomendacion(unidad.sugerencia, r.id) ? unidad.sugerencia : null;
    const propuesta = sugerencia && unidad ? { id: unidad.id, lineas: [`Capacidad: ${sugerencia.capability}`, `Criterio: ${sugerencia.criterion}`], capacidad: { revision: unidad.revision } }
      : cambioPendiente && plan ? { id: cambioPendiente.id, lineas: cambioPendiente.ops.map(op => describirOp(op, plan.elementos)) } : undefined;
    // «Empezar» solo sin Propuesta, mientras está vigente y la unidad sigue activa.
    const empezar = r.estado === 'vigente' && !propuesta ? empezarDe(store, r) : null;
    return recomendacionDelTutor({ id: r.id, estado: r.estado, titulo, tipo: r.tipo, ...consejoDe(r.tipo, titulo, r.motivo.visto), visto: r.motivo.visto, recomendado: r.motivo.recomendado, ...(r.motivo.pasos ? { pasos: r.motivo.pasos } : {}), ...(propuesta ? { propuesta } : {}), ...(empezar ? { empezar } : {}) });
  }

  return {
    leer(input) {
      const r = fields(input, ['componente', 'id'], 'input');
      if (!esComponenteDeRegistro(r.componente)) throw new StudyError('INVALID_INPUT', 'componente no es una superficie de Estudio');
      const clave = r.componente === 'CierreDeBloque' || r.componente === 'OfertaDelMargen' || r.componente === 'DibujoDelTutor' ? text(r.id, 200, 'input.id', { required: true }) : id(r.id, 'input.id');
      const surface = r.componente === 'PropuestaDePlan' ? propuesta(clave)
        : r.componente === 'CambioDelPlan' ? cambio(clave)
        : r.componente === 'PropuestaDeCapacidad' ? capacidad(clave)
        : r.componente === 'PropuestaDeUnidad' ? unidadPropuesta(clave)
        : r.componente === 'CierreDeBloque' ? cierre(clave)
        : r.componente === 'OfertaDelMargen' ? oferta(clave)
        : r.componente === 'DibujoDelTutor' ? dibujo(clave)
        : r.componente === 'RecomendacionDelTutor' ? recomendacion(clave)
        : borrador(clave);
      return surface ? { surface } : null;
    },
  };
}
