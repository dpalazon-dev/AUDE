"use client";

import { createContext } from "react";
import type { BorradorDeSuperficie } from "@/src/core";
import type { Dibujo } from "@/components/dibujar/use-dibujo";
import type { DatosDeTrabajo } from "./trabajo-vista";

/** Lo que el anfitrión de superficies da a los componentes del catálogo y ellos no pueden saber por sí solos. */
export interface ContextoDeSuperficie {
	/** La superficie espera a quien estudia (la pregunta pendiente que toca); las demás se ven inertes. */
	activa: boolean;
	/** Una acción salió hacia el servidor y no ha vuelto: el componente se bloquea hasta la versión resuelta o hasta el rechazo. */
	enviando: boolean;
	/** Una comprobación de fase teach llega plegada tras «Comprobar lo entendido» hasta que quien estudia la abre. */
	plegada: boolean;
	abrir: () => void;
	/** Descarta la pregunta pendiente (el mismo efecto que el diálogo de abortar); ausente si la superficie no se puede descartar. */
	descartar?: () => void;
	/** Lo que quien estudia dejó escrito en esta superficie (solo la activa); se usa como valor inicial de sus campos. */
	borrador?: BorradorDeSuperficie;
	/** Guarda lo que quien estudia escribe (solo la activa), para que sobreviva a navegar y para el hilo lateral. */
	guardarBorrador?: (cambio: Partial<BorradorDeSuperficie>) => void;
	/** Cuántas acciones ha aceptado ya el servidor sin cerrar la superficie (solo las de varios turnos, como el intento de un
	 *  problema): el campo se vacía al subir, no antes, y un envío rechazado deja lo escrito. */
	envios: number;
	/** Por qué ahora no se puede enviar (por ejemplo, la compactación del contexto): la superficie deshabilita el envío y lo dice. */
	bloqueo?: string;
	/** El lienzo «Dibujar» de la sesión, para las superficies que adjuntan un dibujo (el intento de un problema). */
	dibujo?: Dibujo;
	/** Solo `Trabajo` resuelta: el resultado del mismo mensaje (el steer) y dónde está. La superficie lleva solo la referencia. */
	trabajo?: DatosDeTrabajo;
}

export const SuperficieContext = createContext<ContextoDeSuperficie>({ activa: true, enviando: false, plegada: false, abrir: () => {}, envios: 0 });
