/**
 * La traza del regulador (`TraceEntry` de `src/estudio/practice/policy.ts`; ticket 29): lo que el regulador hizo con cada
 * intento valorado, que explica por qué el repaso cae donde cae. Describe el efecto; no juzga ni da una cifra de dominio.
 */
import type { EntradaTraza } from "./tipos";
import { TAREA } from "./intento";

const mes = new Intl.DateTimeFormat("es-ES", { day: "numeric", month: "short" });
function diaCorto(dia: string): string {
	const [a, m, d] = dia.split("-").map(Number);
	return mes.format(new Date(a!, m! - 1, d!)).replace(".", "");
}

const dias = (n: number) => (n === 1 ? "1 día" : `${n} días`);

/** El efecto de un intento sobre el calendario, con su regla, para quien lo lee. */
export function efectoDeEntrada(e: EntradaTraza): string {
	const n = e.days ?? 1;
	switch (e.effect) {
		case "intervalo": return `contó como evidencia: sube a ${dias(n)}`;
		case "practica": return e.days === null ? "fue práctica: solo adelanta" : `fue práctica con fallo: adelanta el repaso a ${dias(n)}`;
		case "repetir": return `sin éxito pleno: se repite a ${dias(n)}`;
		case "reaprender": return `fallo o pistas: vuelve a ${dias(n)}`;
		case "verificar": return `tu valoración y la del modelo difieren: se verifica en ${dias(n)}`;
		case "mantenimiento": return `mantenimiento por uso: ${dias(n)}`;
	}
}

/** Una línea por intento, del más reciente al más antiguo (el orden en que llega la traza). Sin intentos no pinta nada. */
export function TrazaRegulador({ entradas }: { entradas: readonly EntradaTraza[] }) {
	if (entradas.length === 0) return null;
	return (
		<ul className="mt-3 space-y-1" data-traza>
			{entradas.map(e => (
				<li key={e.attemptId} data-efecto={e.effect} data-intento={e.attemptId}>
					<span className="tabular-nums text-muted-foreground">{diaCorto(e.day)} · {TAREA[e.taskKind]}</span>: {efectoDeEntrada(e)}{e.corrected && <span data-corregida> · corregida</span>}
				</li>
			))}
		</ul>
	);
}
