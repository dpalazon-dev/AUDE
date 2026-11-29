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
	ESTUDIO_CATALOG_ID, EVENTO_ABRIR_PLAN, EVENTO_ABRIR_UNIDAD, EVENTO_DECISION,
	type DetalleDeAbrirPlan, type DetalleDeAbrirUnidad, type DetalleDeDecision,
} from "@/src/core";
import {
	AbrirPlanFn, AbrirUnidadFn, AceptarCapacidadFn, AceptarPlanFn, AplicarCambioFn, BorradorDeConocimientoApi, CambioDelPlanApi, CierreDeBloqueApi,
	ConfirmarBorradorFn, DescartarBorradorFn, DescartarCambioFn, DescartarCapacidadFn, DescartarPlanFn, PropuestaDeCapacidadApi, PropuestaDePlanApi,
} from "@/src/core/a2ui/estudio.api";
import { llamarEstudio } from "@/components/estudio/llamar";
import { BorradorDeConocimientoVista } from "./borrador-de-conocimiento-vista";
import { CambioDelPlanVista } from "./cambio-del-plan-vista";
import { CierreDeBloqueVista } from "./cierre-de-bloque-vista";
import { PropuestaDeCapacidadVista } from "./propuesta-de-capacidad-vista";
import { PropuestaDePlanVista } from "./propuesta-de-plan-vista";

/** Una decisión sobre un registro de Estudio: bloquea la superficie mientras sale y deja el fallo a la vista. Si Estudio
 *  responde bien, lo anuncia en la ventana y quien muestra el registro lo relee en el acto (y la superficie nueva nace
 *  desbloqueada); si falla, la superficie vuelve a su estado con el error visible. */
async function decidir(context: DataContext, operacion: string, input: { id: string }, enviado: unknown = input): Promise<void> {
	// Una decisión en vuelo: un segundo clic no lanza otra.
	if (context.dataModel.get("/ocupado") === true) return;
	context.set("/ocupado", true);
	context.set("/error", "");
	try {
		await llamarEstudio(operacion, enviado);
	} catch (e) {
		context.set("/error", e instanceof Error ? e.message : "No se pudo completar la decisión.");
		context.set("/ocupado", false);
		return;
	}
	window.dispatchEvent(new CustomEvent<DetalleDeDecision>(EVENTO_DECISION, { detail: { operacion, id: input.id } }));
}

export const abrirPlan = createFunctionImplementation(AbrirPlanFn, ({ id }, context) => {
	window.dispatchEvent(new CustomEvent<DetalleDeAbrirPlan>(EVENTO_ABRIR_PLAN, { detail: { surfaceId: context.surface?.id ?? "", planId: id } }));
});
export const abrirUnidad = createFunctionImplementation(AbrirUnidadFn, ({ id }, context) => {
	window.dispatchEvent(new CustomEvent<DetalleDeAbrirUnidad>(EVENTO_ABRIR_UNIDAD, { detail: { surfaceId: context.surface?.id ?? "", unitId: id } }));
});
export const aceptarCapacidad = createFunctionImplementation(AceptarCapacidadFn, ({ id, revision }, context) =>
	decidir(context, "aceptar-sugerencia", { id }, { id, expectedRevision: revision }) as never);
export const descartarCapacidad = createFunctionImplementation(DescartarCapacidadFn, ({ id, revision }, context) =>
	decidir(context, "descartar-sugerencia", { id }, { id, expectedRevision: revision }) as never);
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

const BorradorDeConocimiento = createComponentImplementation(BorradorDeConocimientoApi, ({ props }) =>
	createElement(BorradorDeConocimientoVista, {
		estado: props.estado,
		tipo: props.tipo,
		origen: props.origen,
		resumen: props.resumen,
		formulacion: props.formulacion,
		cita: props.cita,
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
	}),
);

/** El catálogo `estudio`. Sin catálogo básico, sin primitivas y sin composición libre. */
export const estudio = new Catalog(
	ESTUDIO_CATALOG_ID, "1.0",
	[PropuestaDePlan, CambioDelPlan, PropuestaDeCapacidad, CierreDeBloque, BorradorDeConocimiento],
	[abrirPlan, abrirUnidad, aceptarPlan, descartarPlan, aplicarCambio, descartarCambio, aceptarCapacidad, descartarCapacidad, confirmarBorrador, descartarBorrador],
);
