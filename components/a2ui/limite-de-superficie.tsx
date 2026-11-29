"use client";

import { Component, type ReactNode } from "react";

/** Una superficie que falla al pintarse no tumba la conversación: cae a su alternativa. */
export class LimiteDeSuperficie extends Component<{ fallback: ReactNode; onFallo?: () => void; children: ReactNode }, { fallo: boolean }> {
	state = { fallo: false };
	static getDerivedStateFromError() {
		return { fallo: true };
	}
	componentDidCatch(error: unknown) {
		console.error("[a2ui] la superficie falló al pintarse", error);
		this.props.onFallo?.();
	}
	render() {
		return this.state.fallo ? this.props.fallback : this.props.children;
	}
}
