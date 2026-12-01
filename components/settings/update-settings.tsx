"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { BrailleSpinner } from "@/components/braille-spinner";
import { SettingsRow, Toggle } from "./controls.tsx";

/** Observational snapshot from electron/main.cjs; never updater permission. */
export type UpdateState = {
	status: "idle" | "checking" | "downloading" | "up-to-date" | "downloaded" | "error" | "disabled";
	version: string | null;
	revision: number;
};

export const APP_VERSION = process.env.LH_VERSION ?? "";
const HOMEPAGE = process.env.LH_HOMEPAGE ?? "";
export const UPDATE_DISABLED = "Las actualizaciones solo funcionan en la app instalada, no en la versión de desarrollo.";
export const MANUAL_UPDATE_HINT = "Si hay una versión nueva, se descarga sola y se instala al cerrar la app. Tus datos se conservan.";
export const AUTO_UPDATE_HINT = "Mira si hay una versión nueva al abrir la app y cada 6 horas. Solo consulta qué versión está publicada: no envía datos tuyos. Desactivarlo no detiene una actualización en curso ni una lista para instalar.";
const UPDATE_ERROR = "No se pudo comprobar si hay actualizaciones. Comprueba tu conexión e inténtalo más tarde.";

/** Subscribe before requesting the snapshot. IPC replies and pushes can
 * cross; a revision prevents an older reply from hiding a newer event.
 * The banner shares this read-only observer so late loads recover too. */
export function useUpdateState() {
	const [state, setState] = useState<UpdateState | null>(null);
	const [failed, setFailed] = useState(false);
	useEffect(() => {
		const lh = window.lh;
		if (!lh) return;
		let live = true;
		let revision = -1;
		const accept = (next: UpdateState) => {
			if (!live || next.revision < revision) return;
			revision = next.revision;
			setState(next);
			setFailed(false);
		};
		const off = lh.onUpdateStatus?.(accept);
		void lh.getUpdateState?.().then(accept).catch(() => {
			if (live && revision === -1) setFailed(true);
		});
		return () => { live = false; off?.(); };
	}, []);
	return { state, failed };
}

export function updateStatusText(state: UpdateState | null): string | null {
	switch (state?.status) {
		case "checking": return "Buscando actualizaciones…";
		case "downloading": return state.version ? `Descargando la versión ${state.version}…` : "Descargando una actualización…";
		case "up-to-date": return "Ya tienes la última versión.";
		case "downloaded": return state.version ? `Hay una versión nueva (${state.version}). Se instalará al cerrar la app.` : "Hay una versión nueva. Se instalará al cerrar la app.";
		case "error": return UPDATE_ERROR;
		case "disabled": return UPDATE_DISABLED;
		default: return null;
	}
}

/** Version information is useful everywhere; update controls only belong
 * to a shell with an available updater. Opening this row never checks. */
export function UpdateSettings({
	autoUpdate,
	onAutoUpdateChange,
	version = APP_VERSION,
	homepage = HOMEPAGE,
}: {
	autoUpdate: boolean;
	onAutoUpdateChange: (on: boolean) => void;
	version?: string;
	homepage?: string;
}) {
	const { state, failed } = useUpdateState();
	const [checkFailed, setCheckFailed] = useState(false);
	useEffect(() => setCheckFailed(false), [state]);
	const active = state !== null && state.status !== "disabled";
	const busy = state?.status === "checking" || state?.status === "downloading";
	const status = state?.status === "downloaded" ? updateStatusText(state)
		: failed || checkFailed ? UPDATE_ERROR : updateStatusText(state);
	const releaseNotes = version && homepage ? `${homepage}/releases/tag/v${version}` : null;
	const check = () => {
		setCheckFailed(false);
		void window.lh?.checkForUpdates?.().catch(() => setCheckFailed(true));
	};

	return (
		<>
			<SettingsRow
				label={version ? `Versión ${version}` : "Versión desconocida"}
				testid="row-version"
				hint={
					<>
						{status && <span className="block" role="status" data-testid="update-status">{status}</span>}
						{active && <span className="block">{MANUAL_UPDATE_HINT}</span>}
						{releaseNotes && <a href={releaseNotes} target="_blank" rel="noopener noreferrer" className="anillo-foco underline-offset-2 hover:text-foreground hover:underline" data-testid="release-notes">Notas de la versión</a>}
					</>
				}
			>
				{active && (state.status === "downloaded" ? (
					<Button type="button" size="xs" className="cursor-pointer" data-testid="update-restart" onClick={() => window.lh?.installUpdate?.()}>Reiniciar y actualizar</Button>
				) : (
					<Button type="button" size="xs" variant="outline" className="cursor-pointer disabled:cursor-not-allowed" data-testid="update-check" disabled={busy} aria-busy={busy} onClick={check}>
						{busy && <BrailleSpinner label={state.status === "downloading" ? "Descargando la actualización" : "Buscando actualizaciones"} />}
						Buscar actualizaciones
					</Button>
				))}
			</SettingsRow>
			{active && (
				<SettingsRow label="Actualizaciones automáticas" hint={AUTO_UPDATE_HINT} testid="row-auto-update">
					<Toggle checked={autoUpdate} label="actualizaciones automáticas" onChange={onAutoUpdateChange} />
				</SettingsRow>
			)}
		</>
	);
}
