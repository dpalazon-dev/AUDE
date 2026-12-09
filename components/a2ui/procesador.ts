"use client";

import { MessageProcessor } from "@a2ui/web_core";
import type { ReactCatalogComponent } from "@a2ui/react";
import { catalogIdActual, type A2uiActionMessage, type A2uiCreateSurface } from "@/src/core";
import { estudio } from "./catalogo-estudio";
import { nucleo } from "./catalogo-nucleo";

/** Un `MessageProcessor` para una superficie, ya cargada con su `createSurface` (el `surfaceId` del cliente manda
 *  sobre el del mensaje). Las acciones llegan a `alAccion` tal cual, sin el `catalogId` que añade el renderer.
 *
 *  Devuelve `undefined` si el mensaje no valida contra el catálogo.
 *
 *  Cualquier `callAgentFunction` recibe error inmediato: no hay canal hacia el agente para funciones (no se usa
 *  `AgentFunction`) y toda función no registrada en local se enruta sola al agente, de modo que sin esta respuesta
 *  la UI quedaría pendiente de algo que no va a llegar. */
export function crearProcesador(
	mensaje: A2uiCreateSurface,
	surfaceId: string,
	alAccion: (action: A2uiActionMessage) => void,
): MessageProcessor<ReactCatalogComponent> | undefined {
	const processor: MessageProcessor<ReactCatalogComponent> = new MessageProcessor([nucleo, estudio], undefined, {
		unifiedOutbound: true,
		outboundListener: (saliente) => {
			if ("action" in saliente && saliente.action) {
				const { catalogId: _catalogId, ...action } = saliente.action as A2uiActionMessage & { catalogId?: string };
				alAccion(action);
			} else if ("callAgentFunction" in saliente && saliente.callAgentFunction) {
				processor.rpc.handleAgentFunctionResponse({
					version: "1.0",
					agentFunctionResponse: {
						functionCallId: saliente.callAgentFunction.functionCallId,
						error: { code: "NOT_SUPPORTED", message: "Esta aplicación no atiende llamadas a funciones del agente." },
					},
				});
			} else if ("error" in saliente) {
				console.error("[a2ui]", saliente);
			}
		},
	});
	// Una superficie guardada que ya no valida (catálogo cambiado, registro editado) no puede tumbar la conversación:
	// `processMessages` lanza, así que se captura aquí y el anfitrión cae a su alternativa.
	try {
		processor.processMessages([{ ...mensaje, createSurface: { ...mensaje.createSurface, surfaceId, catalogId: catalogIdActual(mensaje.createSurface.catalogId) } }] as never);
	} catch (error) {
		console.error("[a2ui] superficie no válida", surfaceId, error);
		return undefined;
	}
	return processor;
}
