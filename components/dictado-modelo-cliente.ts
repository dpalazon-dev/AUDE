/**
 * El cliente del modelo de dictado: lo único que hace red hacia `/api/stt/model` (el servidor es el dueño del estado;
 * ver `src/server/stt-modelo.ts`). Sin React, para que el dictado lo use sin cargar la interfaz del modelo.
 */
import type { DictadoEstado, OperacionDictado } from "@/src/core";

/** Una respuesta que no tiene la forma del estado (un servidor que aún no la conoce) no es un estado. */
export const esEstadoDictado = (valor: unknown): valor is DictadoEstado => typeof (valor as DictadoEstado | null)?.estado === "string";

/** El estado del modelo, o null si el servidor no responde. */
export async function leerEstadoDictado(): Promise<DictadoEstado | null> {
	try {
		const res = await fetch("/api/stt/model", { cache: "no-store" });
		const cuerpo: unknown = await res.json().catch(() => null);
		return res.ok && esEstadoDictado(cuerpo) ? cuerpo : null;
	} catch {
		return null;
	}
}

/** Pide preparar o cancelar; devuelve el estado nuevo. Lanza con el motivo si el servidor lo rechaza. */
export async function pedirDictado(operacion: OperacionDictado): Promise<DictadoEstado> {
	const res = await fetch("/api/stt/model", {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ operation: operacion }),
		cache: "no-store",
	});
	const cuerpo = await res.json().catch(() => null) as { message?: unknown } | null;
	if (!res.ok || !esEstadoDictado(cuerpo)) throw new Error(typeof cuerpo?.message === "string" ? cuerpo.message : `El servidor no respondió (${res.status})`);
	return cuerpo;
}

/** El aviso con el que el dictado pide a la interfaz que ofrezca preparar el modelo (lo atiende `OfertaDictado`). */
export const EVENTO_OFERTA_DICTADO = "lh:oferta-dictado";
export function ofrecerPrepararDictado(): void {
	window.dispatchEvent(new CustomEvent(EVENTO_OFERTA_DICTADO));
}

/** El aviso con el que el dictado pide abrir Ajustes en la fila del dictado (lo atiende `AbreAjustesDelDictado`). */
export const EVENTO_AJUSTES_DICTADO = "lh:ajustes-dictado";
export function abrirAjustesDelDictado(): void {
	window.dispatchEvent(new CustomEvent(EVENTO_AJUSTES_DICTADO));
}
