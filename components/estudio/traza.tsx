/**
 * La traza del regulador (`TraceEntry` de `src/estudio/practice/policy.ts`; ticket 29): lo que el regulador hizo con cada
 * intento valorado, que explica por qué el repaso cae donde cae. Describe el efecto; no juzga ni da una cifra de dominio.
 */
import { Fragment } from "react";
import type { EntradaTraza } from "./tipos";
import { TAREA } from "./intento";

const mes = new Intl.DateTimeFormat("es-ES", { day: "numeric", month: "short" });
export function diaCorto(dia: string): string {
	const [a, m, d] = dia.split("-").map(Number);
	return mes.format(new Date(a!, m! - 1, d!)).replace(".", "");
}

const dias = (n: number) => (n === 1 ? "1 día" : `${n} días`);

/** El efecto de un intento sobre el calendario, con su regla, para quien lo lee. Dice lo que dio la escalera: si un hito
 * acortó el repaso, lo dice la línea siguiente (`lineaDeHorizonte`). */
export function efectoDeEntrada(e: EntradaTraza): string {
	const n = e.horizon?.from ?? e.days ?? 1;
	switch (e.effect) {
		case "intervalo": return `contó como evidencia: sube a ${dias(n)}`;
		case "practica": return e.days === null ? "fue práctica: solo adelanta" : `fue práctica con fallo: adelanta el repaso a ${dias(n)}`;
		case "repetir": return `sin éxito pleno: se repite a ${dias(n)}`;
		case "reaprender": return `fallo o pistas: vuelve a ${dias(n)}`;
		case "verificar": return `tu valoración y la del modelo difieren: se verifica en ${dias(n)}`;
		case "mantenimiento": return `mantenimiento por uso: ${dias(n)}`;
	}
}

/** La regla del hito: el repaso que caería en su fecha o después se acorta a una fracción del tiempo que queda hasta él. */
export function lineaDeHorizonte(h: NonNullable<EntradaTraza["horizon"]>, resultado: number | null): string {
	return `El hito «${h.title}» (${diaCorto(h.date)}) llega antes: el repaso de ${dias(h.from)} se acorta a ${dias(resultado ?? 1)}, un máximo del ${Math.round(h.fraction * 100)} % del tiempo que queda hasta él (hipótesis ajustable)`;
}

/** Una línea por intento, del más reciente al más antiguo (el orden en que llega la traza), y tras la del intento cuyo
 * repaso acortó un hito, la línea de ese acortamiento. Sin intentos no pinta nada. */
export function TrazaRegulador({ entradas }: { entradas: readonly EntradaTraza[] }) {
	if (entradas.length === 0) return null;
	return (
		<ul className="mt-3 space-y-1" data-traza>
			{entradas.map(e => (
				<Fragment key={e.attemptId}>
					<li data-efecto={e.effect} data-intento={e.attemptId}>
						<span className="tabular-nums text-muted-foreground">{diaCorto(e.day)} · {TAREA[e.taskKind]}</span>: {efectoDeEntrada(e)}{e.corrected && <span data-corregida> · corregida</span>}
					</li>
					{e.horizon && <li className="pl-4 text-muted-foreground" data-horizonte={e.attemptId}>{lineaDeHorizonte(e.horizon, e.days)}</li>}
				</Fragment>
			))}
		</ul>
	);
}
