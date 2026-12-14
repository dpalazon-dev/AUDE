import type { UnitPracticeDetails } from "@/src/core";

const fechaCorta = new Intl.DateTimeFormat("es-ES", { day: "numeric", month: "short", timeZone: "UTC" });
/** «14 dic», de una fecha `AAAA-MM-DD`. */
const dia = (fecha: string) => fechaCorta.format(new Date(`${fecha}T00:00:00Z`)).replace(".", "");

/** La línea del chat para la práctica de la unidad (marcador `unit-practice`): una sola línea apagada, sin tarjeta. */
export function UnitPracticeLine({ data }: { data: UnitPracticeDetails }) {
	const n = data.calificados;
	return (
		<div data-testid="unit-practice-line" className="my-1 px-1.5 text-xs text-muted-foreground/70">
			Práctica de «{data.titulo}»: {n} {n === 1 ? "intento valorado" : "intentos valorados"}, el último el {dia(data.ultima)} ({data.fidelidad}/3)
			{data.proximoRepaso ? ` · próximo repaso: ${dia(data.proximoRepaso)}` : ""}.
		</div>
	);
}
