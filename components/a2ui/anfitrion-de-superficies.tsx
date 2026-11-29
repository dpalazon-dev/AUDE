"use client";

import dynamic from "next/dynamic";
import { LimiteDeSuperficie } from "./limite-de-superficie";
import type { SuperficieProps } from "./superficie";

/** El renderer solo en cliente (rompe el SSR) y bajo demanda: el chunk con A2UI, Lit y zod 3 solo se descarga al
 *  pintar la primera superficie. */
const Superficie = dynamic(() => import("./superficie"), { ssr: false, loading: () => <EsqueletoDeSuperficie /> });

/** Mientras baja el chunk diferido: una línea atenuada del alto de la línea de la pregunta (la prosa del tutor: tamaño por interlineado) y con el
 *  mismo margen que la superficie, para que no salte el hilo al llegar. */
function EsqueletoDeSuperficie() {
	return <div aria-hidden data-a2ui-esqueleto="" className="my-3 h-[calc(var(--lh-prose-size)*var(--lh-prose-leading))] rounded bg-muted/60 motion-safe:animate-pulse" />;
}

/** El anfitrión de superficies: el mismo componente en el chat y en cualquier página. Monta una superficie con su
 *  propio `MessageProcessor`, el catálogo y el Markdown de la app. Si la superficie no valida o su renderer falla,
 *  pinta `fallback` (la tarjeta de siempre) en lugar de lanzar. */
export function AnfitrionDeSuperficies(props: SuperficieProps) {
	return (
		<LimiteDeSuperficie fallback={props.fallback ?? null} onFallo={props.onFallo}>
			<Superficie {...props} />
		</LimiteDeSuperficie>
	);
}
