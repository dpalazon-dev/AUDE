import type { Phase } from "@/src/core";

/* Cómo se presenta el tutor en una conversación: la etiqueta del agente que atiende cada respuesta y el botón con el que
 * quien estudia sale de la charla. */

export type NombreAgente = "Sondeador" | "Tutor" | "Práctica";

/** El agente que generó la respuesta `mi`. El núcleo elige al agente de charla antes de empezar el sondeo, al Sondeador
 * hasta que concluye y al Tutor después, así que cuenta la fase de antes del mensaje: el mensaje que cierra la charla aún
 * es del agente de charla (Tutor) y el que cierra el sondeo, del Sondeador. */
export function agenteDelMensaje(fases: readonly Phase[], mi: number, kind?: "teach" | "practice"): NombreAgente {
	if (kind === "practice") return "Práctica";
	return (mi > 0 ? fases[mi - 1] : "chat") === "probe" ? "Sondeador" : "Tutor";
}

/** El mensaje que envía el botón; escribirlo a mano también empieza. */
export const MENSAJE_EMPEZAR = "Empezar";

/** Acciones que se ven atenuadas junto a «Empezar» hasta que llegue el rediseño de planes. */
export const ACCIONES_FUTURAS = ["Diseñar plan", "Bifurcar plan"] as const;

/** Si el botón «Empezar» se ve: mientras la conversación sigue en la fase de charla. En una charla de duda ya resuelta
 * sigue disponible para pasar a estudiar. La práctica no tiene fase de charla. */
export function empezarDisponible(fase: Phase | undefined, kind?: "teach" | "practice"): boolean {
	return kind !== "practice" && (fase ?? "chat") === "chat";
}
