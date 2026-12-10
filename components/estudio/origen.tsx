/**
 * El Origen de lo que se muestra de quien estudia (GLOSSARY, «Origen»; ADR 0012; ticket 29): se indica por bloque, no
 * por cifra. Tres orígenes y nada más:
 *
 * - Tuyo: lo declarado.
 * - Calculado: lo derivado por regla o estimación; lleva plegado «Cómo se calcula» con la regla y lo que lo produce.
 * - Lectura del modelo: la interpretación, siempre con su autoría.
 *
 * Son piezas compartidas: las pantallas de Unidad, Intento y Progreso las usan en lugar de rotular a mano.
 */
import type { ReactNode } from "react";

const ORIGEN = { tuyo: "Tuyo", calculado: "Calculado", "lectura-del-modelo": "Lectura del modelo" } as const;
export type TipoOrigen = keyof typeof ORIGEN;

/** La etiqueta de un bloque. `autoria` solo tiene sentido en la lectura del modelo: quién la hizo («del tutor»). */
export function Origen({ origen, autoria }: { origen: TipoOrigen; autoria?: string }) {
	return (
		<span data-origen={origen} className="whitespace-nowrap rounded-md border border-border px-1.5 py-0.5 text-xs font-normal text-muted-foreground">
			{ORIGEN[origen]}{autoria ? ` · ${autoria}` : ""}
		</span>
	);
}

/** El plegado de lo Calculado: la regla en una frase y, dentro, lo que la produce (los intentos, la traza). */
export function ComoSeCalcula({ regla, children }: { regla: string; children?: ReactNode }) {
	return (
		<details className="mt-4 text-sm" data-como-se-calcula>
			<summary className="anillo-foco cursor-pointer rounded-sm text-muted-foreground hover:text-foreground">Cómo se calcula</summary>
			<p className="mt-2 text-muted-foreground">{regla}</p>
			{children}
		</details>
	);
}

/** Los peldaños del regulador (`INTERVALS` de `src/estudio/practice/policy.ts`). */
const ESCALERA = [2, 7, 21, 60] as const;

/** La escalera de intervalos, dicha como lo que es: una hipótesis de partida, no una ley de la memoria. */
export function EscaleraDeIntervalos() {
	return <p className="mt-3 text-muted-foreground" data-escalera>Escalera de intervalos {ESCALERA.join(" / ")} días: hipótesis ajustable.</p>;
}
