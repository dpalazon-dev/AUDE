"use client";

/**
 * La lectura de PDF (Docling), que no viene con la app: se prepara con una acción
 * explícita («Preparar la lectura de PDF», ≈1,3 GB) y puede seguir usándose la app
 * mientras tanto. El servidor es el dueño del estado (`src/estudio/docling.ts`); aquí
 * se lee con la operación `docling-estado` y se refresca con el aviso `estudio-changed`
 * de tema `docling-estado`, como el resto de vistas de Estudio.
 *
 * `useDoclingEstado` es el hook que lee ese estado (`listo | falta | preparando | error`)
 * y se suscribe a sus cambios; `LecturaPdfControl` es el botón con su progreso, el mismo
 * en Ajustes y en la Biblioteca; `LecturaPdfFila` es la fila de Ajustes.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { BrailleSpinner } from "@/components/braille-spinner";
import { useNotifyHub } from "@/components/server-events";
import { SettingsRow } from "@/components/settings/controls";
import {
	DOCLING_TEMA, OP_DOCLING_CANCELAR, OP_DOCLING_ESTADO, OP_DOCLING_PREPARAR, TAMANO_DOCLING, type DoclingEstado,
} from "@/src/core";
import { llamarEstudio } from "./llamar";

/** Una respuesta que no tiene la forma del estado (un servidor que aún no la conoce) no es un estado. */
const esEstado = (valor: unknown): valor is DoclingEstado => typeof (valor as DoclingEstado | null)?.estado === "string";

/** Lee el estado y se suscribe a sus cambios (aviso `estudio-changed` de tema `docling-estado`, y reconexión del canal).
 * Usa el canal si lo hay: las superficies que montan Ajustes sin él (pruebas) solo leen una vez. */
export function useDoclingEstado() {
	const hub = useNotifyHub();
	const [estado, setEstado] = useState<DoclingEstado | null>(null);
	const [error, setError] = useState<string | null>(null);
	const ultima = useRef(0);
	const leer = useCallback(async () => {
		const esta = ++ultima.current;
		try {
			const siguiente = await llamarEstudio<DoclingEstado>(OP_DOCLING_ESTADO);
			if (esta === ultima.current && esEstado(siguiente)) setEstado(siguiente);
		} catch { /* sin respuesta no se sabe: se queda lo último que se vio */ }
	}, []);
	useEffect(() => { void leer(); }, [leer]);
	useEffect(() => {
		if (!hub) return;
		const sinAviso = hub.subscribe("estudio-changed", ({ topic }) => { if (topic === DOCLING_TEMA) void leer(); });
		const sinReconexion = hub.onResync(() => void leer());
		return () => { sinAviso(); sinReconexion(); };
	}, [hub, leer]);

	const pedir = useCallback(async (operacion: string) => {
		setError(null);
		try {
			const siguiente = await llamarEstudio<DoclingEstado>(operacion);
			ultima.current++;
			if (esEstado(siguiente)) setEstado(siguiente);
		} catch (e) { setError(e instanceof Error ? e.message : String(e)); }
	}, []);
	return {
		estado, error,
		preparar: useCallback(() => pedir(OP_DOCLING_PREPARAR), [pedir]),
		cancelar: useCallback(() => pedir(OP_DOCLING_CANCELAR), [pedir]),
	};
}

export const AVISO_MODELOS = "Los modelos de Docling se descargan además la primera vez que conviertes un PDF.";
export const EXPLICACION = `Para incorporar PDF la app necesita preparar su lector (Docling): descarga unos 370 MB y ocupa ${TAMANO_DOCLING}. Se hace una sola vez y puedes seguir usando la app mientras tanto. ${AVISO_MODELOS}`;

export function textoDeEstado(e: DoclingEstado | null): string {
	switch (e?.estado) {
		case "listo": return "La lectura de PDF está preparada.";
		case "preparando": return `Preparando la lectura de PDF… ${e.fase ?? ""}`.trim();
		case "error": return "No se pudo preparar la lectura de PDF.";
		case "falta": return "La lectura de PDF aún no está preparada.";
		default: return "Comprobando la lectura de PDF…";
	}
}

/** El botón con su progreso: preparar, cancelar y reintentar. Sin estado propio: lo recibe de `useDoclingEstado`. */
export function LecturaPdfControl({ estado, error, preparar, cancelar }: ReturnType<typeof useDoclingEstado>) {
	const preparando = estado?.estado === "preparando";
	const listo = estado?.estado === "listo";
	const fallo = error ?? (estado?.estado === "error" ? estado.mensaje : null);
	const aviso = estado?.estado === "falta" ? estado.mensaje : null;
	return (
		<div className="flex flex-col items-end gap-1" data-testid="lectura-pdf" data-estado={estado?.estado ?? "cargando"}>
			<div className="flex items-center gap-1">
				{preparando && (
					<Button type="button" size="xs" variant="ghost" className="cursor-pointer" data-testid="lectura-pdf-cancelar" onClick={() => void cancelar()}>Cancelar</Button>
				)}
				<Button
					type="button" size="xs" variant={listo ? "ghost" : "outline"} className="cursor-pointer disabled:cursor-not-allowed"
					data-tutorial="preparar-pdf" data-testid="lectura-pdf-preparar"
					disabled={estado === null || listo || preparando || !estado.puede} aria-busy={preparando}
					onClick={() => void preparar()}
				>
					{preparando && <BrailleSpinner label="Preparando la lectura de PDF" />}
					{listo ? "Preparada" : preparando ? "Preparando…" : estado?.estado === "error" ? "Reintentar" : `Preparar la lectura de PDF (${TAMANO_DOCLING})`}
				</Button>
			</div>
			{preparando && estado.linea && <span className="max-w-72 truncate text-xs text-muted-foreground/70" data-testid="lectura-pdf-linea" title={estado.linea}>{estado.linea}</span>}
			{fallo && <span role="alert" className="max-w-72 whitespace-pre-line text-xs text-destructive" data-testid="lectura-pdf-error">{fallo}</span>}
			{aviso && <span className="max-w-72 text-xs text-muted-foreground/70" data-testid="lectura-pdf-aviso">{aviso}</span>}
		</div>
	);
}

/** El bloque de la Biblioteca, bajo un documento que no se pudo incorporar porque falta preparar la lectura de PDF. */
export function LecturaPdfBloque() {
	const lectura = useDoclingEstado();
	return (
		<div className="mt-2 flex flex-wrap items-start justify-between gap-3 rounded-md border border-border p-3" data-testid="lectura-pdf-bloque">
			<p className="min-w-0 flex-1 basis-60 text-sm text-muted-foreground">
				{lectura.estado?.estado === "listo" ? "La lectura de PDF ya está preparada: pulsa Reintentar para incorporar el documento." : EXPLICACION}
			</p>
			<LecturaPdfControl {...lectura} />
		</div>
	);
}

/** La fila de Ajustes (sección General). */
export function LecturaPdfFila() {
	const lectura = useDoclingEstado();
	return (
		<SettingsRow
			label="Lectura de PDF"
			testid="row-lectura-pdf"
			hint={
				<>
					<span className="block" role="status" data-testid="lectura-pdf-estado">{textoDeEstado(lectura.estado)}</span>
					{lectura.estado?.estado !== "listo" && <span className="block">{EXPLICACION}</span>}
				</>
			}
		>
			<LecturaPdfControl {...lectura} />
		</SettingsRow>
	);
}
