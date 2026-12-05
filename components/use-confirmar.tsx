"use client";

import { useCallback, useState, type ReactNode } from "react";
import {
	AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter,
	AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";

export type Confirmacion = {
	/** Una pregunta corta. */
	titulo: string;
	/** Lo que cambia si se acepta; los saltos de línea se respetan. */
	descripcion?: string;
	/** Verbo y objeto en infinitivo: «Mover a la papelera», nunca «Aceptar». */
	confirmar: string;
	/** Pinta el botón con el color de error. */
	destructiva?: boolean;
};

/** Sustituye a `window.confirm`: `confirmar(...)` devuelve una promesa con la respuesta y `dialogo` se pinta una vez en el componente. */
export function useConfirmar(): { confirmar: (c: Confirmacion) => Promise<boolean>; dialogo: ReactNode } {
	const [pendiente, setPendiente] = useState<{ c: Confirmacion; resolver: (acepta: boolean) => void } | null>(null);
	const confirmar = useCallback((c: Confirmacion) => new Promise<boolean>(resolver => setPendiente({ c, resolver })), []);
	const responder = (acepta: boolean) => { pendiente?.resolver(acepta); setPendiente(null); };
	const dialogo = pendiente && (
		<AlertDialog open onOpenChange={abierto => { if (!abierto) responder(false); }}>
			<AlertDialogContent data-testid="dialogo-confirmar">
				<AlertDialogHeader>
					<AlertDialogTitle>{pendiente.c.titulo}</AlertDialogTitle>
					{pendiente.c.descripcion && <AlertDialogDescription>{pendiente.c.descripcion}</AlertDialogDescription>}
				</AlertDialogHeader>
				<AlertDialogFooter>
					<AlertDialogCancel>Cancelar</AlertDialogCancel>
					<AlertDialogAction variant={pendiente.c.destructiva ? "destructive" : "default"} onClick={() => responder(true)}>
						{pendiente.c.confirmar}
					</AlertDialogAction>
				</AlertDialogFooter>
			</AlertDialogContent>
		</AlertDialog>
	);
	return { confirmar, dialogo };
}
