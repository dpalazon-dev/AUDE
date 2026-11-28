"use client";

import dynamic from "next/dynamic";
import type { SuperficieProps } from "./superficie";

/** El renderer solo en cliente (rompe el SSR) y bajo demanda: el chunk con A2UI, Lit y zod 3 solo se descarga al
 *  pintar la primera superficie. */
const Superficie = dynamic(() => import("./superficie"), { ssr: false });

/** El anfitrión de superficies: el mismo componente en el chat y en cualquier página. Monta una superficie con su
 *  propio `MessageProcessor`, el catálogo y el Markdown de la app. */
export function AnfitrionDeSuperficies(props: SuperficieProps) {
	return <Superficie {...props} />;
}
