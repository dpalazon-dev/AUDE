"use client";

import { Component, type ReactNode } from "react";
import dynamic from "next/dynamic";
import type { SuperficieProps } from "./superficie";

/** El renderer solo en cliente (rompe el SSR) y bajo demanda: el chunk con A2UI, Lit y zod 3 solo se descarga al
 *  pintar la primera superficie. */
const Superficie = dynamic(() => import("./superficie"), { ssr: false });

/** Una superficie que falla al pintarse no tumba la conversación: cae a su alternativa. */
class LimiteDeSuperficie extends Component<{ fallback: ReactNode; children: ReactNode }, { fallo: boolean }> {
	state = { fallo: false };
	static getDerivedStateFromError() {
		return { fallo: true };
	}
	componentDidCatch(error: unknown) {
		console.error("[a2ui] la superficie falló al pintarse", error);
	}
	render() {
		return this.state.fallo ? this.props.fallback : this.props.children;
	}
}

/** El anfitrión de superficies: el mismo componente en el chat y en cualquier página. Monta una superficie con su
 *  propio `MessageProcessor`, el catálogo y el Markdown de la app. Si la superficie no valida o su renderer falla,
 *  pinta `fallback` (la tarjeta de siempre) en lugar de lanzar. */
export function AnfitrionDeSuperficies(props: SuperficieProps) {
	return (
		<LimiteDeSuperficie fallback={props.fallback ?? null}>
			<Superficie {...props} />
		</LimiteDeSuperficie>
	);
}
