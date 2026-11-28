"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { EraserIcon, HandIcon, PencilIcon, PenLineIcon, Trash2Icon, Undo2Icon, XIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Hint } from "@/components/ui/hint";
import { cn } from "@/lib/utils";
import { useOptionalInteractionLayers } from "../interaction-layers";
import { atajoDeTecla, esCampoDeTexto } from "./atajos";
import { tintaDelTema } from "./exportar";
import { origenDeVista, type Desplazamiento } from "./geometria";
import { pintarSegmento, pintarTinta, type Herramienta, type Punto, type Trazo } from "./trazos";
import type { Dibujo } from "./use-dibujo";

/** El botón «Dibujar»: abre y cierra el lienzo. Con un dibujo ya hecho y el lienzo cerrado, un punto avisa de que se adjuntará. */
export function BotonDibujar({ dibujo, className }: { dibujo: Dibujo; className?: string }) {
	return (
		<Hint label="Dibujar" binding="mod+shift+d">
			<button
				ref={dibujo.botonRef}
				type="button"
				aria-label="Dibujar"
				aria-pressed={dibujo.abierto}
				data-testid="dibujar-boton"
				onClick={dibujo.alternar}
				className={cn(
					"relative flex size-10 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-accent hover:text-foreground",
					dibujo.abierto && "bg-secondary text-foreground",
					className,
				)}
			>
				<PenLineIcon className="size-5" />
				{dibujo.tiene && !dibujo.abierto && <span aria-hidden data-testid="dibujo-adjunto" className="absolute right-1.5 top-1.5 size-2 rounded-full bg-primary" />}
			</button>
		</Hint>
	);
}

/** Un control de solo icono: nombre accesible y tooltip. */
function Control({ nombre, atajo, icono, activo = false, deshabilitado = false, alPulsar }: {
	nombre: string; atajo?: string; icono: React.ReactNode; activo?: boolean; deshabilitado?: boolean; alPulsar(): void;
}) {
	return (
		<Hint label={nombre} binding={atajo} side="bottom">
			<Button type="button" size="icon-sm" variant={activo ? "secondary" : "ghost"} aria-label={nombre} aria-pressed={activo || undefined}
				disabled={deshabilitado} onClick={alPulsar}>
				{icono}
			</Button>
		</Hint>
	);
}

/** Observa el tema (`html.light` / `html.dark`) para repintar la tinta cuando cambia. */
function useTinta(): string {
	const [tinta, setTinta] = useState(tintaDelTema);
	useEffect(() => {
		const observador = new MutationObserver(() => setTinta(tintaDelTema()));
		observador.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
		return () => observador.disconnect();
	}, []);
	return tinta;
}

/**
 * El lienzo: lápiz sensible a la presión, goma de trazo entero, mano para desplazar (o arrastre con el botón derecho),
 * deshacer y borrar. Sin fondo: el PNG que sale es solo la tinta. Esc lo cierra sin enviar; el dibujo se conserva.
 */
export function PanelDibujo({ dibujo, className }: { dibujo: Dibujo; className?: string }) {
	const controlador = useOptionalInteractionLayers();
	const { estado, despachar } = dibujo;
	const tinta = useTinta();
	const raiz = useRef<HTMLDivElement>(null);
	const visor = useRef<HTMLDivElement>(null);
	const lienzo = useRef<HTMLCanvasElement>(null);
	const activo = useRef<Trazo | undefined>(undefined);
	const puntero = useRef<number | undefined>(undefined);
	const arrastre = useRef<{ x: number; y: number; pan: Desplazamiento; derecho: boolean } | undefined>(undefined);
	/** El desplazamiento mientras se arrastra: se confirma al soltar, para no repintar el chat entero en cada movimiento. */
	const panVivo = useRef<Desplazamiento>(estado.pan);
	const herramienta = useRef<Herramienta>(estado.tool); herramienta.current = estado.tool;
	const trazos = useRef(estado.strokes); trazos.current = estado.strokes;
	const [cursor, setCursor] = useState<"grabbing" | undefined>();

	const repintar = useCallback(() => {
		const visorEl = visor.current, canvas = lienzo.current;
		if (!visorEl || !canvas) return;
		const ancho = visorEl.clientWidth, alto = visorEl.clientHeight;
		if (!ancho || !alto) return;
		const ratio = Math.min(window.devicePixelRatio || 1, 2);
		const px = Math.max(1, Math.round(ancho * ratio)), py = Math.max(1, Math.round(alto * ratio));
		if (canvas.width !== px) canvas.width = px;
		if (canvas.height !== py) canvas.height = py;
		const historial = activo.current ? [...trazos.current, activo.current] : trazos.current;
		pintarTinta(canvas, ancho, alto, historial, tinta, origenDeVista(ancho, alto, panVivo.current));
	}, [tinta]);
	useLayoutEffect(() => { panVivo.current = estado.pan; repintar(); }, [estado.strokes, estado.pan, repintar]);
	useEffect(() => {
		const visorEl = visor.current;
		if (!visorEl) return;
		const observador = new ResizeObserver(repintar);
		observador.observe(visorEl);
		return () => observador.disconnect();
	}, [repintar]);
	useEffect(() => { visor.current?.focus({ preventScroll: true }); }, []);

	const punto = (e: React.PointerEvent): Punto => {
		const rect = lienzo.current!.getBoundingClientRect(), origen = origenDeVista(rect.width, rect.height, panVivo.current);
		return { x: e.clientX - rect.left - origen.x, y: e.clientY - rect.top - origen.y,
			pressure: e.pointerType === "pen" && e.pressure > 0 ? e.pressure : 0.5 };
	};
	const confirmar = () => {
		const trazo = activo.current;
		activo.current = undefined;
		if (trazo) despachar({ tipo: "trazo", trazo });
	};
	const empezar = (e: React.PointerEvent) => {
		if (herramienta.current === "hand") return;
		activo.current = { tool: (e.buttons & 32) !== 0 ? "eraser" : herramienta.current, points: [punto(e)] };
		repintar();
	};
	const alBajar = (e: React.PointerEvent<HTMLCanvasElement>) => {
		const derecho = e.pointerType === "mouse" && e.button === 2;
		if (puntero.current !== undefined || e.pointerType === "touch" || (e.pointerType !== "pen" && e.button !== 0 && !derecho)) return;
		e.preventDefault();
		visor.current?.focus({ preventScroll: true });
		puntero.current = e.pointerId;
		e.currentTarget.setPointerCapture(e.pointerId);
		if (derecho || herramienta.current === "hand") {
			arrastre.current = { x: e.clientX, y: e.clientY, pan: panVivo.current, derecho };
			setCursor("grabbing");
		} else if (e.pointerType !== "pen" || e.pressure > 0) empezar(e);
	};
	const terminar = (e: React.PointerEvent<HTMLCanvasElement>) => {
		if (puntero.current !== e.pointerId) return;
		if (arrastre.current && e.type === "pointerup" && e.pointerType !== "pen") {
			panVivo.current = { x: arrastre.current.pan.x + e.clientX - arrastre.current.x, y: arrastre.current.pan.y + e.clientY - arrastre.current.y };
		}
		if (activo.current && e.type === "pointerup" && e.pointerType !== "pen") activo.current.points.push(punto(e));
		if (arrastre.current) despachar({ tipo: "mover", pan: panVivo.current });
		arrastre.current = undefined; setCursor(undefined);
		confirmar();
		puntero.current = undefined;
		if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
		repintar();
	};
	const alMover = (e: React.PointerEvent<HTMLCanvasElement>) => {
		if (puntero.current !== e.pointerId) return;
		const pan = arrastre.current;
		if (pan) {
			// Soltar el botón derecho con otro pulsado emite pointermove, no pointerup.
			if (pan.derecho && (e.buttons & 2) === 0) { terminar(e); return; }
			if (e.pointerType !== "pen" || e.pressure > 0) {
				panVivo.current = { x: pan.pan.x + e.clientX - pan.x, y: pan.pan.y + e.clientY - pan.y };
				repintar();
			}
			return;
		}
		if (herramienta.current === "hand") return;
		const agrupados = e.nativeEvent.getCoalescedEvents?.() ?? [];
		const muestras: PointerEvent[] = agrupados.length ? agrupados : [e.nativeEvent];
		for (const m of muestras) {
			const muestra = { clientX: m.clientX, clientY: m.clientY, pointerType: m.pointerType, pressure: m.pressure, buttons: m.buttons } as React.PointerEvent;
			if (m.pointerType === "pen" && m.pressure <= 0) { confirmar(); continue; }
			const siguiente: Herramienta = (m.buttons & 32) !== 0 ? "eraser" : herramienta.current;
			if (activo.current && activo.current.tool !== siguiente) confirmar();
			if (!activo.current) { empezar(muestra); continue; }
			const p = punto(muestra);
			if (activo.current.tool === "pen") {
				const contexto = lienzo.current!.getContext("2d")!;
				pintarSegmento(contexto, activo.current.points.at(-1)!, p, tinta);
			}
			activo.current.points.push(p);
		}
		if (activo.current?.tool === "eraser") repintar();
	};

	const alTeclear = (e: React.KeyboardEvent) => {
		// Enter dentro del panel no envía nada: «Enter envía» no ve este evento (la activación nativa de un botón sigue).
		if (e.key === "Enter") { e.stopPropagation(); return; }
		const atajo = atajoDeTecla(e);
		if (!atajo || atajo === "alternar") return;
		if (atajo === "cerrar") {
			controlador?.claimEscape(e);
			e.preventDefault(); e.stopPropagation();
			dibujo.cerrar();
			dibujo.botonRef.current?.focus();
			return;
		}
		if (esCampoDeTexto(e.target) || puntero.current !== undefined) return;
		e.preventDefault(); e.stopPropagation();
		if (atajo === "deshacer") despachar({ tipo: "deshacer" });
		else if (atajo === "lapiz-goma") despachar({ tipo: "alternar-lapiz-goma" });
		else despachar({ tipo: "herramienta", herramienta: "hand" });
	};

	const sinTrazos = estado.strokes.length === 0;
	return (
		<div ref={raiz} role="group" aria-label="Lienzo de dibujo" data-testid="dibujar-panel" onKeyDown={alTeclear}
			className={cn("relative h-64 overflow-hidden rounded-[10px] border border-border/70 bg-background/60", className)}>
			<div role="toolbar" aria-label="Herramientas de dibujo" className="absolute left-1.5 top-1.5 z-10 flex items-center gap-0.5">
				<Control nombre="Lápiz" icono={<PencilIcon />} activo={estado.tool === "pen"} alPulsar={() => despachar({ tipo: "herramienta", herramienta: "pen" })} />
				<Control nombre="Goma" atajo="mod+shift+e" icono={<EraserIcon />} activo={estado.tool === "eraser"} alPulsar={() => despachar({ tipo: "herramienta", herramienta: "eraser" })} />
				<Control nombre="Mano" atajo="mod+shift+h" icono={<HandIcon />} activo={estado.tool === "hand"} alPulsar={() => despachar({ tipo: "herramienta", herramienta: "hand" })} />
				<Control nombre="Deshacer" atajo="mod+z" icono={<Undo2Icon />} deshabilitado={sinTrazos} alPulsar={() => despachar({ tipo: "deshacer" })} />
				<Control nombre="Borrar" icono={<Trash2Icon />} deshabilitado={sinTrazos} alPulsar={() => despachar({ tipo: "borrar" })} />
			</div>
			<div className="absolute right-1.5 top-1.5 z-10">
				<Control nombre="Cerrar" atajo="escape" icono={<XIcon />} alPulsar={() => { dibujo.cerrar(); dibujo.botonRef.current?.focus(); }} />
			</div>
			<div ref={visor} tabIndex={-1} role="group" aria-label="Superficie de dibujo" className="absolute inset-0 outline-none">
				<canvas
					ref={lienzo}
					aria-label="Dibuja con el ratón o un lápiz; desplaza con la mano o arrastrando con el botón derecho"
					className="absolute inset-0 size-full touch-none select-none"
					style={{ cursor: cursor ?? (estado.tool === "hand" ? "grab" : "default") }}
					onPointerDown={alBajar}
					onPointerMove={alMover}
					onPointerUp={terminar}
					onPointerCancel={terminar}
					onLostPointerCapture={terminar}
					onContextMenu={e => e.preventDefault()}
				/>
			</div>
		</div>
	);
}
