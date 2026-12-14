import type { UnitPracticeDetails } from "@/src/core";

const fechaCorta = new Intl.DateTimeFormat("es-ES", { day: "numeric", month: "short", timeZone: "UTC" });
/** «14 dic», de una fecha `AAAA-MM-DD`. */
const dia = (fecha: string) => fechaCorta.format(new Date(`${fecha}T00:00:00Z`)).replace(".", "");

/** El próximo repaso de la línea: «hoy» si es hoy, «<fecha> (vencido)» si ya pasó, la fecha si está por venir. Se calcula al
 * pintar, con el día de quien lee, y no al escribir el marcador: así la línea sigue siendo cierta al reabrir la conversación otro día. */
function proximoRepaso(fecha: string): string {
	const [a, m, d] = fecha.split("-").map(Number);
	const hoy = new Date();
	const dias = Math.round((new Date(a!, m! - 1, d!).getTime() - new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate()).getTime()) / 86_400_000);
	if (dias === 0) return "hoy";
	return dias < 0 ? `${dia(fecha)} (vencido)` : dia(fecha);
}

/** La línea del chat para la práctica de la unidad (marcador `unit-practice`): una sola línea apagada, sin tarjeta. */
export function UnitPracticeLine({ data }: { data: UnitPracticeDetails }) {
	const n = data.calificados;
	return (
		<div data-testid="unit-practice-line" className="my-1 px-1.5 text-xs text-muted-foreground/70">
			Práctica de «{data.titulo}»: {n} {n === 1 ? "intento valorado" : "intentos valorados"}, el último el {dia(data.ultima)} ({data.fidelidad}/3)
			{data.proximoRepaso ? ` · próximo repaso: ${proximoRepaso(data.proximoRepaso)}` : ""}.
		</div>
	);
}
