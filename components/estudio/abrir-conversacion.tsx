"use client";

/**
 * Conversaciones con contexto (ADR 0003): «Estudiar con el tutor» (y, en los
 * tickets 05 y 06, «Preguntar al tutor» y «Discutir») crean una conversación
 * nueva cuyo primer mensaje lleva la unidad, el pasaje o el intento, y
 * navegan a ella. La crea el núcleo; Estudio compone el contexto y la
 * registra en su espacio y con su unidad.
 */
import { useState } from "react";
import { useRouter } from "next/navigation";
import { SetupDialog } from "@/components/setup-dialog";
import { openModelPicker, selectedModelUnavailable, useModelSetup } from "@/components/setup-cta";
import { OPENING_PROMPT_FAILURE, stashOpeningPrompt } from "@/components/opening-prompt";

/** Lo que quien estudia quiere del tutor sobre un pasaje del lector; sin intención, el tutor empieza preguntándole qué entiende. */
export type IntencionLector = "entender" | "contrastar" | "contradiccion";

export type ContextoEstudio =
	| { tipo: "unidad"; unitId: string; /** Solo desde «Empezar»: el tutor ya sabe qué quiere quien estudia y solo pregunta el tiempo. */ intencion?: "aprender" }
	| { tipo: "pasaje"; documentId: string; page?: number; lines?: { start: number; end?: number }; quote: string; unitId?: string; intencion?: IntencionLector; nota?: { notebookId: string; blockId: string } }
	| { tipo: "intento"; attemptId: string }
	| { tipo: "recomendacion"; recomendacionId: string };

/** Crea la conversación con su contexto; devuelve su id o lanza con el motivo. */
export async function crearConversacion(titulo: string, contexto?: ContextoEstudio): Promise<string> {
	const res = await fetch("/api/chats", {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(contexto ? { title: titulo, studyContext: contexto } : { title: titulo }),
	});
	const body = await res.json().catch(() => null) as { id?: unknown; error?: unknown } | null;
	if (!res.ok) throw new Error(typeof body?.error === "string" ? body.error : "No se pudo abrir la conversación.");
	if (typeof body?.id !== "string" || !/^[A-Za-z0-9_-]+$/.test(body.id)) throw new Error("No se pudo abrir la conversación.");
	return body.id;
}

/** El prompt corto que «Estudiar con el tutor» deja escrito en el chat para que quien estudia lo retoque y lo envíe.
 * Solo en las conversaciones de una unidad; las de un pasaje o un intento ya llevan su propio arranque. */
export function plantillaDe(titulo: string, contexto: ContextoEstudio): string | null {
	if (contexto.tipo !== "unidad") return null;
	return `Quiero estudiar «${titulo}». Pregúntame primero qué sé y después explícame lo esencial paso a paso.`;
}

/** Con las mismas guardas que el inicio: sin modelos o sin clave no se crea
 * una conversación que no podría responder; se ofrece configurarlos. */
export function useAbrirConversacion(initialConfigured: boolean) {
	const router = useRouter();
	const { catalog, configured, zeroKeys } = useModelSetup(initialConfigured);
	const [configurar, setConfigurar] = useState(false);
	const [abriendo, setAbriendo] = useState(false);
	const [error, setError] = useState<string | null>(null);

	/** Si hay modelo con el que responder; si no, ofrece configurarlo y devuelve false. */
	const puedeAbrir = (): boolean => {
		if (!configured || zeroKeys) { setConfigurar(true); return false; }
		const strong = catalog?.slots.strong?.model;
		if (selectedModelUnavailable(catalog, strong ? `${strong.provider}:${strong.id}` : undefined)) { openModelPicker(); return false; }
		return true;
	};

	/** Con `mensaje`, la conversación nace con ese primer mensaje ya enviado; sin él, deja la plantilla escrita para retocarla. */
	const abrir = async (titulo: string, contexto: ContextoEstudio | undefined, mensaje?: string) => {
		if (!puedeAbrir()) return;
		setAbriendo(true);
		setError(null);
		try {
			const id = await crearConversacion(titulo, contexto);
			// La plantilla queda escrita en la caja del chat, sin enviar: `attempted` hace que el chat la ponga en el
			// compositor en vez de mandarla (components/chat.tsx, apertura interrumpida).
			if (mensaje) {
				if (!stashOpeningPrompt(id, mensaje)) throw new Error(OPENING_PROMPT_FAILURE);
			} else if (contexto) {
				const texto = plantillaDe(titulo, contexto);
				if (texto) stashOpeningPrompt(id, texto, true);
			}
			router.push(`/chat/${id}`);
		} catch (e) {
			setError(e instanceof Error ? e.message : "No se pudo abrir la conversación.");
			setAbriendo(false);
		}
	};

	/** Una conversación sin contexto de estudio que nace con su primer mensaje ya enviado. */
	const preguntar = (titulo: string, mensaje: string) => abrir(titulo, undefined, mensaje);

	const dialogo = <SetupDialog open={configurar} onClose={() => setConfigurar(false)} onDone={() => setConfigurar(false)} />;
	return { abrir, preguntar, puedeAbrir, abriendo, error, dialogo };
}
