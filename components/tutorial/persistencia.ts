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
 * Guarda el estado del tutorial. La sección `general` se escribe entera, así que se lee primero y se respeta lo que ya
 * tiene (las actualizaciones automáticas). Las escrituras van en fila para que un paso no pise al siguiente.
 */
export function guardarTutorial(tutorial: TutorialAjuste): Promise<void> {
	cola = cola.then(async () => {
		const leido = await fetch("/api/settings", { cache: "no-store" });
		const cuerpo = leido.ok ? await leido.json() as { settings: { general?: Record<string, unknown> } | null } : null;
		const general = cuerpo?.settings?.general ?? {};
		await fetch("/api/settings/general", {
			method: "PUT",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ ...general, tutorial }),
		});
	}).catch(() => { /* Sin guardar, el tutorial sigue en esta sesión y vuelve a lanzarse en la próxima. */ });
	return cola;
}
