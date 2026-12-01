import { sanitizeTutorial, type TutorialAjuste } from "@/src/core";

/** El tutorial guardado en los ajustes: `null` si no se pudieron leer (entonces no se lanza nada). */
export async function leerTutorial(): Promise<TutorialAjuste | undefined | null> {
	try {
		const res = await fetch("/api/settings", { cache: "no-store" });
		if (!res.ok) return null;
		const cuerpo = await res.json() as { settings: { general?: { tutorial?: unknown } } | null };
		return sanitizeTutorial(cuerpo.settings?.general?.tutorial);
	} catch {
		return null;
	}
}

let cola: Promise<void> = Promise.resolve();

/**
 * Guarda el estado del tutorial. Se envía solo la clave `tutorial`: el servidor fusiona la sección `general` por clave,
 * así que no pisa las actualizaciones automáticas ni lo que Ajustes guarde a la vez. Las escrituras van en fila para
 * que un paso no pise al siguiente.
 */
export function guardarTutorial(tutorial: TutorialAjuste): Promise<void> {
	cola = cola.then(async () => {
		await fetch("/api/settings/general", {
			method: "PUT",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ tutorial }),
		});
	}).catch(() => { /* Sin guardar, el tutorial sigue en esta sesión y vuelve a lanzarse en la próxima. */ });
	return cola;
}
