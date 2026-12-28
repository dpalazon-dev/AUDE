import type { Phase } from "@/src/core";

/* Cómo se presenta el tutor en una conversación: lo que envía un botón y el botón con el que quien estudia sale de la
 * charla. Las respuestas del tutor no llevan rótulo: el sitio y el color bastan (rediseño del chat, 16-dic-2026). */

/** El mensaje que envía el botón; escribirlo a mano también empieza. */
export const MENSAJE_EMPEZAR = "Empezar";

/** Si el botón «Empezar» se ve: mientras la conversación sigue en la fase de charla. En una charla de duda ya resuelta
 * sigue disponible para pasar a estudiar. La práctica no tiene fase de charla. */
export function empezarDisponible(fase: Phase | undefined, kind?: "teach" | "practice"): boolean {
	return kind !== "practice" && (fase ?? "chat") === "chat";
}

/** Lo que dice el evento discreto de cada mensaje que envía un botón, por el texto exacto del mensaje. Es un texto
 * enviado por el botón, no una frase de quien estudia: no va en burbuja. Las pantallas que envían un mensaje desde un
 * botón lo añaden aquí. `PEDIR_PROPUESTA` es el de `components/estudio/unidad.tsx` (un test lo ata). */
const EVENTOS_DE_BOTON: Readonly<Record<string, string>> = {
	[MENSAJE_EMPEZAR]: "Empezar",
	"Empezar con el plan": "Empezar con el plan",
	"Propón una Capacidad y un Criterio para esta unidad.": "Pedir una propuesta para la unidad",
};

/** La plantilla de «Estudiar con el tutor» (`plantillaDe`, en `abrir-conversacion.tsx`), con el tema capturado. */
const PLANTILLA_DE_ESTUDIAR = /^Quiero estudiar «(.+)»\. Pregúntame primero qué sé y después explícame lo esencial paso a paso\.$/s;

/** El primer mensaje de «Empezar» un tema (`mensajeDeEmpezar`, en `empezar-tema.ts`). */
const TEMA_EMPEZADO = /^Quiero aprender «(.+)»\.$/s;

/** El evento discreto que sustituye a la burbuja de un mensaje que envió un botón, o `null` si lo escribió la persona. */
export function eventoDeBoton(texto: string): string | null {
	const limpio = texto.trim();
	const fijo = EVENTOS_DE_BOTON[limpio];
	if (fijo) return fijo;
	const empezado = TEMA_EMPEZADO.exec(limpio)?.[1];
	if (empezado) return `Empezar «${empezado}»`;
	const tema = PLANTILLA_DE_ESTUDIAR.exec(limpio)?.[1];
	return tema ? `Estudiar «${tema}»` : null;
}
