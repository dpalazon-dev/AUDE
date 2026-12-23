"use client";

import { useEffect, useState } from "react";
import type { LecturaInicio, LecturaPlanes } from "./tipos";
import { llamarEstudio } from "./llamar";
import { rutaPracticar } from "./intento";
import { rutaPlan } from "./plan";

/** La pregunta de la conversación vacía y de Inicio: la misma, sin segunda línea (decisión D1 de David, 16-dic-2026). */
export const PREGUNTA_VACIA = "¿Qué quieres aprender hoy?";

/** Una sugerencia de la conversación vacía: un enlace (`ruta`) o, sin ruta, empezar a escribir una duda. */
export interface Sugerencia {
	id: "empezar" | "repasar" | "duda";
	texto: string;
	ruta?: string;
}

/**
 * Hasta tres sugerencias, en este orden. Empujan a producir antes de exponerse, no a pedir respuestas:
 * 1. «Empezar: <tema>», si hay un plan activo con un tema sin hacer. Enlaza a la página del plan con ese tema resaltado
 *    (`?tema=`); cuando «Empezar» exista como operación de Estudio (rama `feat/plan-to-work`), enlazará a ella.
 * 2. «Repasar lo que vence hoy», si hay repasos de hoy.
 * 3. «Preguntar una duda», siempre.
 */
export function sugerenciasDeConversacionVacia(planes: LecturaPlanes | null, inicio: LecturaInicio | null): Sugerencia[] {
	const sugerencias: Sugerencia[] = [];
	for (const plan of planes?.planes ?? []) {
		if (plan.estado !== "activo") continue;
		const siguiente = plan.elementos.find((e) => e.tipo === "tema" && !e.hecho);
		if (!siguiente) continue;
		sugerencias.push({ id: "empezar", texto: `Empezar: ${siguiente.titulo}`, ruta: `${rutaPlan(plan.id)}?tema=${encodeURIComponent(siguiente.id)}` });
		break;
	}
	const repaso = inicio?.paso?.tipo === "repasar" ? inicio.paso : inicio?.repasos[0];
	if (repaso) sugerencias.push({ id: "repasar", texto: "Repasar lo que vence hoy", ruta: rutaPracticar(repaso.unitId, { volver: "/" }) });
	sugerencias.push({ id: "duda", texto: "Preguntar una duda" });
	return sugerencias.slice(0, 3);
}

/** Las sugerencias de ahora mismo: lee el plan y el inicio de Estudio; si una lectura falla, esa sugerencia no se ofrece. */
export function useSugerenciasDeConversacionVacia(): Sugerencia[] {
	const [lecturas, setLecturas] = useState<{ planes: LecturaPlanes | null; inicio: LecturaInicio | null }>({ planes: null, inicio: null });
	useEffect(() => {
		let vivo = true;
		void Promise.all([
			llamarEstudio<LecturaPlanes>("planes").catch(() => null),
			llamarEstudio<LecturaInicio>("inicio").catch(() => null),
		]).then(([planes, inicio]) => { if (vivo) setLecturas({ planes, inicio }); });
		return () => { vivo = false; };
	}, []);
	return sugerenciasDeConversacionVacia(lecturas.planes, lecturas.inicio);
}
