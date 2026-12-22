/**
 * «Empezar» un tema del plan (spec `.scratch/progresion-plan`, decisiones 2 a 4): la acción única que comparten la fila del
 * plan y la tarjeta «Continuar aprendiendo» de Inicio. Crea la Unidad del tema y abre su conversación, que nace con el
 * primer mensaje ya enviado y la intención «aprender» en su contexto: el tutor no vuelve a preguntarla, solo el tiempo.
 */
import { llamarEstudio } from "./llamar";
import type { ContextoEstudio } from "./abrir-conversacion";

/** El primer mensaje de la conversación que nace de «Empezar»: la plantilla sin enviar queda para «Preguntar al tutor». */
export const mensajeDeEmpezar = (titulo: string) => `Quiero aprender «${titulo}».`;

/** `abrir` de `useAbrirConversacion`: con mensaje, la conversación nace con él ya enviado. */
type AbrirConversacion = (titulo: string, contexto: ContextoEstudio, mensaje?: string) => Promise<void>;

/** Lanza si el tema no se puede trabajar; los fallos al abrir la conversación los explica `abrir` en su propio estado. */
export async function empezarTema(abrir: AbrirConversacion, planId: string, elementoId: string): Promise<void> {
	const unidad = await llamarEstudio<{ id: string; title: string }>("trabajar-tema", { planId, elementoId });
	await abrir(unidad.title, { tipo: "unidad", unitId: unidad.id, intencion: "aprender" }, mensajeDeEmpezar(unidad.title));
}
