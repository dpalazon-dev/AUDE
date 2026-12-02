import { daysBetween } from '../assessment/calendar.ts';
import { accessFromCue } from '../practice/policy.ts';
import type { FailureType } from '../practice/types.ts';
import { VENTANA_DIAS } from './estado.ts';
import type { ElementoDelPlan, IntentoEnEstado, PlanEnEstado, ResumenDeEstado, UnidadEnEstado } from './estado.ts';
import type { PlanOp } from '../study/types.ts';
import type { AnclaRecomendacion, MotivoRecomendacion, RecomendacionTutor, TipoRecomendacion } from './registro.ts';

/** El catálogo: qué recomendaciones merecen existir sobre un resumen de estado. Es determinista y no usa ningún modelo;
 * el motivo sale de una plantilla por tipo que cita la evidencia. Cada tipo nuevo añade aquí su disparador. */

/** Una recomendación que el estado justifica, antes de ser un registro. */
export interface Candidata {
  tipo: TipoRecomendacion;
  ancla: AnclaRecomendacion;
  elementoId: string | null;
  filas: string[];
  areaId: string | null;
  motivo: MotivoRecomendacion;
  /** «Cambiar de enfoque» cuyo problema es cómo está definida la unidad: trae una Propuesta de capacidad y criterio. No es parte del registro. */
  definicion?: true;
  /** «Priorizar un área» trae su cambio del plan ya redactado por código: no se pide a ningún modelo y no es parte del registro. */
  cambio?: { ops: PlanOp[]; rationale: string };
}

type Clave = Pick<RecomendacionTutor, 'tipo' | 'ancla' | 'elementoId'>;

/** Lo mismo que otra: el mismo tipo sobre el mismo objeto. Su disparador sigue cumpliéndose mientras haya una candidata con su clave. */
export const mismaClave = (a: Clave, b: Clave): boolean => a.tipo === b.tipo && a.ancla.id === b.ancla.id && a.elementoId === b.elementoId;

/** Con pasos redactados por el modelo, la segunda frase solo los introduce; los pasos van aparte, en una lista numerada. */
export const RECOMENDADO_CON_PASOS = 'Te propongo abordarla así; si quieres afinarlo, lo hablamos.';

/** «Planificar una tarea»: la primera Tarea pendiente en el orden de un plan activo, si no hay conversación sobre ella en
 * las últimas cuatro semanas. El motivo dice cómo abordarla, nunca qué toca: eso es del paso propuesto. */
function planificarTarea(estado: ResumenDeEstado): Candidata[] {
  return estado.planes.flatMap(plan => {
    const tarea = plan.pendientes.find(e => e.tipo === 'tarea');
    if (!tarea || estado.conversaciones.some(c => c.planId === plan.id && c.elementoId === tarea.id)) return [];
    return [{
      tipo: 'planificar-tarea' as const, ancla: { tipo: 'plan' as const, id: plan.id }, elementoId: tarea.id, filas: [], areaId: plan.areaId,
      motivo: {
        visto: `«${tarea.titulo}» sigue pendiente en «${plan.objetivo}» y no tiene una conversación abierta desde aquí en las últimas cuatro semanas.`,
        recomendado: 'Te recomiendo plantearla con el tutor antes de empezar: qué pide exactamente, en qué partes dividirla y cómo comprobarás que está hecha.',
      },
    }];
  });
}

/** «Cambiar de enfoque en una unidad»: el patrón persiste a pesar del regulador. Se mira la historia de práctica de la
 * unidad entera y, en ella, sus últimos intentos calificados. Las cifras son iniciales y ajustables. */
export const INTENTOS_DEL_PATRON = 3;
/** Desde este nivel de la escalera de pistas (4: información parcial, 5: reconocimiento, 6: fuente abierta) el acceso es flojo. */
export const NIVEL_DE_PISTA_ALTO = 4;
/** «Confianza muy por encima del juicio»: la confianza (0–100) menos el juicio (la fidelidad valorada, 0–3, llevada a 0–100) llega a esta diferencia. */
export const DIFERENCIA_DE_CONFIANZA = 50;

/** Los tipos de fallo que apuntan a cómo está definida la unidad, no a cómo la practica quien estudia: no distinguir unas ideas de otras o no dar con la
 * forma de lo que se pide son síntomas de una capacidad o un criterio difusos. Cuando los tres últimos intentos fallan en uno de ellos, la
 * recomendación trae una Propuesta de capacidad y criterio. Cifra inicial, ajustable. */
export const FALLOS_DE_DEFINICION: readonly FailureType[] = ['discriminacion', 'estructural'];

/** El juicio de quien estudia sobre su intento en la misma escala que la confianza: 0 → 0 … 3 → 100. */
const juicioDe = (i: IntentoEnEstado): number => (i.fidelidad * 100) / 3;

const FALLO_EN_PALABRAS: Record<FailureType, string> = {
  acceso: 'acceder a lo que sabes', precision: 'la precisión', estructural: 'la estructura',
  discriminacion: 'distinguir unas ideas de otras', aplicacion: 'aplicarlo a un caso', transferencia: 'llevarlo a un contexto nuevo',
};

/** Las palabras con que quien estudia valora un intento al contrastar (fidelidad 0–3). */
const FIDELIDAD_EN_PALABRAS = ['No lo tenía', 'Errores importantes', 'Incompleto', 'Completo'];

type Patron = (recientes: IntentoEnEstado[], unidad: UnidadEnEstado, fechas: string) => string | null;

/** Los patrones, en orden de preferencia: el primero que se cumple da el motivo. Ninguno habla de tipos de tarea: eso es del regulador. */
const PATRONES: Patron[] = [
  (r, u, fechas) => {
    const fallo = r[0]!.fallo;
    return fallo !== null && r.every(i => i.fallo === fallo)
      ? `Los tres últimos intentos de «${u.titulo}» (${fechas}) fallaron en lo mismo: ${FALLO_EN_PALABRAS[fallo]}.` : null;
  },
  (r, u, fechas) => r.every(i => i.pistas >= NIVEL_DE_PISTA_ALTO)
    ? `Los tres últimos intentos de «${u.titulo}» (${fechas}) necesitaron pistas de nivel ${NIVEL_DE_PISTA_ALTO} o más: información parcial, reconocimiento o abrir la fuente.` : null,
  (r, u, fechas) => r.every(i => i.confianza - juicioDe(i) >= DIFERENCIA_DE_CONFIANZA)
    ? `En los tres últimos intentos de «${u.titulo}» (${fechas}) dijiste estar seguro al ${r.map(i => `${i.confianza} %`).join(', ')} y los valoraste como ${r.map(i => `«${FIDELIDAD_EN_PALABRAS[i.fidelidad]}»`).join(', ')}.` : null,
];

const RECOMENDADO_DEL_ENFOQUE = 'Te recomiendo cambiar de enfoque fuera de la práctica: leerla en otra fuente, ver ejemplos resueltos o repasarla en una conversación con el tutor; y, si el problema es la definición, revisar la capacidad y el criterio.';

/** Con una Propuesta de capacidad y criterio, la segunda frase es corta y apunta a ella. */
export const RECOMENDADO_CON_PROPUESTA_DE_CAPACIDAD = 'Te propongo precisar la capacidad y el criterio de la unidad; acéptalo si te encaja, o háblalo con el tutor.';

function cambiarEnfoque(estado: ResumenDeEstado): Candidata[] {
  return estado.unidades.flatMap(unidad => {
    if (unidad.intentos.length < INTENTOS_DEL_PATRON) return [];
    const recientes = unidad.intentos.slice(-INTENTOS_DEL_PATRON);
    const fechas = recientes.map(i => i.abiertoEn.slice(0, 10)).join(', ');
    // Sin apilar: si la unidad ya tiene una sugerencia de capacidad y criterio esperando a quien estudia, esa decisión ya está en «Por decidir».
    if (unidad.sugerenciaPendiente) return [];
    const visto = PATRONES.map(patron => patron(recientes, unidad, fechas)).find(motivo => motivo !== null);
    const fallo = recientes[0]!.fallo;
    const definicion = fallo !== null && FALLOS_DE_DEFINICION.includes(fallo) && recientes.every(i => i.fallo === fallo);
    return visto ? [{
      tipo: 'cambiar-enfoque' as const, ancla: { tipo: 'unidad' as const, id: unidad.id }, elementoId: null, filas: [], areaId: unidad.areaId,
      motivo: { visto, recomendado: RECOMENDADO_DEL_ENFOQUE }, ...(definicion ? { definicion: true as const } : {}),
    }] : [];
  });
}

/** «Preparar un hito»: un Hito con fecha en los próximos días con trabajo flojo antes de él en el plan.
 * Cuántos días locales de antelación: el hito de hoy cuenta y el de ayer no; a 14 días sí y a 15 no. Cifra inicial, ajustable. */
export const DIAS_DE_ANTELACION = 14;
/** Cuántos elementos débiles se nombran en el motivo; el resto se cuenta (ya están resaltados en la página). */
const DEBILES_NOMBRADOS = 2;

/** Lo débil, con lo que el dominio ya expone: un tema sin trabajar es el que aún no tiene unidad; una unidad sin práctica con éxito es la
 * activa del tema sin ningún intento calificado con acceso pleno (sin pistas de nivel 1 o más) y fidelidad 3, el mismo éxito que cuenta el regulador.
 * Un tema hecho, una tarea u otro hito no entran, ni el tema cuya unidad está archivada (Quien estudia ya la dejó). */
type Debil = { elemento: ElementoDelPlan; motivo: 'sin-trabajar' | 'sin-exito' };

function debilesDe(elemento: ElementoDelPlan, estado: ResumenDeEstado): Debil | null {
  if (elemento.tipo !== 'tema' || elemento.hecho) return null;
  if (elemento.unitId === null) return { elemento, motivo: 'sin-trabajar' };
  const unidad = estado.unidades.find(u => u.id === elemento.unitId);
  return unidad && !unidad.intentos.some(i => accessFromCue(i.pistas) === 3 && i.fidelidad === 3) ? { elemento, motivo: 'sin-exito' } : null;
}

const enPalabras = (titulos: string[]): string => {
  const nombrados = titulos.slice(0, DEBILES_NOMBRADOS).map(t => `«${t}»`);
  const resto = titulos.length - nombrados.length;
  const lista = resto > 0 ? [...nombrados, `${resto} más`] : nombrados;
  return lista.length > 1 ? `${lista.slice(0, -1).join(', ')} y ${lista.at(-1)}` : lista[0]!;
};

/** El primer hito (por fecha) de un plan que cumple el disparador, con sus elementos débiles. */
function hitoPreparable(plan: PlanEnEstado, estado: ResumenDeEstado, repetidos: () => Set<string>): { hito: ElementoDelPlan; dias: number; debiles: Debil[] } | null {
  const candidatos = plan.elementos.flatMap((hito, indice) => {
    if (hito.tipo !== 'hito' || hito.hecho || hito.fecha === null) return [];
    // Con una conversación abierta desde su recomendación en las últimas cuatro semanas, ya se habló de este hito.
    if (estado.conversaciones.some(c => c.planId === plan.id && c.elementoId === hito.id)) return [];
    const dias = daysBetween(estado.hoy, hito.fecha);
    if (dias < 0 || dias > DIAS_DE_ANTELACION) return [];
    // No repite lo que el inicio ya muestra: la unidad del paso propuesto ni las de los repasos de hoy.
    const debiles = plan.elementos.slice(0, indice).flatMap(e => {
      const debil = debilesDe(e, estado);
      return debil && !(e.unitId !== null && repetidos().has(e.unitId)) ? [debil] : [];
    });
    return debiles.length > 0 ? [{ hito, dias, debiles }] : [];
  });
  return candidatos.sort((a, b) => a.dias - b.dias)[0] ?? null;
}

function prepararHito(estado: ResumenDeEstado): Candidata[] {
  // Solo se calculan si hay algún elemento débil que comparar: recorren las unidades.
  let repetidos: Set<string> | undefined;
  const repetidosDe = () => repetidos ??= (pasos => new Set([...(pasos[0] ? [pasos[0].unitId] : []), ...pasos.filter(p => p.tipo === 'repasar').map(p => p.unitId)]))(estado.pasos());
  return estado.planes.flatMap(plan => {
    // Sin apilar: si el plan ya tiene un cambio del tutor esperando a quien estudia, esa decisión ya está en «Por decidir».
    if (estado.cambiosPendientes.some(c => c.planId === plan.id)) return [];
    const preparable = hitoPreparable(plan, estado, repetidosDe);
    if (!preparable) return [];
    const { hito, dias, debiles } = preparable;
    const cuando = dias === 0 ? 'es hoy' : dias === 1 ? 'es mañana' : `es dentro de ${dias} días (${hito.fecha})`;
    const sinTrabajar = debiles.filter(d => d.motivo === 'sin-trabajar').map(d => d.elemento.titulo);
    const sinExito = debiles.filter(d => d.motivo === 'sin-exito').map(d => d.elemento.titulo);
    const partes = [
      ...(sinTrabajar.length ? [`${sinTrabajar.length === 1 ? 'sigue sin trabajar' : 'siguen sin trabajar'} ${enPalabras(sinTrabajar)}`] : []),
      ...(sinExito.length ? [`${sinExito.length === 1 ? 'no tiene' : 'no tienen'} aún práctica con éxito ${enPalabras(sinExito)}`] : []),
    ];
    return [{
      dias,
      candidata: {
        tipo: 'preparar-hito' as const, ancla: { tipo: 'plan' as const, id: plan.id }, elementoId: hito.id, filas: debiles.map(d => d.elemento.id), areaId: plan.areaId,
        motivo: {
          visto: `El hito «${hito.titulo}» de «${plan.objetivo}» ${cuando} y, antes de él en el plan, ${partes.join(' y ')}.`,
          recomendado: 'Te recomiendo repasar con el tutor qué cubre el hito, qué llevas ya y qué te falta, y cómo repartir el tiempo hasta su fecha.',
        },
      } satisfies Candidata,
    }];
  }).sort((a, b) => a.dias - b.dias).map(x => x.candidata);
}

/** «Tema abandonado»: una unidad empezada (con algún intento calificado) y sin práctica con éxito cuya última actividad (un intento o un hecho del
 * ciclo) tiene al menos tantos días, mientras en esos mismos días las demás unidades suman al menos `INTENTOS_EN_OTRAS` intentos calificados.
 * Cifras iniciales, ajustables. */
export const DIAS_DE_ABANDONO = 14;
export const INTENTOS_EN_OTRAS = INTENTOS_DEL_PATRON;

function temaAbandonado(estado: ResumenDeEstado): Candidata[] {
  const ahora = Date.parse(estado.ahora);
  const ventana = DIAS_DE_ABANDONO * 86_400_000;
  return estado.unidades.flatMap(unidad => {
    if (unidad.intentos.length === 0 || unidad.ultimaActividad === null) return [];
    if (unidad.intentos.some(i => accessFromCue(i.pistas) === 3 && i.fidelidad === 3)) return [];
    const parado = ahora - Date.parse(unidad.ultimaActividad);
    if (parado < ventana) return [];
    const enOtras = estado.unidades.filter(u => u.id !== unidad.id).reduce((n, u) => n + u.intentos.filter(i => ahora - Date.parse(i.congeladoEn) <= ventana).length, 0);
    if (enOtras < INTENTOS_EN_OTRAS) return [];
    return [{
      tipo: 'tema-abandonado' as const, ancla: { tipo: 'unidad' as const, id: unidad.id }, elementoId: null, filas: [], areaId: unidad.areaId,
      motivo: {
        visto: `«${unidad.titulo}» lleva ${Math.floor(parado / 86_400_000)} días sin actividad (desde ${unidad.ultimaActividad.slice(0, 10)}) y aún sin una práctica con éxito, y en las dos últimas semanas has hecho ${enOtras} intentos en otras unidades.`,
        recomendado: 'Te recomiendo retomarla con una práctica corta antes de que se te olvide lo que ya trabajaste.',
      },
    }];
  });
}

/** «Priorizar un área»: en las últimas cuatro semanas casi toda la práctica de un plan va a un tema y otro tema del plan, con práctica, tiene peor dominio.
 * Cuentan los temas sin hacer con unidad activa y algún intento calificado; el dominio de un tema son los éxitos de sus últimos `INTENTOS_DEL_PATRON`
 * intentos entre ese número. Hace falta un volumen mínimo en la ventana y un tema dominante con más de la mitad de ese volumen. Cifra inicial, ajustable. */
export const MINIMO_EN_LA_VENTANA = 4;

function priorizarArea(estado: ResumenDeEstado): Candidata[] {
  const ahora = Date.parse(estado.ahora);
  // Sin apilar sobre una unidad: un tema que ya tiene su tarjeta (una vigente o la candidata de «Tema abandonado») no es el rezagado.
  const conTarjeta = new Set([...estado.recomendaciones.filter(r => r.estado === 'vigente' && r.ancla.tipo === 'unidad').map(r => r.ancla.id), ...temaAbandonado(estado).map(c => c.ancla.id)]);
  return estado.planes.flatMap(plan => {
    // Sin apilar: si el plan ya tiene un cambio del tutor esperando a quien estudia, esa decisión ya está en «Por decidir».
    if (estado.cambiosPendientes.some(c => c.planId === plan.id)) return [];
    const temas = plan.elementos.flatMap(elemento => {
      const unidad = elemento.tipo === 'tema' && !elemento.hecho ? estado.unidades.find(u => u.id === elemento.unitId) : undefined;
      if (!unidad || unidad.intentos.length === 0) return [];
      const recientes = unidad.intentos.slice(-INTENTOS_DEL_PATRON);
      return [{
        elemento, unitId: unidad.id, exitos: recientes.filter(i => accessFromCue(i.pistas) === 3 && i.fidelidad === 3).length, ultimos: recientes.length,
        enLaVentana: unidad.intentos.filter(i => ahora - Date.parse(i.congeladoEn) <= VENTANA_DIAS * 86_400_000).length,
      }];
    });
    const total = temas.reduce((n, t) => n + t.enLaVentana, 0);
    if (total < MINIMO_EN_LA_VENTANA) return [];
    const dominante = temas.reduce((a, b) => (b.enLaVentana > a.enLaVentana ? b : a));
    if (2 * dominante.enLaVentana <= total) return [];
    // El de peor dominio entre los demás; en empate, el primero del plan.
    const rezagado = temas.filter(t => t !== dominante && !conTarjeta.has(t.unitId)).reduce<typeof dominante | null>((a, b) => (a === null || b.exitos < a.exitos ? b : a), null);
    if (!rezagado || rezagado.exitos >= dominante.exitos) return [];
    // Va al principio de lo pendiente: el lugar del primer elemento sin hacer.
    const destino = plan.elementos.findIndex(e => !e.hecho);
    if (plan.elementos[destino]!.id === rezagado.elemento.id) return [];
    const recomendado = `Te propongo subir «${rezagado.elemento.titulo}» al principio de lo pendiente del plan para que no se quede atrás.`;
    return [{
      tipo: 'priorizar-area' as const, ancla: { tipo: 'plan' as const, id: plan.id }, elementoId: rezagado.elemento.id, filas: [], areaId: plan.areaId,
      motivo: {
        visto: `En las últimas cuatro semanas, ${dominante.enLaVentana} de tus ${total} intentos en «${plan.objetivo}» fueron de «${dominante.elemento.titulo}», mientras «${rezagado.elemento.titulo}» es el tema con menos práctica con éxito: ${rezagado.exitos} de sus ${rezagado.ultimos} últimos intentos.`,
        recomendado,
      },
      cambio: { ops: [{ op: 'move' as const, elementoId: rezagado.elemento.id, index: destino }], rationale: recomendado },
    }];
  });
}

/** «Plan en riesgo ante un hito»: lo que queda por hacer antes del primer hito con fecha futura de un plan no cabe al ritmo de las últimas cuatro semanas.
 * Cada día estudiado de la ventana se supone que da `ELEMENTOS_POR_DIA_DE_ESTUDIO` elementos; hay riesgo si `p` elementos pendientes (temas y tareas) antes
 * del hito, con `D` días estudiados en `VENTANA_DIAS` y `dias` hasta el hito, cumplen `p · VENTANA_DIAS > D · dias · ELEMENTOS_POR_DIA_DE_ESTUDIO`. Sin días
 * estudiados no hay ritmo que proyectar. Cifra inicial, ajustable. */
export const ELEMENTOS_POR_DIA_DE_ESTUDIO = 1;

function planEnRiesgo(estado: ResumenDeEstado): Candidata[] {
  return estado.planes.flatMap(plan => {
    // Sin apilar: si el plan ya tiene un cambio del tutor esperando a quien estudia, esa decisión ya está en «Por decidir».
    if (estado.cambiosPendientes.some(c => c.planId === plan.id)) return [];
    // El primer hito sin hacer por fecha que aún no es hoy.
    const hitos = plan.elementos.flatMap((hito, indice) => {
      const dias = hito.tipo === 'hito' && !hito.hecho && hito.fecha !== null ? daysBetween(estado.hoy, hito.fecha) : 0;
      return dias >= 1 ? [{ hito, indice, dias }] : [];
    }).sort((a, b) => a.dias - b.dias);
    const primero = hitos[0];
    if (!primero) return [];
    const { hito, indice, dias } = primero;
    const p = plan.elementos.slice(0, indice).filter(e => !e.hecho && (e.tipo === 'tema' || e.tipo === 'tarea')).length;
    if (p < 1) return [];
    const D = estado.diasEstudiados();
    if (D < 1 || p * VENTANA_DIAS <= D * dias * ELEMENTOS_POR_DIA_DE_ESTUDIO) return [];
    const contar = (n: number, singular: string, plural: string) => `${n} ${n === 1 ? singular : plural}`;
    const diasDeEstudio = Math.floor(D * dias / VENTANA_DIAS);
    const ritmo = diasDeEstudio === 0 ? 'menos de un día de estudio' : (diasDeEstudio === 1 ? 'un día de estudio' : `unos ${diasDeEstudio} días de estudio`);
    return [{
      tipo: 'plan-en-riesgo' as const, ancla: { tipo: 'plan' as const, id: plan.id }, elementoId: hito.id, filas: [], areaId: plan.areaId,
      motivo: {
        visto: `Antes del hito «${hito.titulo}» de «${plan.objetivo}» (${hito.fecha}, dentro de ${contar(dias, 'día', 'días')}) ${p === 1 ? 'queda' : 'quedan'} ${contar(p, 'elemento', 'elementos')} sin hacer, y en las últimas cuatro semanas estudiaste ${contar(D, 'día', 'días')}: a ese ritmo serían ${ritmo} hasta entonces.`,
        recomendado: 'Te propongo ajustar el plan para que lo que queda antes del hito quepa en el tiempo que tienes.',
      },
    } satisfies Candidata];
  });
}

/** El orden de preferencia de los tipos: dentro de un mismo objeto solo nace el primero que tenga candidata, y la lista de vigentes sale en este orden. */
export const ORDEN_DE_TIPOS: readonly TipoRecomendacion[] = ['plan-en-riesgo', 'priorizar-area', 'cambiar-enfoque', 'preparar-hito', 'tema-abandonado', 'planificar-tarea'];

/** El objeto al que se ancla una recomendación: de él cuelga como mucho una vigente. */
export const objetoDe = (r: Pick<RecomendacionTutor, 'ancla'>): string => `${r.ancla.tipo}:${r.ancla.id}`;

/** Las candidatas en el orden de preferencia: primero el plan cuyo hito ya no cabe al ritmo actual, después el tema que se queda atrás de un plan, después las unidades atascadas (hay evidencia de dificultad), luego los hitos
 * próximos (un plazo con trabajo flojo antes, el más cercano primero), los temas abandonados y al final las tareas de los planes del espacio,
 * el último actualizado primero (una señal solo estructural). */
export function candidatasDe(estado: ResumenDeEstado): Candidata[] {
  const porTipo: Record<TipoRecomendacion, (estado: ResumenDeEstado) => Candidata[]> = {
    'cambiar-enfoque': cambiarEnfoque, 'preparar-hito': prepararHito, 'tema-abandonado': temaAbandonado, 'priorizar-area': priorizarArea, 'plan-en-riesgo': planEnRiesgo, 'planificar-tarea': planificarTarea,
  };
  return ORDEN_DE_TIPOS.flatMap(tipo => porTipo[tipo](estado));
}
