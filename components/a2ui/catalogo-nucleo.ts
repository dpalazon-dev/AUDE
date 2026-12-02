"use client";

/**
 * Implementación React del catálogo `nucleo`: conecta cada componente de su API (`nucleo.api.ts`, zod 3) con su vista.
 * Para añadir un componente: su API en `src/core/a2ui/nucleo.api.ts`, su plantilla en `src/core/a2ui/`, su vista
 * en `components/a2ui/` y su entrada aquí.
 */

import { createElement, useContext } from "react";
import { MarkdownComponentContext, createComponentImplementation } from "@a2ui/react";
import { Catalog } from "@a2ui/web_core";
import { NUCLEO_CATALOG_ID } from "@/src/core";
import { ExplicacionApi, ImagenApi, PreguntaApi, ProblemaApi, TrabajoApi, WidgetApi, ExploradorDeFuncionApi } from "@/src/core/a2ui/nucleo.api";
import { SuperficieContext } from "./contexto";
import { Markdown } from "./markdown";
import { ExplicacionVista } from "./explicacion-vista";
import { PreguntaVista } from "./pregunta-vista";
import { ProblemaVista } from "./problema-vista";
import { TrabajoVista } from "./trabajo-vista";
import { ImagenVista } from "./imagen-vista";
import { WidgetVista } from "./widget-vista";
import { ExploradorVista } from "./explorador-vista";
import type { EspecificacionDeExplorador } from "@/src/core";

/** Lo que `Pregunta` necesita del binder: sus propiedades ya resueltas, los setters del modelo de datos y la acción. */
export interface PropsDePregunta {
	opciones: { label: string; value: string }[];
	seleccion?: string[];
	responder?: () => unknown;
	setSeleccion: (v: string[]) => void;
	setNoLoSe: (v: boolean) => void;
	setLegible: (v: string) => void;
	setConfianza: (v: number) => void;
	setRazonamiento: (v: string) => void;
	setOtra: (v: string) => void;
}

/** `fijarSeleccion` y `enviar` de la vista. Todo pasa por el modelo de datos de la superficie: el contexto de la acción y
 *  su `userMessage` (la línea legible de la transcripción) se resuelven desde sus rutas (/seleccion, /noLoSe,
 *  /confianza, /razonamiento, /otra y /legible). La confianza -1 es «sin elegir». */
export function accionesDePregunta(props: PropsDePregunta, enviando: boolean) {
	const seleccion = props.seleccion ?? [];
	return {
		fijarSeleccion(values: string[]) {
			props.setSeleccion(values);
		},
		enviar(opts?: { noLoSe?: boolean; confianza?: number; razonamiento?: string; otra?: string }) {
			if (!props.responder || enviando) return;
			const noLoSe = opts?.noLoSe === true;
			const otra = opts?.otra?.trim() ?? "";
			const etiquetas = [...props.opciones.filter((o) => seleccion.includes(o.value)).map((o) => o.label), ...(otra ? [otra] : [])];
			props.setNoLoSe(noLoSe);
			props.setConfianza(noLoSe ? -1 : (opts?.confianza ?? -1));
			props.setRazonamiento(opts?.razonamiento?.trim() ?? "");
			props.setOtra(noLoSe ? "" : otra);
			props.setLegible(noLoSe ? "No lo sé" : `Respondo: «${etiquetas.join("», «")}»`);
			void props.responder();
		},
	};
}

/** Lo que `Explicacion` necesita del binder: la acción y los setters del modelo de datos. */
export interface PropsDeExplicacion {
	responder?: () => unknown;
	setTexto: (v: string) => void;
	setRazonamiento: (v: string) => void;
	setLegible: (v: string) => void;
}

/** `enviar` de la vista. El texto y el razonamiento pasan por el modelo de datos de la superficie: el contexto de la
 *  acción y su `userMessage` (la línea legible de la transcripción) se resuelven desde sus rutas (/texto, /razonamiento
 *  y /legible). */
export function accionesDeExplicacion(props: PropsDeExplicacion, enviando: boolean) {
	return {
		enviar(opts: { texto: string; razonamiento?: string }) {
			if (!props.responder || enviando) return;
			const texto = opts.texto.trim();
			props.setTexto(texto);
			props.setRazonamiento(opts.razonamiento?.trim() ?? "");
			props.setLegible(`Respondo: «${texto}»`);
			void props.responder();
		},
	};
}

/** Lo que `Problema` necesita del binder: la acción y los setters del modelo de datos. */
export interface PropsDeProblema {
	intentar?: () => unknown;
	setIntento: (v: string) => void;
	setLegible: (v: string) => void;
}

/** `enviar` de la vista. El texto pasa por el modelo de datos de la superficie: el contexto de la acción y su `userMessage`
 *  se resuelven desde sus rutas (/intento y /legible). El dibujo no viaja aquí: lo adjunta quien entrega la acción. */
export function accionesDeProblema(props: PropsDeProblema, enviando: boolean) {
	return {
		enviar(opts: { texto: string }) {
			if (!props.intentar || enviando) return;
			const texto = opts.texto.trim();
			props.setIntento(texto);
			props.setLegible(`Intento: «${texto}»`);
			void props.intentar();
		},
	};
}

const Pregunta = createComponentImplementation(PreguntaApi, ({ props }) => {
	const { activa, enviando, plegada, abrir, descartar, borrador, guardarBorrador, bloqueo } = useContext(SuperficieContext);
	const Md = useContext(MarkdownComponentContext) ?? Markdown;
	return createElement(PreguntaVista, {
		bloqueo,
		modo: props.modo,
		etiqueta: props.etiqueta,
		enunciado: props.enunciado,
		detalles: props.detalles,
		opciones: props.opciones,
		multiple: props.multiple,
		estado: props.estado,
		resultado: props.resultado,
		seleccion: (props.seleccion as string[] | undefined) ?? [],
		activa,
		enviando,
		plegada,
		abrir,
		descartar,
		borrador,
		guardarBorrador,
		Md,
		...accionesDePregunta(props as unknown as PropsDePregunta, enviando),
	});
});

const Explicacion = createComponentImplementation(ExplicacionApi, ({ props }) => {
	const { activa, enviando, plegada, abrir, descartar, borrador, guardarBorrador, bloqueo } = useContext(SuperficieContext);
	const Md = useContext(MarkdownComponentContext) ?? Markdown;
	return createElement(ExplicacionVista, {
		bloqueo,
		etiqueta: props.etiqueta,
		enunciado: props.enunciado,
		detalles: props.detalles,
		estado: props.estado,
		resultado: props.resultado,
		activa,
		enviando,
		plegada,
		abrir,
		descartar,
		borrador,
		guardarBorrador,
		Md,
		...accionesDeExplicacion(props as unknown as PropsDeExplicacion, enviando),
	});
});

const Problema = createComponentImplementation(ProblemaApi, ({ props }) => {
	const { activa, enviando, descartar, borrador, guardarBorrador, envios, dibujo, bloqueo } = useContext(SuperficieContext);
	const Md = useContext(MarkdownComponentContext) ?? Markdown;
	return createElement(ProblemaVista, {
		bloqueo,
		enunciado: props.enunciado,
		estado: props.estado,
		resultado: props.resultado,
		activa,
		enviando,
		envios,
		descartar,
		borrador,
		guardarBorrador,
		dibujo,
		Md,
		...accionesDeProblema(props as unknown as PropsDeProblema, enviando),
	});
});

const Trabajo = createComponentImplementation(TrabajoApi, ({ props }) => {
	const { trabajo } = useContext(SuperficieContext);
	return createElement(TrabajoVista, { estado: props.estado, tipo: props.tipo, llamada: props.llamada, fallo: props.fallo, datos: trabajo });
});

const Imagen = createComponentImplementation(ImagenApi, ({ props }) =>
	createElement(ImagenVista, { snapshotId: props.snapshotId, ruta: props.ruta, leyenda: props.leyenda }),
);

/** El visual en línea del tutor, en un iframe aislado (ADR 0010). */
const Widget = createComponentImplementation(WidgetApi, ({ props }) => createElement(WidgetVista, { titulo: props.titulo, codigo: props.codigo }));

/** Explorador declarativo de una función (ADR 0010: datos y modelo de datos, sin código). */
const ExploradorDeFuncion = createComponentImplementation(ExploradorDeFuncionApi, ({ props }) => {
	const Md = useContext(MarkdownComponentContext) ?? Markdown;
	const p = props as unknown as { especificacion: EspecificacionDeExplorador; valores?: Record<string, number>; setValores?: (v: Record<string, number>) => void };
	return createElement(ExploradorVista, { especificacion: p.especificacion, valores: p.valores, setValores: p.setValores, Md });
});

/** El catálogo `nucleo`. Sin catálogo básico, sin primitivas y sin composición libre. */
export const nucleo = new Catalog(NUCLEO_CATALOG_ID, "1.0", [Pregunta, Explicacion, Problema, Trabajo, Imagen, Widget, ExploradorDeFuncion]);
