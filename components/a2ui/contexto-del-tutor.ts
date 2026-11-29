"use client";

import { createContext, useContext } from "react";

/**
 * Dónde está David respecto a la evidencia, cosa que solo sabe el cliente (la superficie es la proyección del registro y no
 * lo lleva). Quien monta el spotlight lo provee; sin proveedor, David está en la página del ancla.
 *
 * - `enLinea`: no está en la página del ancla; la evidencia es la línea de la barra lateral (`[data-linea-del-tutor]`).
 * - `reabierta`: David lo reabrió desde la línea; la entrada animada fue la primera vez, así que mensajes y píldoras salen completos.
 * - `ver`: solo en la línea y fuera de la página del ancla, el objeto de la recomendación («Ver <objeto>») y cómo llegar a su ancla.
 */
export interface ContextoDelTutor {
	enLinea: boolean;
	reabierta?: boolean;
	ver?: { objeto: string; ir: () => void };
}

export const ContextoDelTutorReact = createContext<ContextoDelTutor>({ enLinea: false });
export const useContextoDelTutor = () => useContext(ContextoDelTutorReact);
