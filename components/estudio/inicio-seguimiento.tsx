"use client";

/**
 * La columna de seguimiento del Inicio: tarjetas apiladas junto al contenido (no un panel a toda altura) con lo que
 * Quien estudia ha hecho esta semana (frecuencia, no progreso), las marcas de su plan en curso (marcas, no dominio), los
 * próximos hitos, los próximos repasos y lo que espera decisión. El análisis detallado está en /progreso.
 */
import type { ReactNode } from "react";
import { ArrowRightIcon, BoxIcon, ChartColumnIcon, CheckIcon, FlagIcon, LayersIcon, TargetIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { sumar, type DatosAgenda } from "./agenda";
import { ListaPorDecidirHoy } from "./panel-hoy";
import { BarraProgreso } from "./marco";
import { contarPlanes } from "./progreso";
import type { LecturaInicio, LecturaPlanes, LecturaPorDecidir, PlanLeido } from "./tipos";

/** El primer plan activo: el que el Inicio enseña en «Plan en curso». Los planes llegan con el último actualizado primero. */
export const planEnCurso = (planes: LecturaPlanes | null | undefined): PlanLeido | null => planes?.planes.find(p => p.estado === "activo") ?? null;

const diasEntre = (desde: string, hasta: string) => Math.round((Date.parse(`${hasta}T00:00:00Z`) - Date.parse(`${desde}T00:00:00Z`)) / 86_400_000);
/** «hoy», «mañana» o «en N días». */
export function enDias(fecha: string, hoy: string): string {
	const n = diasEntre(hoy, fecha);
	return n === 0 ? "hoy" : n === 1 ? "mañana" : `en ${n} días`;
}
const capitalizar = (t: string) => t.charAt(0).toLocaleUpperCase("es-ES") + t.slice(1);

/** Los hitos sin marcar de los planes activos con fecha de hoy en adelante, del más cercano al más lejano. */
export function hitosProximos(planes: LecturaPlanes | null | undefined, hoy: string, max = 3) {
	return (planes?.planes ?? [])
		.filter(p => p.estado === "activo")
		.flatMap(p => p.elementos.filter(e => e.tipo === "hito" && !e.hecho && e.fecha !== null && e.fecha >= hoy).map(e => ({ id: e.id, titulo: e.titulo, fecha: e.fecha!, planId: p.id })))
		.sort((a, b) => a.fecha.localeCompare(b.fecha))
		.slice(0, max);
}

const DIA_SEMANA_CORTO = new Intl.DateTimeFormat("es-ES", { weekday: "short", day: "numeric", timeZone: "UTC" });
const etiquetaDia = (dia: string, hoy: string) => {
	if (dia === hoy) return "Hoy";
	if (dia === sumar(hoy, 1)) return "Mañana";
	return capitalizar(DIA_SEMANA_CORTO.format(new Date(`${dia}T00:00:00Z`)).replace(".", ""));
};

const LETRAS = ["L", "M", "X", "J", "V", "S", "D"] as const;

/** Un enlace que navega con el router si hay, y es un enlace normal si no. */
export function Enlace({ ruta, navegar, children, className }: { ruta: string; navegar?(ruta: string): void; children: ReactNode; className?: string }) {
	return (
		<a href={ruta} onClick={navegar ? (e) => { e.preventDefault(); navegar(ruta); } : undefined} className={cn("anillo-foco rounded-sm", className)}>{children}</a>
	);
}

/** La tarjeta de Inicio: borde fino, radio 16 px, sin sombra. */
export const TARJETA = "rounded-2xl border border-border bg-background p-5";
/** El título de una tarjeta: en la letra de títulos, grueso. */
export const TITULO_TARJETA = "font-title text-xl font-semibold leading-tight tracking-tight";

function Tarjeta({ id, titulo, Icono, derecha, children }: { id: string; titulo: string; Icono: typeof BoxIcon; derecha?: ReactNode; children: ReactNode }) {
	return (
		<section aria-labelledby={id} className={TARJETA}>
			<div className="flex items-center justify-between gap-3">
				<h3 id={id} className={cn(TITULO_TARJETA, "flex min-w-0 items-center gap-2.5 text-xl")}><Icono className="size-5 shrink-0" aria-hidden /><span className="truncate">{titulo}</span></h3>
				{derecha}
			</div>
			{children}
		</section>
	);
}

const ENLACE_VER = "inline-flex shrink-0 items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground hover:underline underline-offset-2";

export function PanelSeguimiento({ lectura, planes, agenda, lunes, hoy, porDecidir, navegar, abrirUnidad, marcarHito }: {
	lectura: LecturaInicio | null;
	planes: LecturaPlanes | null;
	agenda: DatosAgenda | null;
	lunes: string;
	hoy: string;
	porDecidir?: { total: number; abrir(): void; lectura: LecturaPorDecidir | null };
	navegar?(ruta: string): void;
	abrirUnidad(unitId: string): void;
	/** Marca un hito como hecho; sin ella, las casillas son de solo lectura. */
	marcarHito?(planId: string, elementoId: string): void;
}) {
	const dias = Array.from({ length: 7 }, (_, i) => sumar(lunes, i));
	const estudiados = dias.filter(d => (agenda?.dias[d]?.hecho.length ?? 0) > 0).length;
	const plan = planEnCurso(planes);
	const cuenta = plan ? contarPlanes({ planes: [plan], sinPlan: [] }) : null;
	const filasCuenta = cuenta ? ([
		["Temas trabajados", cuenta.temas.trabajados, cuenta.temas.total, BoxIcon],
		["Tareas completadas", cuenta.tareas.hechas, cuenta.tareas.total, LayersIcon],
		["Hitos alcanzados", cuenta.hitos.hechos, cuenta.hitos.total, FlagIcon],
	] as const).filter(([, , total]) => total > 0) : [];
	const porcentaje = plan && plan.total > 0 ? Math.round((plan.hechos / plan.total) * 100) : 0;
	const hitos = hitosProximos(planes, hoy);
	const repasos = (lectura?.proximos ?? []).flatMap(p => p.unidades.map(u => ({ unitId: u.unitId, titulo: u.titulo, dia: p.dia }))).slice(0, 5);
	return (
		<aside aria-labelledby="inicio-seguimiento" data-testid="panel-seguimiento" className="flex flex-col gap-4">
			<h2 id="inicio-seguimiento" className="sr-only">Seguimiento</h2>

			<Tarjeta id="seg-semana" titulo="Esta semana" Icono={ChartColumnIcon}>
				<div className="mt-1 flex items-baseline justify-between gap-3 pl-[30px] text-sm text-muted-foreground">
					<span>Frecuencia de estudio</span>
					<span className="tabular-nums">{agenda ? `${estudiados} de 7 días` : "Leyendo la agenda…"}</span>
				</div>
				<ol className="mt-4 grid grid-cols-7 gap-1" data-tira-semana="">
					{LETRAS.map((letra, i) => {
						const dia = dias[i]!;
						const hecho = (agenda?.dias[dia]?.hecho.length ?? 0) > 0;
						const esHoy = dia === hoy;
						return (
							<li key={dia} data-dia={dia} data-hoy={esHoy || undefined} aria-current={esHoy ? "date" : undefined} className={cn("flex flex-col items-center gap-2 rounded-xl py-1.5 text-sm", esHoy && "bg-foreground/[0.04]")}>
								<span className={cn("text-sm", esHoy ? "font-semibold text-foreground" : "text-muted-foreground")}>{letra}</span>
								<span className={cn("grid size-6 place-items-center rounded-full border", hecho ? "border-foreground bg-foreground text-background" : esHoy ? "border-foreground" : "border-border")}>
									{hecho && <CheckIcon className="size-3.5" aria-hidden />}
									<span className="sr-only">{hecho ? "Estudiado" : "Sin estudio"}, día {Number(dia.slice(8))}</span>
								</span>
							</li>
						);
					})}
				</ol>
			</Tarjeta>

			{plan && (
				<Tarjeta
					id="seg-plan" titulo="Tu progreso en el plan" Icono={TargetIcon}
					derecha={<Enlace ruta="/progreso" navegar={navegar} className={ENLACE_VER}>Ver detalle<ArrowRightIcon className="size-4" aria-hidden /></Enlace>}
				>
					<div className="mt-3 flex items-baseline justify-between gap-3">
						<p className="font-title text-3xl font-semibold leading-none tracking-tight tabular-nums" title="Son marcas tuyas en el plan, no dominio">{porcentaje}{" "}%</p>
						<p className="text-sm text-muted-foreground">{plan.hechos} de {plan.total} elementos</p>
					</div>
					<BarraProgreso valor={plan.hechos} total={plan.total} etiqueta="Elementos del plan hechos" className="mt-4 h-3" />
					{filasCuenta.length > 0 ? (
						<dl className="mt-4 flex flex-col divide-y divide-border border-t border-border text-base">
							{filasCuenta.map(([nombre, n, total, Icono]) => (
								<div key={nombre} className="flex items-center gap-3 py-2.5">
									<Icono className="size-4 shrink-0" aria-hidden />
									<dt className="min-w-0 flex-1">{nombre}</dt>
									<dd className="tabular-nums text-muted-foreground">{n} / {total}</dd>
								</div>
							))}
						</dl>
					) : <p className="mt-4 text-sm text-muted-foreground">El plan aún no tiene elementos.</p>}
				</Tarjeta>
			)}

			{planes && plan && (
				<Tarjeta id="seg-hitos" titulo="Próximos hitos" Icono={FlagIcon}>
					{hitos.length > 0 ? (
						<ul className="mt-3 flex flex-col divide-y divide-border">
							{hitos.map(h => (
								<li key={h.id} data-hito={h.id} className="flex items-center gap-3 py-2.5 text-base">
									{marcarHito ? (
										<button type="button" role="checkbox" aria-checked={false} aria-label={`Marcar como hecho: ${h.titulo}`} onClick={() => marcarHito(h.planId, h.id)} className="anillo-foco size-5 shrink-0 rounded-[5px] border border-foreground/40 hover:border-foreground" />
									) : <span aria-hidden className="size-5 shrink-0 rounded-[5px] border border-foreground/40" />}
									<Enlace ruta={`/plan/${h.planId}`} navegar={navegar} className="min-w-0 flex-1 truncate hover:underline">{h.titulo}</Enlace>
									<span className="shrink-0 text-sm text-muted-foreground">{capitalizar(enDias(h.fecha, hoy))}</span>
								</li>
							))}
						</ul>
					) : <p className="mt-3 text-sm text-muted-foreground">Sin hitos con fecha</p>}
				</Tarjeta>
			)}

			{repasos.length > 0 && (
				<Tarjeta id="seg-repasos" titulo="Próximos repasos" Icono={LayersIcon}>
					<ul className="mt-3 flex flex-col divide-y divide-border">
						{repasos.map(f => (
							<li key={`${f.dia}-${f.unitId}`}>
								<button type="button" onClick={() => abrirUnidad(f.unitId)} className="anillo-foco flex w-full min-w-0 items-baseline justify-between gap-3 py-2.5 text-left text-base hover:underline">
									<span className="min-w-0 truncate">{f.titulo}</span>
									<span className="shrink-0 text-sm text-muted-foreground">{etiquetaDia(f.dia, hoy)}</span>
								</button>
							</li>
						))}
					</ul>
				</Tarjeta>
			)}

			{porDecidir && porDecidir.total > 0 && (
				<Tarjeta id="seg-decidir" titulo={`Por decidir (${porDecidir.total})`} Icono={FlagIcon}>
					<div className="mt-2"><ListaPorDecidirHoy compacta lectura={porDecidir.lectura} abrir={porDecidir.abrir} /></div>
				</Tarjeta>
			)}
		</aside>
	);
}
