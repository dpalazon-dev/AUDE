"use client";

/** Lo que el cliente lee de la Recomendación del tutor vigente del espacio activo (la primera de la operación `recomendaciones` de Estudio). */
export interface RecomendacionVigente {
	id: string;
	tipo: string;
	ancla: { tipo: "plan" | "unidad"; id: string };
	elementoId: string | null;
	/** Cuándo David la dejó para más tarde (la primera vez); null si aún no hubo entrada. */
	aplazadaEn: string | null;
	/** Cuándo se abrió el spotlight (la primera vez); null si nunca. */
	mostradaEn: string | null;
	/** De qué habla: la tarea (o, si ya no está, el plan), o la unidad. */
	titulo: string;
	/** El objeto al que se ancla (el plan o la unidad): «Ver <objeto>». */
	objeto: string;
}
