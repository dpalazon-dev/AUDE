"use client";

/**
 * La Recomendación del tutor en el lateral de una conversación (spec «Recomendaciones del tutor», ticket 25; decisiones 09.5 y 12.6).
 * Es la misma superficie `RecomendacionDelTutor` que el margen del cuaderno (`ContenidoDeLaRecomendacion`: mismo bocadillo, sin
 * penumbra ni personaje ni diálogo) en una columna propia a la derecha del hilo, hermana de la transcripción y nunca dentro de ella.
 *
 * Cuándo entra: no mientras el tutor responde (`ocupado`) ni mientras David escribe en el compositor (los mismos ocho segundos de
 * pausa que el margen, `useEdicionReciente`: el turno se asienta justo cuando suele empezar a escribir y la columna estrecharía el
 * compositor) y sí cuando el turno se asienta y deja de teclear; no roba el foco y se anuncia una sola vez
 * (lo hace la propia tarjeta). Lo ya mostrado no se retira al empezar otro turno: que la columna entre y salga con cada mensaje
 * movería la transcripción. Al entrar se anota `mostradaEn` como en el margen, y por eso el spotlight no repite al salir de la
 * conversación (`entrada-del-tutor.tsx` no entra en `/chat/`). Si David la reabre desde la línea de la barra lateral, el spotlight
 * toma el relevo y la columna se retira.
 */
import { ContenidoDeLaRecomendacion } from "./margen-recomendacion";
import { useEdicionReciente, useRecomendacionAcogida } from "./recomendacion-vigente";

/** La columna del lateral, o nada. `ocupado`: el tutor está respondiendo. `abrir` lleva a la página del ancla («Ver <objeto>»). */
export function RecomendacionEnElLateral({ ocupado, abrir }: { ocupado: boolean; abrir(ruta: string): void }) {
	const edicionReciente = useEdicionReciente(true);
	const recomendacion = useRecomendacionAcogida({ calla: false, espera: ocupado || edicionReciente });
	if (!recomendacion) return null;
	return (
		<div data-lateral-recomendacion className="w-72 max-w-[40%] shrink-0 overflow-y-auto border-l border-border bg-background p-3 font-prose text-[0.8125rem] leading-[1.35rem] text-foreground/90">
			<div data-recomendacion-del-tutor>
				<ContenidoDeLaRecomendacion recomendacion={recomendacion} abrir={abrir} />
			</div>
		</div>
	);
}
