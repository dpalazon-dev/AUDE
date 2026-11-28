import { trazosVisibles, type Herramienta, type Trazo } from "./trazos";
import type { Desplazamiento } from "./geometria";

export interface EstadoDibujo { strokes: Trazo[]; tool: Herramienta; pan: Desplazamiento }
export const ESTADO_INICIAL: EstadoDibujo = { strokes: [], tool: "pen", pan: { x: 0, y: 0 } };

export type AccionDibujo =
	| { tipo: "trazo"; trazo: Trazo }
	| { tipo: "deshacer" }
	| { tipo: "borrar" }
	| { tipo: "herramienta"; herramienta: Herramienta }
	| { tipo: "alternar-lapiz-goma" }
	| { tipo: "mover"; pan: Desplazamiento };

/** El panel solo se ve si hay donde adjuntar y su dock no está colapsado; el atajo de abrir obedece lo mismo. */
export const panelVisible = (abierto: boolean, disponible: boolean, suspendido: boolean): boolean => abierto && disponible && !suspendido;
export const puedeAbrirConAtajo = (disponible: boolean, suspendido: boolean): boolean => disponible && !suspendido;

export const hayTinta = (trazos: readonly Trazo[]): boolean => trazosVisibles(trazos).length > 0;

export function reducirDibujo(estado: EstadoDibujo, accion: AccionDibujo): EstadoDibujo {
	switch (accion.tipo) {
		case "trazo": return { ...estado, strokes: [...estado.strokes, accion.trazo] };
		case "deshacer": return estado.strokes.length ? { ...estado, strokes: estado.strokes.slice(0, -1) } : estado;
		case "borrar": return estado.strokes.length ? { ...estado, strokes: [] } : estado;
		case "herramienta": return { ...estado, tool: accion.herramienta };
		case "alternar-lapiz-goma": return { ...estado, tool: estado.tool === "pen" ? "eraser" : "pen" };
		case "mover": return { ...estado, pan: accion.pan };
	}
}
