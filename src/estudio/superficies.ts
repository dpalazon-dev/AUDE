import { borradorDeConocimiento } from '../core/a2ui/borrador-de-conocimiento.ts';
import { cierreDeBloque } from '../core/a2ui/cierre-de-bloque.ts';
import { propuestaDeCapacidad } from '../core/a2ui/propuesta-de-capacidad.ts';
import { cambioDelPlan, esComponenteDeRegistro, propuestaDePlan } from '../core/a2ui/propuestas-del-plan.ts';
import type { A2uiCreateSurface } from '../core/a2ui/protocolo.ts';
import { localDate } from './assessment/calendar.ts';
import { parsePdfAnchor } from './documents/citas.ts';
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

export function createSuperficies(store: StudyStore, caducidad: (proposal: PlanProposal) => string | null, timeZone: string): Superficies {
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

  function cierre(cierreId: string): A2uiCreateSurface | null {
    const m = /^([A-Za-z0-9_-]+):(\d+)$/.exec(cierreId);
    if (!m) return null;
    const unit = store.getUnit(m[1]!);
    const hecho = store.getHechos(m[1]!)?.hechos[Number(m[2])];
    if (!unit || hecho?.tipo !== 'cierre-bloque') return null;
    return cierreDeBloque({ id: cierreId, unitId: unit.id, unidad: unit.title, fecha: localDate(hecho.fecha, timeZone), delta: hecho.delta, dudas: hecho.dudas });
  }

  function borrador(draftId: string): A2uiCreateSurface | null {
    const draft = store.getDraft(draftId);
    if (!draft) return null;
    const principal = draft.records[0]!.record as { description?: unknown; sources?: { contexto?: string; ancla?: string }[] };
    const fuente = draft.kind === 'hecho' ? principal.sources?.find(s => s.contexto) : undefined;
    const pagina = fuente?.ancla ? parsePdfAnchor(fuente.ancla)?.p : undefined;
    return borradorDeConocimiento({
      id: draft.id, tipo: draft.kind, origen: draft.origin, estado: draft.status, resumen: draft.summary,
      formulacion: draft.kind !== 'hecho' && typeof principal.description === 'string' ? principal.description : undefined,
      cita: fuente?.contexto ? { texto: fuente.contexto, pagina } : undefined,
    });
  }

  return {
    leer(input) {
      const r = fields(input, ['componente', 'id'], 'input');
      if (!esComponenteDeRegistro(r.componente)) throw new StudyError('INVALID_INPUT', 'componente no es una superficie de Estudio');
      const clave = r.componente === 'CierreDeBloque' ? text(r.id, 200, 'input.id', { required: true }) : id(r.id, 'input.id');
      const surface = r.componente === 'PropuestaDePlan' ? propuesta(clave)
        : r.componente === 'CambioDelPlan' ? cambio(clave)
        : r.componente === 'PropuestaDeCapacidad' ? capacidad(clave)
        : r.componente === 'CierreDeBloque' ? cierre(clave)
        : borrador(clave);
      return surface ? { surface } : null;
    },
  };
}
