import type { ImageContent } from "@earendil-works/pi-ai";
import { planDeExportacion } from "./geometria";
import { pintarTinta, type Trazo } from "./trazos";

/** La tinta sigue al tema: negra en claro, blanca en oscuro (decisión de quien estudia, 2026-11-28). */
export function tintaDelTema(): string {
	const claro = typeof document !== "undefined" && document.documentElement.classList.contains("light");
	return claro ? "#000000" : "#ffffff";
}
function fondoDelTema(): string {
	const fondo = getComputedStyle(document.body).backgroundColor;
	if (fondo && fondo !== "transparent" && !/rgba\(.*,\s*0\)$/.test(fondo)) return fondo;
	return document.documentElement.classList.contains("light") ? "#ffffff" : "#000000";
}

/** Congela los trazos en un PNG recortado a la tinta, con fondo del tema y al 50 %. */
export function exportarPng(trazos: readonly Trazo[]): ImageContent {
	const plan = planDeExportacion(trazos, Math.min(window.devicePixelRatio || 1, 2));
	if (!plan) throw new Error("No hay ningún trazo visible que enviar. Tu dibujo se ha conservado.");
	const { limites, trama } = plan;
	const tinta = document.createElement("canvas");
	tinta.width = trama.width; tinta.height = trama.height;
	pintarTinta(tinta, limites.width, limites.height, trazos, tintaDelTema(), { x: -limites.x, y: -limites.y });
	const combinado = document.createElement("canvas");
	combinado.width = trama.width; combinado.height = trama.height;
	const contexto = combinado.getContext("2d");
	if (!contexto) throw new Error("No se pudo exportar el dibujo. Tu dibujo se ha conservado.");
	contexto.fillStyle = fondoDelTema();
	contexto.fillRect(0, 0, combinado.width, combinado.height);
	contexto.drawImage(tinta, 0, 0);
	const data = combinado.toDataURL("image/png").split(",")[1];
	if (!data) throw new Error("No se pudo codificar el dibujo. Tu dibujo se ha conservado.");
	return { type: "image", mimeType: "image/png", data };
}
