"use client";

/**
 * Una superficie A2UI montada: un `MessageProcessor` propio (un segundo `createSurface` con el mismo id en un mismo
 * procesador es un error de integridad; ADR 0008), el catálogo `nucleo`, el Markdown de la app y el
 * `outboundListener`. Solo cliente: `<A2uiSurface>` rompe el SSR (`Missing getServerSnapshot`), así que este módulo
 * se carga con `next/dynamic({ ssr: false })` desde `anfitrion-de-superficies.tsx`.
 */

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { A2uiSurface, MarkdownComponentContext } from "@a2ui/react";
import type { A2uiActionMessage, A2uiCreateSurface } from "@/src/core";
import { SuperficieContext } from "./contexto";
import { Markdown } from "./markdown";
import { crearProcesador } from "./procesador";

export interface SuperficieProps {
	mensaje: A2uiCreateSurface;
	/** El `toolCallId` de la parte del cliente: manda sobre el del mensaje, porque los ids de llamada pueden remapearse en el cable. */
	surfaceId: string;
	activa: boolean;
	/** Entrega la acción al servidor; `false` si no se aceptó, para que la superficie no se quede esperando. */
	onAction: (action: A2uiActionMessage) => Promise<boolean>;
	/** Lo que se pinta si la superficie no valida o su renderer falla (por ejemplo, la tarjeta resuelta de siempre). */
	fallback?: ReactNode;
	/** Avisa de que la superficie no se pudo pintar (no valida o su renderer falla), para que quien la aloja ofrezca
	 *  otra vía; sobre todo cuando espera una respuesta y `fallback` no basta. */
	onFallo?: () => void;
	/** La pregunta es una comprobación de fase teach: llega plegada tras «Comprobar lo entendido». */
	plegable?: boolean;
	/** Descarta la pregunta pendiente (el mismo efecto que el diálogo de abortar). */
	onDescartar?: () => void;
}

export default function Superficie({ mensaje, surfaceId, activa, onAction, fallback = null, onFallo, plegable = false, onDescartar }: SuperficieProps) {
	const onActionRef = useRef(onAction);
	onActionRef.current = onAction;
	const onFalloRef = useRef(onFallo);
	onFalloRef.current = onFallo;
	const [enviando, setEnviando] = useState(false);
	// Una vez abierta, la comprobación no se vuelve a plegar.
	const [abierta, setAbierta] = useState(false);

	// La misma superficie vuelve a llegar con otra identidad en cada render del padre: el procesador solo se rehace
	// cuando cambia su contenido (por ejemplo, de pendiente a resuelta), para no perder la selección en cada render.
	const contenido = JSON.stringify(mensaje);
	const processor = useMemo(
		() => crearProcesador(mensaje, surfaceId, (action) => {
			setEnviando(true);
			onActionRef.current(action).then(
				(aceptada) => { if (!aceptada) setEnviando(false); },
				() => setEnviando(false),
			);
		}),
		[contenido, surfaceId],
	);

	const surface = processor?.model.surfacesMap.get(surfaceId);
	const pintable = surface !== undefined;
	useEffect(() => {
		if (!pintable) onFalloRef.current?.();
	}, [pintable]);
	if (!surface) return <>{fallback}</>;
	return (
		<SuperficieContext.Provider value={{ activa, enviando, plegada: plegable && !abierta, abrir: () => setAbierta(true), descartar: activa ? onDescartar : undefined }}>
			<MarkdownComponentContext.Provider value={Markdown}>
				<div className="my-3" data-a2ui-surface={surfaceId}>
					<A2uiSurface surface={surface} />
				</div>
			</MarkdownComponentContext.Provider>
		</SuperficieContext.Provider>
	);
}
