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
import { PreguntaApi } from "@/src/core/a2ui/nucleo.api";
import { SuperficieContext } from "./contexto";
import { Markdown } from "./markdown";
import { PreguntaVista } from "./pregunta-vista";

/** Lo que `Pregunta` necesita del binder: sus propiedades ya resueltas, los setters del modelo de datos y la acción. */
export interface PropsDePregunta {
	opciones: { label: string; value: string }[];
	multiple: boolean;
	seleccion?: string[];
	responder?: () => unknown;
	setSeleccion: (v: string[]) => void;
	setNoLoSe: (v: boolean) => void;
	setLegible: (v: string) => void;
}

/** `alternar` y `enviar` de la vista. Todo pasa por el modelo de datos de la superficie: el contexto de la acción y su
 *  `userMessage` (la línea legible de la transcripción) se resuelven desde /seleccion, /noLoSe y /legible. */
export function accionesDePregunta(props: PropsDePregunta, enviando: boolean) {
	const seleccion = props.seleccion ?? [];
	return {
		alternar(value: string) {
			props.setSeleccion(props.multiple ? (seleccion.includes(value) ? seleccion.filter((v) => v !== value) : [...seleccion, value]) : [value]);
		},
		enviar(opts?: { noLoSe?: boolean }) {
			if (!props.responder || enviando) return;
			const noLoSe = opts?.noLoSe === true;
			const etiquetas = props.opciones.filter((o) => seleccion.includes(o.value)).map((o) => o.label);
			props.setSeleccion(noLoSe ? [] : seleccion);
			props.setNoLoSe(noLoSe);
			props.setLegible(noLoSe ? "No lo sé" : `Respondo: «${etiquetas.join("», «")}»`);
			void props.responder();
		},
	};
}

const Pregunta = createComponentImplementation(PreguntaApi, ({ props }) => {
	const { activa, enviando } = useContext(SuperficieContext);
	const Md = useContext(MarkdownComponentContext) ?? Markdown;
	return createElement(PreguntaVista, {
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
		Md,
		...accionesDePregunta(props as unknown as PropsDePregunta, enviando),
	});
});

/** El catálogo `nucleo`. Sin catálogo básico, sin primitivas y sin composición libre. */
export const nucleo = new Catalog(NUCLEO_CATALOG_ID, "1.0", [Pregunta]);
