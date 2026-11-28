"use client";

import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import { atajoDeTecla } from "./atajos";
import { ESTADO_INICIAL, hayTinta, panelVisible, puedeAbrirConAtajo, reducirDibujo, type AccionDibujo, type EstadoDibujo } from "./estado";
import { exportarPng } from "./exportar";
import type { DibujoAdjunto } from "./contenido";
import type { Trazo } from "./trazos";

export interface Dibujo extends DibujoAdjunto {
	abierto: boolean;
	estado: EstadoDibujo;
	/** Hay tinta visible: el dibujo se adjuntará al siguiente envío. */
	tiene: boolean;
	botonRef: React.RefObject<HTMLButtonElement | null>;
	alternar(): void;
	cerrar(): void;
	despachar(accion: AccionDibujo): void;
	/** Los trazos de ahora, para saber luego si el envío aceptado era de este mismo dibujo. */
	instantanea(): Trazo[];
	/** Vacía y cierra el lienzo, salvo que se haya dibujado algo más desde la instantánea. */
	descartarSiIgual(trazos: Trazo[]): void;
	/** El dock que aloja el lienzo está colapsado: se cierra el panel (sin borrar el dibujo) y el atajo no actúa. */
	suspender(suspendido: boolean): void;
}

/**
 * El dibujo de la sesión: un solo lienzo que comparten el compositor y el dock de práctica. Ctrl/Cmd+Mayús+D lo abre y
 * lo cierra mientras `disponible` (hay donde adjuntarlo); el resto de atajos viven en el propio lienzo.
 */
export function useDibujo(disponible: boolean): Dibujo {
	const [estado, despachar] = useReducer(reducirDibujo, ESTADO_INICIAL);
	const [abierto, setAbierto] = useState(false);
	const [suspendido, setSuspendido] = useState(false);
	const vivo = useRef(estado); vivo.current = estado;
	const botonRef = useRef<HTMLButtonElement>(null);
	const alternar = useCallback(() => setAbierto(a => !a), []);
	const cerrar = useCallback(() => setAbierto(false), []);
	useEffect(() => {
		if (!puedeAbrirConAtajo(disponible, suspendido)) return;
		const tecla = (e: KeyboardEvent) => {
			if (atajoDeTecla(e) !== "alternar") return;
			e.preventDefault();
			setAbierto(a => !a);
		};
		window.addEventListener("keydown", tecla);
		return () => window.removeEventListener("keydown", tecla);
	}, [disponible, suspendido]);
	const tieneAhora = useCallback(() => hayTinta(vivo.current.strokes), []);
	const exportar = useCallback(() => exportarPng(vivo.current.strokes), []);
	const instantanea = useCallback(() => vivo.current.strokes, []);
	const descartarSiIgual = useCallback((trazos: Trazo[]) => {
		if (vivo.current.strokes !== trazos) return;
		despachar({ tipo: "borrar" });
		setAbierto(false);
	}, []);
	const suspender = useCallback((valor: boolean) => { setSuspendido(valor); if (valor) setAbierto(false); }, []);
	return { abierto: panelVisible(abierto, disponible, suspendido), estado, tiene: hayTinta(estado.strokes), botonRef, alternar, cerrar, despachar,
		tieneAhora, exportar, instantanea, descartarSiIgual, suspender };
}
