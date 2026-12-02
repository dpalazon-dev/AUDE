"use client";

/**
 * Una superficie A2UI montada: un `MessageProcessor` propio (un segundo `createSurface` con el mismo id en un mismo
 * procesador es un error de integridad; ADR 0008), el catálogo `nucleo`, el Markdown de la app y el
 * `outboundListener`. Solo cliente: `<A2uiSurface>` rompe el SSR (`Missing getServerSnapshot`), así que este módulo
 * se carga con `next/dynamic({ ssr: false })` desde `anfitrion-de-superficies.tsx`.
 */

import { useMemo, useRef, useState, type ReactNode } from "react";
import { A2uiSurface, MarkdownComponentContext } from "@a2ui/react";
import type { A2uiActionMessage, A2uiCreateSurface, BorradorDeSuperficie } from "@/src/core";
import type { Dibujo } from "@/components/dibujar/use-dibujo";
import type { DatosDeTrabajo } from "./trabajo-vista";
import { SuperficieContext } from "./contexto";
import { Markdown } from "./markdown";
import { crearProcesador } from "./procesador";

export interface SuperficieProps {
	mensaje: A2uiCreateSurface;
	/** El `toolCallId` de la parte del cliente: manda sobre el del mensaje, porque los ids de llamada pueden remapearse en el cable. */
	surfaceId: string;
	activa: boolean;
	/** Entrega la acción al servidor; `false` si no se aceptó, para que la superficie no se quede esperando. `alAceptar` solo se
	 *  pasa a las superficies de varios turnos: avisa en cuanto el servidor acepta la acción, antes de que acabe el turno. */
	onAction: (action: A2uiActionMessage, alAceptar?: () => void) => Promise<boolean>;
	/** La superficie sobrevive a sus acciones (el problema activo recibe un intento tras otro): se desbloquea cuando el envío
	 *  termina, no cuando llega otra versión de la superficie. */
	multiturno?: boolean;
	/** El lienzo «Dibujar» de la sesión, para las superficies que adjuntan un dibujo. */
	dibujo?: Dibujo;
	/** Por qué ahora no se puede enviar: la superficie deshabilita el envío y lo dice en lugar de fallar en silencio. */
	bloqueo?: string;
	/** Lo que se pinta si la superficie no valida o su renderer falla (por ejemplo, la tarjeta resuelta de siempre). */
	fallback?: ReactNode;
	/** La pregunta es una comprobación de fase teach: llega plegada tras «Comprobar lo entendido». */
	plegable?: boolean;
	/** Descarta la pregunta pendiente (el mismo efecto que el diálogo de abortar). */
	onDescartar?: () => void;
	/** Lo que quien estudia dejó escrito y dónde se guarda lo que escribe (solo la pregunta activa). */
	borrador?: BorradorDeSuperficie;
	onBorrador?: (cambio: Partial<BorradorDeSuperficie>) => void;
	/** Solo `Trabajo` resuelta: el resultado del mensaje que la porta (la superficie nunca lo lleva). */
	trabajo?: DatosDeTrabajo;
}

export default function Superficie({ mensaje, surfaceId, activa, onAction, fallback = null, plegable = false, onDescartar, borrador, onBorrador, multiturno = false, dibujo, bloqueo, trabajo }: SuperficieProps) {
	const onActionRef = useRef(onAction);
	onActionRef.current = onAction;
	const [enviando, setEnviando] = useState(false);
	// Una vez abierta, la comprobación no se vuelve a plegar.
	const [abierta, setAbierta] = useState(false);
	const [envios, setEnvios] = useState(0);

	// La misma superficie vuelve a llegar con otra identidad en cada render del padre: el procesador solo se rehace
	// cuando cambia su contenido (por ejemplo, de pendiente a resuelta), para no perder la selección en cada render.
	const contenido = JSON.stringify(mensaje);
	const processor = useMemo(
		() => crearProcesador(mensaje, surfaceId, (action) => {
			setEnviando(true);
			onActionRef.current(action, multiturno ? () => setEnvios((n) => n + 1) : undefined).then(
				(aceptada) => { if (!aceptada || multiturno) setEnviando(false); },
				() => setEnviando(false),
			);
		}),
		[contenido, surfaceId, multiturno],
	);

	const surface = processor?.model.surfacesMap.get(surfaceId);
	if (!surface) return <>{fallback}</>;
	return (
		<SuperficieContext.Provider value={{ activa, enviando, plegada: plegable && !abierta, abrir: () => setAbierta(true), descartar: activa ? onDescartar : undefined, borrador: activa ? borrador : undefined, guardarBorrador: activa ? onBorrador : undefined, envios, dibujo, bloqueo, trabajo }}>
			<MarkdownComponentContext.Provider value={Markdown}>
				<div className="my-3" data-a2ui-surface={surfaceId}>
					<A2uiSurface surface={surface} />
				</div>
			</MarkdownComponentContext.Provider>
		</SuperficieContext.Provider>
	);
}
