import { cambioDelPlan, esComponenteDeRegistro, propuestaDePlan } from '../core/a2ui/propuestas-del-plan.ts';
import type { A2uiCreateSurface } from '../core/a2ui/protocolo.ts';
import { describirOp } from './study/proposals.ts';
import { fields, id } from './study/schema.ts';
import type { StudyStore } from './study/store.ts';
import { StudyError, type PlanProposal, type StudyPlan } from './study/types.ts';

/** Proyección de los registros de dominio a superficies A2UI (spec, decisión de cierre 5): el chat y las páginas leen lo
 * mismo, con el estado que tenga el registro al leerlo. Las plantillas son las del núcleo; aquí solo se elige el
 * estado. El aviso de que algo cambió es el de siempre (`estudio-changed`): quien pinta relee. */
export interface Superficies {
  /** `{ componente, id }` → la superficie del registro, o null si ese registro no existe (o no es una propuesta del tutor). */
  leer(input: unknown): { surface: A2uiCreateSurface } | null;
}

export function createSuperficies(store: StudyStore, caducidad: (proposal: PlanProposal) => string | null): Superficies {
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

  return {
    leer(input) {
      const r = fields(input, ['componente', 'id'], 'input');
      if (!esComponenteDeRegistro(r.componente)) throw new StudyError('INVALID_INPUT', 'componente no es una superficie de Estudio');
      const surface = r.componente === 'PropuestaDePlan' ? propuesta(id(r.id, 'input.id')) : cambio(id(r.id, 'input.id'));
      return surface ? { surface } : null;
    },
  };
}
