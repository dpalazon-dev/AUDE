"use client";

import { useLayoutEffect, useState, type ReactNode, type RefObject } from "react";
import { useInteractionLayers } from "./interaction-layers";

/** Región de los overlays de la sesión (Mermaid, plan, contexto): cuando hay uno en primer plano,
 * el resto del cuerpo queda inerte y oculto a las tecnologías de apoyo hasta que se cierra. */
export function SessionRegion({ bodyRef, children }: { bodyRef: RefObject<HTMLElement | null>; children?: ReactNode }) {
	const controller = useInteractionLayers();
	const [stack, setStack] = useState<HTMLDivElement | null>(null);
	useLayoutEffect(() => {
		const body = bodyRef.current;
		if (!body || !stack) return;
		const retained = new Map<HTMLElement, { inert: string | null; hidden: string | null }>();
		const restore = (element: HTMLElement) => {
			const original = retained.get(element);
			if (!original) return;
			for (const [name, value] of [["inert", original.inert], ["aria-hidden", original.hidden]] as const) {
				if (value === null) element.removeAttribute(name); else element.setAttribute(name, value);
			}
			retained.delete(element);
		};
		const reconcile = () => {
			const views = controller.getSnapshot().filter(layer => layer.kind === "view" && !!layer.rootRef.current && stack.contains(layer.rootRef.current));
			const foreground = views.at(-1)?.rootRef.current;
			const covered = new Set<HTMLElement>();
			if (foreground) {
				for (const child of body.children) if (child !== stack && child instanceof HTMLElement) covered.add(child);
				for (const view of views) if (view.rootRef.current && view.rootRef.current !== foreground) covered.add(view.rootRef.current);
			}
			for (const element of retained.keys()) if (!covered.has(element)) restore(element);
			for (const element of covered) {
				if (!retained.has(element)) retained.set(element, { inert: element.getAttribute("inert"), hidden: element.getAttribute("aria-hidden") });
				element.setAttribute("inert", "");
				element.setAttribute("aria-hidden", "true");
			}
		};
		const unsubscribe = controller.subscribe(reconcile);
		reconcile();
		return () => {
			unsubscribe();
			for (const element of retained.keys()) restore(element);
		};
	}, [stack, controller, bodyRef]);
	return <div ref={setStack} data-session-surface-region="" className="pointer-events-none absolute inset-0">{children}</div>;
}
