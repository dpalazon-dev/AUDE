"use client";

import { createContext } from "react";

/** Lo que el anfitrión de superficies da a los componentes del catálogo y ellos no pueden saber por sí solos. */
export interface ContextoDeSuperficie {
	/** La superficie espera a David (la pregunta pendiente que toca); las demás se ven inertes. */
	activa: boolean;
	/** Una acción salió hacia el servidor y no ha vuelto: el componente se bloquea hasta la versión resuelta o hasta el rechazo. */
	enviando: boolean;
}

export const SuperficieContext = createContext<ContextoDeSuperficie>({ activa: true, enviando: false });
