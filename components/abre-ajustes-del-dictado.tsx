"use client";

/** Atiende el aviso de un dictado sin texto («Ajustes»): abre Ajustes en General, donde está la fila del dictado con sus idiomas. Va montado una vez, dentro del proveedor de Ajustes. */
import { useEffect } from "react";
import { useSettingsDialog } from "@/components/settings/settings-dialog";
import { EVENTO_AJUSTES_DICTADO } from "@/components/dictado-modelo-cliente";

export function AbreAjustesDelDictado() {
	const { open } = useSettingsDialog();
	useEffect(() => {
		const abrir = () => open("general");
		window.addEventListener(EVENTO_AJUSTES_DICTADO, abrir);
		return () => window.removeEventListener(EVENTO_AJUSTES_DICTADO, abrir);
	}, [open]);
	return null;
}
