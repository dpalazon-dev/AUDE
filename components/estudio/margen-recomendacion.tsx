"use client";

/**
 * La Recomendación del tutor en el margen de un cuaderno (spec «Recomendaciones del tutor», ticket 24; decisiones 09.5, 11.4 y 12.6).
 * Es la misma superficie `RecomendacionDelTutor` (la decisión, el motivo y las píldoras son las del spotlight) montada como una
 * tarjeta más del margen, sin penumbra ni personaje (`enMargen` en el contexto del tutor). Se ancla arriba del margen, la primera
 * de la columna: no siempre tiene que ver con el cuaderno ni con una frase suya, y arriba es donde no tapa ni mueve a los
 * comentarios anclados.
 *
 * Cuándo entra: es lo que hace el spotlight en otras páginas, pero sin esperar a que David salga. Tras la última edición guarda los
 * ocho segundos de pausa (`useEdicionReciente`), no entra en «Solo escucha» (el margen calla y la recomendación espera: al salir
 * del modo entra aquí, al salir del cuaderno entra el spotlight) y «Lee y comenta solo» no la afecta (solo mira el propósito, no el
 * modo). Al entrar se anota `mostradaEn` como en el spotlight: es lo que evita que repita al salir y lo que pinta la línea de la
 * barra lateral. No roba el foco. Si David la reabre desde la línea, el spotlight (un acto suyo) toma el relevo y la tarjeta se retira.
 */
import { useMemo } from "react";
import { ContextoDelTutorReact } from "@/components/a2ui/contexto-del-tutor";
import { SuperficieDeRegistro } from "@/components/a2ui/superficie-de-registro";
import { SOLO_ESCUCHA } from "./cuadernos";
import { rutaDelAncla, useEdicionReciente, useRecomendacionAcogida, type RecomendacionVigente } from "./recomendacion-vigente";

/** Su sitio en las posiciones del margen (`data-margen-id`): sin párrafo del que colgar, va el primero. */
export const ID_DE_LA_RECOMENDACION = "recomendacion-del-tutor";

/** La recomendación que el margen del cuaderno debe mostrar ahora, o null. `proposito` es el del cuaderno abierto. */
export function useRecomendacionDelMargen(proposito: string | undefined): RecomendacionVigente | null {
	const edicionReciente = useEdicionReciente(true);
	return useRecomendacionAcogida({ calla: proposito === SOLO_ESCUCHA, espera: edicionReciente });
}

/** La superficie de la recomendación en el contexto de tarjeta (margen o lateral), con «Ver <objeto>» (el ancla no es esta página). */
export function ContenidoDeLaRecomendacion({ recomendacion, abrir }: { recomendacion: RecomendacionVigente; abrir(ruta: string): void }) {
	const ruta = rutaDelAncla(recomendacion.ancla);
	const objeto = recomendacion.objeto || "el plan";
	const contexto = useMemo(() => ({ enLinea: false, enMargen: true, ver: { objeto, ir: () => abrir(ruta) } }), [objeto, ruta, abrir]);
	return (
		<ContextoDelTutorReact.Provider value={contexto}>
			<SuperficieDeRegistro componente="RecomendacionDelTutor" id={recomendacion.id} navegarRuta={abrir} />
		</ContextoDelTutorReact.Provider>
	);
}

/** La tarjeta del margen: la superficie como una más de la columna. */
export function RecomendacionEnElMargen({ recomendacion, top, abrir }: { recomendacion: RecomendacionVigente; top?: number; abrir(ruta: string): void }) {
	return (
		<article
			data-margen-id={ID_DE_LA_RECOMENDACION} data-recomendacion-del-tutor
			style={{ "--top": top === undefined ? undefined : `${top}px` } as React.CSSProperties}
			className="@min-[53rem]/pagina:absolute @min-[53rem]/pagina:inset-x-0 @min-[53rem]/pagina:top-[var(--top)] rounded-md border border-border bg-card px-3 py-2 font-prose text-[0.8125rem] leading-[1.35rem] text-foreground/90"
		>
			<ContenidoDeLaRecomendacion recomendacion={recomendacion} abrir={abrir} />
		</article>
	);
}
