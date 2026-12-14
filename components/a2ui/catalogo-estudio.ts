"use client";

/**
 * Implementación React del catálogo `estudio`: conecta cada componente de su API (`estudio.api.ts`, zod 3) con su vista y
 * registra las funciones de dominio. Para añadir un componente: su API en `src/core/a2ui/estudio.api.ts`, su plantilla en
 * `src/core/a2ui/`, su vista en `components/a2ui/`, su lectura en `src/estudio/superficies.ts` y su entrada aquí.
 *
 * Las funciones de dominio son locales (`rendererOnly`, `requiresUserActivation`) y llaman a la ruta RPC de Estudio sin
 * abrir turno. El estado de la decisión (`ocupado`, `error`) vive en el modelo de datos de la superficie y lo escribe la
 * propia función. Si la decisión sale bien, la función lo anuncia (`EVENTO_DECISION`) y la superficie se relee en el acto;
 * el aviso `estudio-changed` solo refleja lo hecho en otro sitio.
 */

import { createElement } from "react";
import { createComponentImplementation } from "@a2ui/react";
import { Catalog, createFunctionImplementation, type DataContext } from "@a2ui/web_core";
import {
	ESTUDIO_CATALOG_ID, EVENTO_ABRIR_PLAN, EVENTO_ABRIR_RUTA, EVENTO_ABRIR_UNIDAD, EVENTO_ANTES_DE_DECIDIR, EVENTO_DECISION,
	type DetalleDeAbrirPlan, type DetalleDeAbrirRuta, type DetalleDeAbrirUnidad, type DetalleDeAntesDeDecidir, type DetalleDeDecision,
} from "@/src/core";
import {
	AbrirDestinoFn, AbrirPlanFn, AbrirUnidadFn, AceptarCapacidadFn, AceptarOfertaFn, AceptarPlanFn, AceptarUnidadFn, AplicarCambioFn, BorradorDeConocimientoApi, CambioDelPlanApi,
	CierreDeBloqueApi, ConfirmarBorradorFn, DibujoDelTutorApi, DescartarBorradorFn, DescartarCambioFn, DescartarCapacidadFn, DescartarOfertaFn, DescartarPlanFn, DescartarRecomendacionFn, DescartarUnidadFn, HablarRecomendacionFn, OfertaDelMargenApi,
	PropuestaDeCapacidadApi, PropuestaDePlanApi, PropuestaDeUnidadApi, QuitarDibujoFn, RecomendacionDelTutorApi,
} from "@/src/core/a2ui/estudio.api";
import { crearConversacion } from "@/components/estudio/abrir-conversacion";
import { llamarEstudio } from "@/components/estudio/llamar";
import { BorradorDeConocimientoVista } from "./borrador-de-conocimiento-vista";
import { CambioDelPlanVista } from "./cambio-del-plan-vista";
import { CierreDeBloqueVista } from "./cierre-de-bloque-vista";
import { DibujoDelTutorVista } from "./dibujo-del-tutor-vista";
import { OfertaDelMargenVista } from "./oferta-del-margen-vista";
import { PropuestaDeCapacidadVista } from "./propuesta-de-capacidad-vista";
import { PropuestaDePlanVista } from "./propuesta-de-plan-vista";
import { PropuestaDeUnidadVista } from "./propuesta-de-unidad-vista";
import { RecomendacionDelTutorVista } from "./recomendacion-del-tutor-vista";

/** Una decisión sobre un registro de Estudio: bloquea la superficie mientras sale y deja el fallo a la vista. Si Estudio
 *  responde bien, lo anuncia en la ventana y quien muestra el registro lo relee en el acto (y la superficie nueva nace
 *  desbloqueada); si falla, la superficie vuelve a su estado con el error visible. */
async function decidir(context: DataContext, operacion: string, input: { id: string }, enviado: unknown = input): Promise<void> {
	// Una decisión en vuelo: un segundo clic no lanza otra.
	if (context.dataModel.get("/ocupado") === true) return;
	context.set("/ocupado", true);
	context.set("/error", "");
	let resultado: unknown;
	try {
		// Quien tiene algo sin guardar que esta decisión toca lo guarda antes (el editor de Cuadernos, con su página).
		const antes: DetalleDeAntesDeDecidir = { operacion, id: input.id, esperar: [] };
		window.dispatchEvent(new CustomEvent<DetalleDeAntesDeDecidir>(EVENTO_ANTES_DE_DECIDIR, { detail: antes }));
		await Promise.all(antes.esperar);
		resultado = antes.enCola ? await antes.enCola(() => llamarEstudio(operacion, enviado)) : await llamarEstudio(operacion, enviado);
	} catch (e) {
		context.set("/error", e instanceof Error ? e.message : "No se pudo completar la decisión.");
		context.set("/ocupado", false);
		return;
	}
	window.dispatchEvent(new CustomEvent<DetalleDeDecision>(EVENTO_DECISION, { detail: { operacion, id: input.id, resultado } }));
}

/** «Hablarlo»: abre una conversación nueva con el contexto de la recomendación (ADR 0003) y va a ella. Estudio la marca aceptada al
 *  componer el contexto. Primero navega y luego anuncia la decisión, para que la navegación salga antes de que se retire la superficie. */
async function hablar(context: DataContext, id: string, titulo: string): Promise<void> {
	if (context.dataModel.get("/ocupado") === true) return;
	context.set("/ocupado", true);
	context.set("/error", "");
	try {
		const chatId = await crearConversacion(titulo || "Recomendación del tutor", { tipo: "recomendacion", recomendacionId: id });
		window.dispatchEvent(new CustomEvent<DetalleDeAbrirRuta>(EVENTO_ABRIR_RUTA, { detail: { surfaceId: context.surface?.id ?? "", ruta: `/chat/${chatId}` } }));
	} catch (e) {
		context.set("/error", e instanceof Error ? e.message : "No se pudo abrir la conversación.");
		context.set("/ocupado", false);
		return;
	}
	window.dispatchEvent(new CustomEvent<DetalleDeDecision>(EVENTO_DECISION, { detail: { operacion: "contexto-conversacion", id } }));
}
export const hablarRecomendacion = createFunctionImplementation(HablarRecomendacionFn, ({ id, titulo }, context) => hablar(context, id, titulo) as never);
export const descartarRecomendacion = createFunctionImplementation(DescartarRecomendacionFn, ({ id }, context) =>
	decidir(context, "descartar-recomendacion", { id }) as never);

export const abrirPlan = createFunctionImplementation(AbrirPlanFn, ({ id }, context) => {
	window.dispatchEvent(new CustomEvent<DetalleDeAbrirPlan>(EVENTO_ABRIR_PLAN, { detail: { surfaceId: context.surface?.id ?? "", planId: id } }));
});
export const abrirUnidad = createFunctionImplementation(AbrirUnidadFn, ({ id }, context) => {
	window.dispatchEvent(new CustomEvent<DetalleDeAbrirUnidad>(EVENTO_ABRIR_UNIDAD, { detail: { surfaceId: context.surface?.id ?? "", unitId: id } }));
});
export const abrirDestino = createFunctionImplementation(AbrirDestinoFn, ({ ruta }, context) => {
	window.dispatchEvent(new CustomEvent<DetalleDeAbrirRuta>(EVENTO_ABRIR_RUTA, { detail: { surfaceId: context.surface?.id ?? "", ruta } }));
});
/** La decisión sobre una oferta del margen: el registro es la propuesta del comentario (`<cuaderno>:<comentario>:<propuesta>`). */
const ofertaDe = (a: { cuadernoId: string; comentarioId: string; propuestaId: string }) => ({ id: `${a.cuadernoId}:${a.comentarioId}:${a.propuestaId}` });
const enviadoDeOferta = (a: { cuadernoId: string; comentarioId: string; propuestaId: string }) => ({ id: a.cuadernoId, commentId: a.comentarioId, propuestaId: a.propuestaId });
export const aceptarOferta = createFunctionImplementation(AceptarOfertaFn, (a, context) =>
	decidir(context, "aceptar-propuesta", ofertaDe(a), enviadoDeOferta(a)) as never);
export const descartarOferta = createFunctionImplementation(DescartarOfertaFn, (a, context) =>
	decidir(context, "descartar-propuesta", ofertaDe(a), enviadoDeOferta(a)) as never);
/** Quitar un dibujo del tutor: el registro es el dibujo del comentario (`<cuaderno>:<comentario>:<dibujo>`); el comentario y la página no se tocan. */
export const quitarDibujo = createFunctionImplementation(QuitarDibujoFn, (a, context) =>
	decidir(context, "quitar-dibujo", { id: `${a.cuadernoId}:${a.comentarioId}:${a.dibujoId}` }, { id: a.cuadernoId, commentId: a.comentarioId, dibujoId: a.dibujoId }) as never);
export const aceptarCapacidad = createFunctionImplementation(AceptarCapacidadFn, ({ id, revision }, context) =>
	decidir(context, "aceptar-sugerencia", { id }, { id, expectedRevision: revision }) as never);
export const descartarCapacidad = createFunctionImplementation(DescartarCapacidadFn, ({ id, revision }, context) =>
	decidir(context, "descartar-sugerencia", { id }, { id, expectedRevision: revision }) as never);
/** Aceptar la unidad propuesta es confirmarla: la operación activa la unidad, la añade al plan y ata la conversación (la misma que «Revisar propuesta»). */
export const aceptarUnidad = createFunctionImplementation(AceptarUnidadFn, ({ id, revision }, context) =>
	decidir(context, "confirmar-unidad", { id }, { id, expectedRevision: revision }) as never);
export const descartarUnidad = createFunctionImplementation(DescartarUnidadFn, ({ id, revision }, context) =>
	decidir(context, "archivar-unidad", { id }, { id, expectedRevision: revision }) as never);
export const confirmarBorrador = createFunctionImplementation(ConfirmarBorradorFn, ({ id }, context) =>
	decidir(context, "kb-confirmar", { id }, { draftIds: [id] }) as never);
export const descartarBorrador = createFunctionImplementation(DescartarBorradorFn, ({ id }, context) =>
	decidir(context, "kb-descartar", { id }, { draftId: id }) as never);
export const aceptarPlan = createFunctionImplementation(AceptarPlanFn, ({ id, revision }, context) =>
	decidir(context, "aceptar-plan", { id }, { id, expectedRevision: revision }) as never);
export const descartarPlan = createFunctionImplementation(DescartarPlanFn, ({ id, revision }, context) =>
	decidir(context, "descartar-plan", { id }, { id, expectedRevision: revision }) as never);
export const aplicarCambio = createFunctionImplementation(AplicarCambioFn, ({ id }, context) =>
	decidir(context, "aplicar-propuesta", { id }) as never);
export const descartarCambio = createFunctionImplementation(DescartarCambioFn, ({ id }, context) =>
	decidir(context, "rechazar-propuesta", { id }) as never);

const PropuestaDePlan = createComponentImplementation(PropuestaDePlanApi, ({ props }) =>
	createElement(PropuestaDePlanVista, {
		estado: props.estado,
		objetivo: props.objetivo,
		elementos: props.elementos,
		ocupado: props.ocupado as boolean | undefined,
		error: props.error as string | undefined,
		abrir: props.abrir as (() => unknown) | undefined,
		aceptar: props.aceptar as (() => unknown) | undefined,
		descartar: props.descartar as (() => unknown) | undefined,
	}),
);

const CambioDelPlan = createComponentImplementation(CambioDelPlanApi, ({ props }) =>
	createElement(CambioDelPlanVista, {
		estado: props.estado,
		objetivo: props.objetivo,
		cambios: props.cambios,
		motivo: props.motivo,
		caducado: props.caducado,
		ocupado: props.ocupado as boolean | undefined,
		error: props.error as string | undefined,
		abrir: props.abrir as (() => unknown) | undefined,
		aplicar: props.aplicar as (() => unknown) | undefined,
		descartar: props.descartar as (() => unknown) | undefined,
	}),
);

const PropuestaDeCapacidad = createComponentImplementation(PropuestaDeCapacidadApi, ({ props }) =>
	createElement(PropuestaDeCapacidadVista, {
		estado: props.estado,
		unidad: props.unidad,
		capacidad: props.capacidad,
		criterio: props.criterio,
		ocupado: props.ocupado as boolean | undefined,
		error: props.error as string | undefined,
		abrir: props.abrir as (() => unknown) | undefined,
		aceptar: props.aceptar as (() => unknown) | undefined,
		descartar: props.descartar as (() => unknown) | undefined,
	}),
);

const PropuestaDeUnidad = createComponentImplementation(PropuestaDeUnidadApi, ({ props }) =>
	createElement(PropuestaDeUnidadVista, {
		estado: props.estado,
		unidad: props.unidad,
		capacidad: props.capacidad,
		criterio: props.criterio,
		plan: props.plan,
		tema: props.tema,
		ocupado: props.ocupado as boolean | undefined,
		error: props.error as string | undefined,
		abrir: props.abrir as (() => unknown) | undefined,
		aceptar: props.aceptar as (() => unknown) | undefined,
		descartar: props.descartar as (() => unknown) | undefined,
	}),
);

const OfertaDelMargen = createComponentImplementation(OfertaDelMargenApi, ({ props }) =>
	createElement(OfertaDelMargenVista, {
		estado: props.estado,
		tipo: props.tipo,
		pregunta: props.pregunta,
		respuesta: props.respuesta,
		afirmacion: props.afirmacion,
		cita: props.cita,
		pagina: props.pagina,
		titulo: props.titulo,
		motivo: props.motivo,
		destino: props.destino,
		ruta: props.ruta,
		caducada: props.caducada,
		ocupado: props.ocupado as boolean | undefined,
		error: props.error as string | undefined,
		abrir: props.abrir as (() => unknown) | undefined,
		aceptar: props.aceptar as (() => unknown) | undefined,
		descartar: props.descartar as (() => unknown) | undefined,
	}),
);

const RecomendacionDelTutor = createComponentImplementation(RecomendacionDelTutorApi, ({ props }) =>
	createElement(RecomendacionDelTutorVista, {
		estado: props.estado,
		tipo: props.tipo,
		consejo: props.consejo,
		porque: props.porque,
		visto: props.visto,
		recomendado: props.recomendado,
		pasos: props.pasos as string[] | undefined,
		propuesta: props.propuesta as string[] | undefined,
		propuestaDe: props.propuestaDe as "plan" | "capacidad" | undefined,
		ocupado: props.ocupado as boolean | undefined,
		error: props.error as string | undefined,
		aplicar: props.aplicar as (() => unknown) | undefined,
		empezar: props.empezar as (() => unknown) | undefined,
		hablar: props.hablar as (() => unknown) | undefined,
		descartar: props.descartar as (() => unknown) | undefined,
	}),
);

const DibujoDelTutor = createComponentImplementation(DibujoDelTutorApi, ({ props }) =>
	createElement(DibujoDelTutorVista, {
		codigo: props.codigo,
		firma: props.firma,
		ocupado: props.ocupado as boolean | undefined,
		error: props.error as string | undefined,
		quitar: props.quitar as (() => unknown) | undefined,
	}),
);

const BorradorDeConocimiento = createComponentImplementation(BorradorDeConocimientoApi, ({ props }) =>
	createElement(BorradorDeConocimientoVista, {
		estado: props.estado,
		tipo: props.tipo,
		origen: props.origen,
		resumen: props.resumen,
		formulacion: props.formulacion,
		cita: props.cita,
		homonimos: props.homonimos,
		ocupado: props.ocupado as boolean | undefined,
		error: props.error as string | undefined,
		confirmar: props.confirmar as (() => unknown) | undefined,
		descartar: props.descartar as (() => unknown) | undefined,
	}),
);

const CierreDeBloque = createComponentImplementation(CierreDeBloqueApi, ({ props }) =>
	createElement(CierreDeBloqueVista, {
		unidad: props.unidad,
		fecha: props.fecha,
		delta: props.delta,
		dudas: props.dudas,
		abrir: props.abrir as (() => unknown) | undefined,
		practicar: props.practicar as (() => unknown) | undefined,
	}),
);

/** El catálogo `estudio`. Sin catálogo básico, sin primitivas y sin composición libre. */
export const estudio = new Catalog(
	ESTUDIO_CATALOG_ID, "1.0",
	[PropuestaDePlan, CambioDelPlan, PropuestaDeCapacidad, PropuestaDeUnidad, CierreDeBloque, BorradorDeConocimiento, OfertaDelMargen, DibujoDelTutor, RecomendacionDelTutor],
	[abrirPlan, abrirUnidad, aceptarPlan, descartarPlan, aplicarCambio, descartarCambio, aceptarCapacidad, descartarCapacidad, aceptarUnidad, descartarUnidad, confirmarBorrador, descartarBorrador, abrirDestino, aceptarOferta, descartarOferta, quitarDibujo, hablarRecomendacion, descartarRecomendacion],
);
