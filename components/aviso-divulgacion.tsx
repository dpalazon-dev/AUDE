"use client";

import { useCallback, useEffect, useState } from "react";
import { GlobeIcon } from "lucide-react";
import { ErrorConcesiones, leerDivulgacion, permitirDivulgacion, quitarDivulgacion, type EstadoDivulgacion } from "./concesiones-cliente";

/**
 * El estado de «investigar en internet» de una conversacion con datos privados (H1).
 *
 * Leer no es divulgar: cuando el tutor ha leido archivos del alumno, `research` no se despacha hasta que el
 * alumno lo permita con un gesto nativo. Este aviso solo aparece en conversaciones marcadas:
 *   - sin permiso: «Investigación en internet bloqueada en esta conversación porque el tutor ha leído tus archivos · Permitir…»
 *   - con permiso: «Investigación en internet permitida · Quitar»
 * Quitar estrecha, no pide gesto. Una conversacion sin datos privados no muestra nada.
 */
/** Aviso entre los componentes de una misma conversacion: quien cambia el permiso lo anuncia y los demas releen. */
const EVENTO_DIVULGACION = "lh:divulgacion";

export function useDivulgacion(chatId: string | null): {
	estado: EstadoDivulgacion | null;
	error: string;
	ocupado: boolean;
	permitir: () => Promise<void>;
	quitar: () => Promise<void>;
} {
	const [estado, setEstado] = useState<EstadoDivulgacion | null>(null);
	const [error, setError] = useState("");
	const [ocupado, setOcupado] = useState(false);
	useEffect(() => {
		if (!chatId) { setEstado(null); return; }
		let vigente = true;
		const leer = () => { leerDivulgacion(chatId).then((e) => { if (vigente) setEstado(e); }, () => { /* sin estado: no se muestra nada */ }); };
		const alCambiar = (event: Event) => { if ((event as CustomEvent<{ chatId?: string }>).detail?.chatId === chatId) leer(); };
		leer();
		window.addEventListener(EVENTO_DIVULGACION, alCambiar);
		return () => { vigente = false; window.removeEventListener(EVENTO_DIVULGACION, alCambiar); };
	}, [chatId]);
	const ejecutar = useCallback(async (accion: () => Promise<EstadoDivulgacion | null>) => {
		setError("");
		setOcupado(true);
		try {
			const siguiente = await accion();
			if (siguiente) { // null = el usuario cancelo el dialogo nativo: nada cambia
				setEstado(siguiente);
				if (chatId) window.dispatchEvent(new CustomEvent(EVENTO_DIVULGACION, { detail: { chatId } }));
			}
		} catch (e) {
			setError(e instanceof ErrorConcesiones ? e.message : "No se pudo cambiar el permiso. Inténtalo de nuevo.");
		} finally { setOcupado(false); }
	}, [chatId]);
	const permitir = useCallback(async () => {
		if (chatId && estado) await ejecutar(() => permitirDivulgacion(chatId, estado.gestoNativo));
	}, [chatId, estado, ejecutar]);
	const quitar = useCallback(async () => {
		if (chatId) await ejecutar(() => quitarDivulgacion(chatId));
	}, [chatId, ejecutar]);
	return { estado, error, ocupado, permitir, quitar };
}

const BOTON = "rounded px-1.5 py-0.5 text-foreground underline underline-offset-2 hover:bg-accent disabled:opacity-50";

/** Contenido del aviso, sin envoltorio: lo usan el hilo (cuando research se niega) y el menu de adjuntar. */
export function EstadoDeDivulgacion({ chatId, className = "" }: { chatId: string | null; className?: string }) {
	const { estado, error, ocupado, permitir, quitar } = useDivulgacion(chatId);
	if (!estado?.datosPrivados) return null;
	const concedida = estado.concedida !== undefined;
	return (
		<div data-testid="aviso-divulgacion" data-estado={concedida ? "permitida" : "bloqueada"} role="status"
			className={`flex flex-wrap items-center gap-x-1 gap-y-0.5 text-xs text-muted-foreground ${className}`}>
			<GlobeIcon className="size-3 shrink-0" aria-hidden />
			{concedida
				? <span>Investigación en internet permitida</span>
				: <span>Investigación en internet bloqueada en esta conversación porque el tutor ha leído tus archivos</span>}
			<span aria-hidden>·</span>
			{concedida
				? <button type="button" className={BOTON} disabled={ocupado} onClick={() => { void quitar(); }}>Quitar</button>
				: <button type="button" className={BOTON} disabled={ocupado} onClick={() => { void permitir(); }}>Permitir…</button>}
			{error && <span role="alert" className="basis-full text-error">{error}</span>}
		</div>
	);
}
