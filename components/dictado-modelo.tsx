"use client";

/**
 * El modelo de dictado por voz (Parakeet), que no viene con la app: se descarga una vez, cuando quien estudia lo pide
 * («Preparar el dictado», ≈670 MB), y puede seguir usándose la app mientras tanto. Igual que la lectura de PDF
 * (`components/estudio/lectura-pdf.tsx`): el servidor es el dueño del estado (`src/server/stt-modelo.ts`); aquí se lee con
 * `GET /api/stt/model` y se refresca con el aviso `estudio-changed` de tema `dictado-estado`.
 *
 * `useDictadoModelo` lee ese estado (`listo | falta | preparando | error`); `DictadoModeloControl` es el botón con su
 * progreso (el mismo en Ajustes y en la oferta); `DictadoModeloFila` es la fila de Ajustes → General; `OfertaDictado` es el
 * cuadro que se abre cuando se intenta dictar sin el modelo.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { HostDialog } from "@/components/host-dialog";
import { BrailleSpinner } from "@/components/braille-spinner";
import { useNotifyHub } from "@/components/server-events";
import { SettingsRow } from "@/components/settings/controls";
import { DICTADO_TEMA, TAMANO_DICTADO, TEXTO_IDIOMAS_DICTADO, type DictadoEstado, type OperacionDictado } from "@/src/core";
import { EVENTO_OFERTA_DICTADO, leerEstadoDictado, pedirDictado } from "./dictado-modelo-cliente";

/** Lee el estado y se suscribe a sus cambios (aviso `estudio-changed` de tema `dictado-estado`, y reconexión del canal).
 * Usa el canal si lo hay: las superficies que montan Ajustes sin él (pruebas) solo leen una vez. */
export function useDictadoModelo() {
	const hub = useNotifyHub();
	const [estado, setEstado] = useState<DictadoEstado | null>(null);
	const [error, setError] = useState<string | null>(null);
	const ultima = useRef(0);
	const leer = useCallback(async () => {
		const esta = ++ultima.current;
		const siguiente = await leerEstadoDictado();
		// Sin respuesta no se sabe: se queda lo último que se vio.
		if (esta === ultima.current && siguiente) setEstado(siguiente);
	}, []);
	useEffect(() => { void leer(); }, [leer]);
	useEffect(() => {
		if (!hub) return;
		const sinAviso = hub.subscribe("estudio-changed", ({ topic }) => { if (topic === DICTADO_TEMA) void leer(); });
		const sinReconexion = hub.onResync(() => void leer());
		return () => { sinAviso(); sinReconexion(); };
	}, [hub, leer]);

	const pedir = useCallback(async (operacion: OperacionDictado) => {
		setError(null);
		try {
			const siguiente = await pedirDictado(operacion);
			ultima.current++;
			setEstado(siguiente);
		} catch (e) { setError(e instanceof Error ? e.message : String(e)); }
	}, []);
	return {
		estado, error,
		preparar: useCallback(() => pedir("preparar"), [pedir]),
		cancelar: useCallback(() => pedir("cancelar"), [pedir]),
	};
}

export const EXPLICACION = `Para dictar con la voz, la app descarga una sola vez el modelo de voz (${TAMANO_DICTADO}). El audio nunca sale de tu equipo: la transcripción se hace aquí, sin enviar nada a internet. Puedes seguir usando la app mientras se descarga.`;

export function textoDeEstado(e: DictadoEstado | null): string {
	switch (e?.estado) {
		case "listo": return "El dictado está preparado.";
		case "preparando": return `Preparando el dictado…${e.porcentaje !== null ? ` ${e.porcentaje} %` : ""}`;
		case "error": return "No se pudo preparar el dictado.";
		case "falta": return "El dictado aún no está preparado.";
		default: return "Comprobando el dictado…";
	}
}

const megas = (bytes: number) => Math.round(bytes / 1e6);

/** El botón con su progreso: preparar, cancelar y reintentar. Sin estado propio: lo recibe de `useDictadoModelo`. */
export function DictadoModeloControl({ estado, error, preparar, cancelar }: ReturnType<typeof useDictadoModelo>) {
	const preparando = estado?.estado === "preparando";
	const listo = estado?.estado === "listo";
	const fallo = error ?? (estado?.estado === "error" ? estado.mensaje : null);
	return (
		<div className="flex flex-col items-end gap-1" data-testid="dictado-modelo" data-estado={estado?.estado ?? "cargando"}>
			<div className="flex items-center gap-1">
				{preparando && (
					<Button type="button" size="xs" variant="ghost" className="cursor-pointer" data-testid="dictado-modelo-cancelar" onClick={() => void cancelar()}>Cancelar</Button>
				)}
				<Button
					type="button" size="xs" variant={listo ? "ghost" : "outline"} className="cursor-pointer disabled:cursor-not-allowed"
					data-tutorial="preparar-dictado" data-testid="dictado-modelo-preparar"
					disabled={estado === null || listo || preparando} aria-busy={preparando}
					onClick={() => void preparar()}
				>
					{preparando && <BrailleSpinner label="Preparando el dictado" />}
					{listo ? "Preparado" : preparando ? "Preparando…" : estado?.estado === "error" ? "Reintentar" : `Preparar el dictado (${TAMANO_DICTADO})`}
				</Button>
			</div>
			{preparando && (
				<div className="flex w-72 max-w-full flex-col gap-1" data-testid="dictado-modelo-progreso">
					<div
						role="progressbar" aria-label="Descarga del modelo de voz" aria-valuemin={0} aria-valuemax={100} aria-valuenow={estado.porcentaje ?? 0}
						className="h-1.5 w-full overflow-hidden rounded-full bg-muted"
					>
						<div className="h-full bg-foreground/60 transition-[width]" style={{ width: `${estado.porcentaje ?? 0}%` }} />
					</div>
					<span className="text-right text-xs text-muted-foreground" data-testid="dictado-modelo-linea">
						{estado.fase ? `${estado.fase} · ` : ""}{megas(estado.descargado)} de {megas(estado.total)} MB
					</span>
				</div>
			)}
			{fallo && <span role="alert" className="max-w-72 whitespace-pre-line text-xs text-destructive" data-testid="dictado-modelo-error">{fallo}</span>}
		</div>
	);
}

/** La fila de Ajustes (sección General). */
export function DictadoModeloFila() {
	const modelo = useDictadoModelo();
	return (
		<SettingsRow
			label="Dictado por voz"
			testid="row-dictado"
			hint={
				<>
					<span className="block" role="status" data-testid="dictado-modelo-estado">{textoDeEstado(modelo.estado)}</span>
					{modelo.estado?.estado !== "listo" && <span className="block">{EXPLICACION}</span>}
					<span className="block" data-testid="dictado-idiomas">{TEXTO_IDIOMAS_DICTADO}</span>
				</>
			}
		>
			<DictadoModeloControl {...modelo} />
		</SettingsRow>
	);
}

/** El cuadro abierto: explica, ofrece prepararlo con su progreso y deja «Más tarde». Lee el estado solo mientras está abierto. */
function OfertaAbierta({ onClose }: { onClose: () => void }) {
	const modelo = useDictadoModelo();
	const listo = modelo.estado?.estado === "listo";
	const frame = (
		<div
			role="dialog" aria-modal="true" aria-label="Prepara el dictado" data-testid="oferta-dictado" onClick={(e) => e.stopPropagation()}
			className="w-[28rem] max-w-[calc(100vw-2rem)] rounded-xl border bg-card p-5 shadow-xl"
		>
			<h2 className="text-sm font-semibold">Prepara el dictado</h2>
			<p className="mt-1.5 text-sm text-muted-foreground">
				{listo ? "El dictado está preparado: vuelve a pulsar el micrófono (o Ctrl+D) y habla." : EXPLICACION}
			</p>
			<div className="mt-3 flex justify-end"><DictadoModeloControl {...modelo} /></div>
			<div className="mt-4 flex justify-end">
				<Button type="button" size="xs" variant="ghost" className="cursor-pointer" data-testid="oferta-dictado-cerrar" onClick={onClose}>
					{listo ? "Cerrar" : "Más tarde"}
				</Button>
			</div>
		</div>
	);
	return (
		<HostDialog open frame={frame} onClose={() => { onClose(); return "closed"; }} backdropProps={{ className: "fixed inset-0 z-50 flex items-center justify-center bg-background/80" }}>
			{frame.props.children}
		</HostDialog>
	);
}

/** Se abre cuando se intenta dictar sin el modelo (micrófono o Ctrl+D). Va montado una vez, dentro de las capas de interacción. */
export function OfertaDictado() {
	const [abierta, setAbierta] = useState(false);
	useEffect(() => {
		const abrir = () => setAbierta(true);
		window.addEventListener(EVENTO_OFERTA_DICTADO, abrir);
		return () => window.removeEventListener(EVENTO_OFERTA_DICTADO, abrir);
	}, []);
	return abierta ? <OfertaAbierta onClose={() => setAbierta(false)} /> : null;
}
