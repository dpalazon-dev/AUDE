/**
 * «Empezar» un tema del plan (spec `.scratch/progresion-plan`, decisiones 2 a 4): la acción única que comparten la fila del
 * plan y la tarjeta «Continuar aprendiendo» de Inicio. Crea la Unidad del tema y abre su conversación, que nace con el
 * primer mensaje ya enviado y la intención «aprender» en su contexto: el tutor no vuelve a preguntarla, solo el tiempo.
 */
import { llamarEstudio } from "./llamar";
import type { ContextoEstudio } from "./abrir-conversacion";

/** El primer mensaje de la conversación que nace de «Empezar»: la plantilla sin enviar queda para «Preguntar al tutor». */
export const mensajeDeEmpezar = (titulo: string) => `Quiero aprender «${titulo}».`;

/** Lo que hace falta de `useAbrirConversacion`: si hay modelo con el que responder (si no, lo ofrece configurar) y
 * abrir, que con mensaje hace nacer la conversación con él ya enviado. */
interface Conversacion {
	puedeAbrir(): boolean;
	abrir(titulo: string, contexto: ContextoEstudio, mensaje?: string): Promise<void>;
}

/** Sin modelo no crea nada: una Unidad sin su conversación dejaría el tema en «Continuar» sin haber empezado. Lanza si el tema no se puede trabajar; los fallos al abrir la conversación los explica `abrir` en su propio estado. */
export async function empezarTema(conversacion: Conversacion, planId: string, elementoId: string): Promise<void> {
	if (!conversacion.puedeAbrir()) return;
	const unidad = await llamarEstudio<{ id: string; title: string }>("trabajar-tema", { planId, elementoId });
	await conversacion.abrir(unidad.title, { tipo: "unidad", unitId: unidad.id, intencion: "aprender" }, mensajeDeEmpezar(unidad.title));
}
