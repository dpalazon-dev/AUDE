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

const Pregunta = createComponentImplementation(PreguntaApi, ({ props }) => {
	const { activa, enviando } = useContext(SuperficieContext);
	const Md = useContext(MarkdownComponentContext) ?? Markdown;
	const seleccion = (props.seleccion as string[] | undefined) ?? [];
	const etiquetas = (valores: string[]) => props.opciones.filter((o) => valores.includes(o.value)).map((o) => o.label);
	return createElement(PreguntaVista, {
		etiqueta: props.etiqueta,
		enunciado: props.enunciado,
		detalles: props.detalles,
		opciones: props.opciones,
		multiple: props.multiple,
		estado: props.estado,
		resultado: props.resultado,
		seleccion,
		activa,
		enviando,
		Md,
		alternar(value) {
			props.setSeleccion(props.multiple ? (seleccion.includes(value) ? seleccion.filter((v) => v !== value) : [...seleccion, value]) : [value]);
		},
		enviar(opts) {
			if (!props.responder || enviando) return;
			const noLoSe = opts?.noLoSe === true;
			// Todo pasa por el modelo de datos: el contexto de la acción y su `userMessage` (la línea legible de la
			// transcripción) se resuelven desde /seleccion, /noLoSe y /legible.
			props.setSeleccion(noLoSe ? [] : seleccion);
			props.setNoLoSe(noLoSe);
			props.setLegible(noLoSe ? "No lo sé" : `Respondo: «${etiquetas(seleccion).join("», «")}»`);
			void props.responder();
		},
	});
});

/** El catálogo `nucleo`. Sin catálogo básico, sin primitivas y sin composición libre. */
export const nucleo = new Catalog(NUCLEO_CATALOG_ID, "1.0", [Pregunta]);
