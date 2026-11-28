"use client";

import { MessageProcessor } from "@a2ui/web_core";
import type { ReactCatalogComponent } from "@a2ui/react";
import type { A2uiActionMessage, A2uiCreateSurface } from "@/src/core";
import { nucleo } from "./catalogo-nucleo";

/** Un `MessageProcessor` para una superficie, ya cargada con su `createSurface` (el `surfaceId` del cliente manda
 *  sobre el del mensaje). Las acciones llegan a `alAccion` tal cual, sin el `catalogId` que añade el renderer.
 *
 *  Cualquier `callAgentFunction` recibe error inmediato: no hay canal hacia el agente para funciones (no se usa
 *  `AgentFunction`) y toda función no registrada en local se enruta sola al agente, de modo que sin esta respuesta
 *  la UI quedaría pendiente de algo que no va a llegar. */
export function crearProcesador(
	mensaje: A2uiCreateSurface,
	surfaceId: string,
	alAccion: (action: A2uiActionMessage) => void,
): MessageProcessor<ReactCatalogComponent> {
	const processor: MessageProcessor<ReactCatalogComponent> = new MessageProcessor([nucleo], undefined, {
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
	processor.processMessages([{ ...mensaje, createSurface: { ...mensaje.createSurface, surfaceId } }] as never);
	return processor;
}
