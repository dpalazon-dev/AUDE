"use client";

import { createContext } from "react";
import type { BorradorDeSuperficie } from "@/src/core";

/** Lo que el anfitrión de superficies da a los componentes del catálogo y ellos no pueden saber por sí solos. */
export interface ContextoDeSuperficie {
	/** La superficie espera a David (la pregunta pendiente que toca); las demás se ven inertes. */
	activa: boolean;
	/** Una acción salió hacia el servidor y no ha vuelto: el componente se bloquea hasta la versión resuelta o hasta el rechazo. */
	enviando: boolean;
	/** Una comprobación de fase teach llega plegada tras «Comprobar lo entendido» hasta que David la abre. */
	plegada: boolean;
	abrir: () => void;
	/** Descarta la pregunta pendiente (el mismo efecto que el diálogo de abortar); ausente si la superficie no se puede descartar. */
	descartar?: () => void;
	/** Lo que David dejó escrito en esta superficie (solo la activa); se usa como valor inicial de sus campos. */
	borrador?: BorradorDeSuperficie;
	/** Guarda lo que David escribe (solo la activa), para que sobreviva a navegar y para el hilo lateral. */
	guardarBorrador?: (cambio: Partial<BorradorDeSuperficie>) => void;
}

export const SuperficieContext = createContext<ContextoDeSuperficie>({ activa: true, enviando: false, plegada: false, abrir: () => {} });
