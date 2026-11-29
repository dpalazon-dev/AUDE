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
import { useEffect, useMemo, useRef, useState } from "react";
import { ContextoDelTutorReact } from "@/components/a2ui/contexto-del-tutor";
import { SuperficieDeRegistro } from "@/components/a2ui/superficie-de-registro";
import { EVENTO_DECISION, type DetalleDeDecision } from "@/src/core";
import { SOLO_ESCUCHA } from "./cuadernos";
import { llamarEstudio } from "./llamar";
import { EVENTO_REABRIR_RECOMENDACION, rutaDelAncla, useEdicionReciente, useRecomendacionVigente, type DetalleDeReabrirRecomendacion, type RecomendacionVigente } from "./recomendacion-vigente";

/** Su sitio en las posiciones del margen (`data-margen-id`): sin párrafo del que colgar, va el primero. */
export const ID_DE_LA_RECOMENDACION = "recomendacion-del-tutor";

/** La recomendación que el margen del cuaderno debe mostrar ahora, o null. `proposito` es el del cuaderno abierto. */
export function useRecomendacionDelMargen(proposito: string | undefined): RecomendacionVigente | null {
	const recomendacion = useRecomendacionVigente();
	const edicionReciente = useEdicionReciente(true);
	// La que ya se mostró en esta apertura del cuaderno (aunque `mostradaEn` ya esté puesto) y las que David decidió o reabrió.
	const [mostrada, setMostrada] = useState<string | null>(null);
	const [retiradas, setRetiradas] = useState<ReadonlySet<string>>(new Set());
	useEffect(() => {
		const retirar = (e: Event) => {
			const id = (e as CustomEvent<DetalleDeDecision | DetalleDeReabrirRecomendacion>).detail?.id;
			if (id) setRetiradas((previas) => new Set(previas).add(id));
		};
		window.addEventListener(EVENTO_DECISION, retirar);
		window.addEventListener(EVENTO_REABRIR_RECOMENDACION, retirar);
		return () => { window.removeEventListener(EVENTO_DECISION, retirar); window.removeEventListener(EVENTO_REABRIR_RECOMENDACION, retirar); };
	}, []);
	const id = recomendacion?.id ?? null;
	const callado = proposito === SOLO_ESCUCHA;
	const libre = !!recomendacion && !recomendacion.aplazadaEn && !retiradas.has(recomendacion.id);
	const puedeEntrar = libre && !callado && !edicionReciente && !recomendacion.mostradaEn;
	const anotando = useRef<string | null>(null);
	useEffect(() => {
		if (!puedeEntrar || !id || mostrada === id || anotando.current === id) return;
		anotando.current = id;
		llamarEstudio("mostrada-recomendacion", { id }).then(
			() => setMostrada(id),
			() => { anotando.current = null; },
		);
	}, [puedeEntrar, id, mostrada, recomendacion]);
	return libre && !callado && mostrada === id ? recomendacion : null;
}

/** La tarjeta del margen: la superficie en el contexto de margen, con «Ver <objeto>» (el ancla no es esta página). */
export function RecomendacionEnElMargen({ recomendacion, top, abrir }: { recomendacion: RecomendacionVigente; top?: number; abrir(ruta: string): void }) {
	const ruta = rutaDelAncla(recomendacion.ancla);
	const objeto = recomendacion.objeto || "el plan";
	const contexto = useMemo(() => ({ enLinea: false, enMargen: true, ver: { objeto, ir: () => abrir(ruta) } }), [objeto, ruta, abrir]);
	return (
		<article
			data-margen-id={ID_DE_LA_RECOMENDACION} data-recomendacion-del-tutor
			style={{ "--top": top === undefined ? undefined : `${top}px` } as React.CSSProperties}
			className="@min-[53rem]/pagina:absolute @min-[53rem]/pagina:inset-x-0 @min-[53rem]/pagina:top-[var(--top)] rounded-md border border-border bg-card px-3 py-2 font-prose text-[0.8125rem] leading-[1.35rem] text-foreground/90"
		>
			<ContextoDelTutorReact.Provider value={contexto}>
				<SuperficieDeRegistro componente="RecomendacionDelTutor" id={recomendacion.id} navegarRuta={abrir} />
			</ContextoDelTutorReact.Provider>
		</article>
	);
}
