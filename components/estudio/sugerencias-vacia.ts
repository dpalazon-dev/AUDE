"use client";

import { useEffect, useRef, useState } from "react";
import type { LecturaInicio, LecturaPlanes } from "./tipos";
import { llamarEstudio } from "./llamar";
import { rutaPracticar } from "./intento";
import { useAbrirConversacion } from "./abrir-conversacion";
import { empezarTema } from "./empezar-tema";

/** La pregunta de la conversación vacía y de Inicio: la misma, sin segunda línea (decisión D1 de David, 16-dic-2026). */
export const PREGUNTA_VACIA = "¿Qué quieres aprender hoy?";

/** Una sugerencia de la conversación vacía: empezar un tema del plan (`tema`), un enlace (`ruta`) o, sin ninguno,
 * empezar a escribir una duda. */
export interface Sugerencia {
	id: "empezar" | "repasar" | "duda";
	texto: string;
	ruta?: string;
	tema?: { planId: string; elementoId: string };
}

/**
 * Hasta tres sugerencias, en este orden. Empujan a producir antes de exponerse, no a pedir respuestas:
 * 1. El siguiente tema sin hacer del primer plan activo, con la misma acción única que su fila en el plan: «Empezar:
 *    <tema>» (sin unidad: `empezarTema`) o «Continuar: <tema>» (con unidad: su página).
 * 2. «Repasar lo que vence hoy», si hay repasos de hoy.
 * 3. «Preguntar una duda», siempre.
 */
export function sugerenciasDeConversacionVacia(planes: LecturaPlanes | null, inicio: LecturaInicio | null): Sugerencia[] {
	const sugerencias: Sugerencia[] = [];
	for (const plan of planes?.planes ?? []) {
		if (plan.estado !== "activo") continue;
		const siguiente = plan.elementos.find((e) => e.tipo === "tema" && !e.hecho && e.unidad?.estado !== "archivada");
		if (!siguiente) continue;
		sugerencias.push(siguiente.unidad
			? { id: "empezar", texto: `Continuar: ${siguiente.titulo}`, ruta: `/unidad/${siguiente.unidad.id}` }
			: { id: "empezar", texto: `Empezar: ${siguiente.titulo}`, tema: { planId: plan.id, elementoId: siguiente.id } });
		break;
	}
	const repaso = inicio?.paso?.tipo === "repasar" ? inicio.paso : inicio?.repasos[0];
	if (repaso) sugerencias.push({ id: "repasar", texto: "Repasar lo que vence hoy", ruta: rutaPracticar(repaso.unitId, { volver: "/" }) });
	sugerencias.push({ id: "duda", texto: "Preguntar una duda" });
	return sugerencias.slice(0, 3);
}

/**
 * Las sugerencias de ahora mismo (lee el plan y el inicio de Estudio; si una lectura falla, esa sugerencia no se ofrece)
 * y la acción de «Empezar»: crea la unidad del tema y abre su conversación, o pide configurar un modelo (`dialogo`).
 */
export function useSugerenciasDeConversacionVacia(initialConfigured: boolean) {
	const conversacion = useAbrirConversacion(initialConfigured);
	const [fallo, setFallo] = useState<string | null>(null);
	const enCurso = useRef(false);
	const empezar = async ({ planId, elementoId }: NonNullable<Sugerencia["tema"]>) => {
		if (enCurso.current) return;
		enCurso.current = true;
		setFallo(null);
		try {
			await empezarTema(conversacion, planId, elementoId);
		} catch (e) {
			setFallo(e instanceof Error ? e.message : "No se pudo preparar el tema.");
		}
		enCurso.current = false;
	};
	const [lecturas, setLecturas] = useState<{ planes: LecturaPlanes | null; inicio: LecturaInicio | null }>({ planes: null, inicio: null });
	useEffect(() => {
		let vivo = true;
		void Promise.all([
			llamarEstudio<LecturaPlanes>("planes").catch(() => null),
			llamarEstudio<LecturaInicio>("inicio").catch(() => null),
		]).then(([planes, inicio]) => { if (vivo) setLecturas({ planes, inicio }); });
		return () => { vivo = false; };
	}, []);
	return { sugerencias: sugerenciasDeConversacionVacia(lecturas.planes, lecturas.inicio), empezar, error: fallo ?? conversacion.error, dialogo: conversacion.dialogo };
}
