"use client";

/**
 * Progreso (ticket 10, historia 41; rediseño `.scratch/rediseno-ux`, decisión de quien estudia del 27-nov-2026: «Tres
 * bloques»). Responde a dónde estás, qué has avanzado y qué necesita atención, y separa tres cosas que no son lo mismo:
 *
 * - Qué toca ahora: los pasos propuestos y los repasos de hoy, de la lectura `inicio`.
 * - Planes: tu marca de hecho en cada plan (progreso operativo, ADR 0007: el ciclo no la pone) y en qué grupo del ciclo
 *   está cada unidad, de la lectura `planes`.
 * - Evidencia: unidades por etapa, calibración y tipos de fallo, de la traza del regulador (`progreso`), y la
 *   actividad, que es hacer, no saber (`ritmo` y `agenda`).
 *
 * Cada cifra dice qué cuenta y lleva a su sección. Nada aquí dice que algo se sepa: una etapa describe la evidencia.
 *
 * `ProgresoEstudio` es pura; `Progreso` la conecta con Estudio.
 */
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { ArrowRightIcon } from "lucide-react";
import { useServerEvent, useServerResync } from "@/components/server-events";
import { cn } from "@/lib/utils";
import { GRUPOS } from "./ciclo";
import { llamarEstudio } from "./llamar";
import { FALLO, TAREA } from "./intento";
import { DIAS_PARA_LA_SEMANA, diasDeEstaSemana, diasEstudiados, GraficoActividad } from "./ritmo";
import { useAtajoPaleta } from "./atajo-paleta";
import { rutaPlan } from "./plan";
import { RUTA_CONOCIMIENTO } from "./conocimiento-ruta";
import { BandaSuperior, BarraProgreso, CabeceraPagina, Vacio } from "./marco";
import { ComoSeCalcula, Origen, type TipoOrigen } from "./origen";
import type {
	CicloUnidad, EstadoGrupo, HechoAgenda, LecturaAgenda, LecturaInicio, LecturaPlanes, LecturaProgreso, LecturaRitmo, TipoEtapa, TipoFallo,
} from "./tipos";

/** El orden va de menos a más evidencia; «Sin repaso» (unidades que se practican localizando) queda aparte, al final. */
export const ETAPAS: { kind: TipoEtapa; titulo: string; pista: string }[] = [
	{ kind: "nueva", titulo: "Sin practicar", pista: "Ningún intento valorado." },
	{ kind: "practicada", titulo: "Solo práctica en sesión", pista: "Has practicado, pero aún ningún intento cuenta como evidencia." },
	{ kind: "reaprendiendo", titulo: "Reaprendiendo", pista: "Sin recuperación suficiente en el último repaso: se repasa al día siguiente." },
	{ kind: "intervalo", titulo: "Recuperadas con intervalo", pista: "Recuperadas completas y sin ayuda tras un intervalo, que crece con cada acierto." },
	{ kind: "mantenimiento", titulo: "Mantenimiento por uso", pista: "Usadas sin ayuda en contextos distintos: repaso cada 90 días." },
	{ kind: "fuera", titulo: "Sin repaso", pista: "Se practican localizando en la fuente: no se les programan repasos." },
];

export const PISTA_FALLO: Record<TipoFallo, string> = {
	acceso: "no lo recuperas", precision: "lo recuperas con errores", estructural: "falla cómo encaja",
	discriminacion: "lo confundes con algo cercano", aplicacion: "no lo aplicas", transferencia: "no lo llevas a otro contexto",
};

const pct = (x: number) => `${Math.round(x * 100)} %`;
const coma = (x: number) => x.toFixed(2).replace(".", ",");
const intentos = (n: number) => `${n} ${n === 1 ? "intento" : "intentos"}`;

/** Cuántos intentos que cuentan como evidencia hacen falta para decir el veredicto de la calibración en una frase. Por debajo
 * se dan la cifra y su n, pero la frase sería una hipótesis dicha como hecho. Cifra inicial, ajustable. */
export const INTENTOS_PARA_VEREDICTO = 5;

/** El veredicto de la calibración compara confianza media y aciertos sin ayuda; diez puntos de margen se leen como ajuste.
 * Con menos de `INTENTOS_PARA_VEREDICTO` intentos no hay veredicto: se dice que son pocos para leerla. */
export function veredictoCalibracion(c: NonNullable<LecturaProgreso["calibration"]>): string {
	if (c.attempts < INTENTOS_PARA_VEREDICTO) return "Pocos intentos para leer la calibración.";
	const brecha = c.meanConfidence - c.successRate;
	if (Math.abs(brecha) < 0.1) return "Tu confianza se ajusta a lo que recuperas.";
	return brecha > 0 ? "Confías más de lo que recuperas sin ayuda." : "Recuperas más de lo que crees.";
}

/** Lo que cuentan los planes del espacio: los temas que ya tienen unidad y las marcas de quien estudia por tipo. */
export interface CuentaPlanes {
	temas: { trabajados: number; total: number };
	tareas: { hechas: number; total: number };
	hitos: { hechos: number; total: number };
}
export function contarPlanes(l: LecturaPlanes): CuentaPlanes {
	const elementos = l.planes.filter(p => p.estado === "activo").flatMap(p => p.elementos);
	const de = (t: string) => elementos.filter(e => e.tipo === t);
	return {
		temas: { trabajados: de("tema").filter(e => e.unidad && e.unidad.estado !== "archivada").length, total: de("tema").length },
		tareas: { hechas: de("tarea").filter(e => e.hecho).length, total: de("tarea").length },
		hitos: { hechos: de("hito").filter(e => e.hecho).length, total: de("hito").length },
	};
}

/** Cuántas unidades del espacio tiene cada grupo del ciclo en cada estado; cada unidad cuenta una vez. */
export function cicloDeUnidades(l: LecturaPlanes): Record<keyof CicloUnidad, Record<EstadoGrupo, number>> {
	const vistas = new Map<string, CicloUnidad>();
	for (const p of l.planes) for (const e of p.elementos) if (e.unidad && e.unidad.estado === "activa") vistas.set(e.unidad.id, e.unidad.ciclo);
	for (const u of l.sinPlan) if (!u.propuesta) vistas.set(u.id, u.ciclo);
	const cero = () => ({ hecho: 0, pendiente: 0, vacio: 0 });
	const out = { orientar: cero(), exponer: cero(), reconstruir: cero(), mantener: cero() };
	for (const c of vistas.values()) for (const g of GRUPOS) out[g.id][c[g.id]]++;
	return out;
}

/** Repasos que el regulador fijó para hoy o antes, también el del paso principal; los intentos a medias van aparte. */
export function repasosDeHoy(i: LecturaInicio): number {
	return i.repasos.filter(r => r.fecha !== null).length + (i.paso?.tipo === "repasar" ? 1 : 0);
}

type Carga<T> = T | "cargando" | "fallo";

/** Un bloque de la página con su título y, si lo lleva, su Origen justo a su lado (`origen.tsx`). */
function Seccion({ id, titulo, nota, children, className, origen }: { id?: string; titulo: string; nota?: string; children: ReactNode; className?: string; origen?: TipoOrigen }) {
	return (
		<section id={id} className={cn("scroll-mt-16", className)} aria-labelledby={id ? `t-${id}` : undefined} aria-label={id ? undefined : titulo}>
			<div className="flex items-center gap-2">
				<h2 id={id ? `t-${id}` : undefined} className="titulo-seccion">{titulo}</h2>
				{origen && <Origen origen={origen} />}
			</div>
			{nota && <p className="mt-1 text-sm text-muted-foreground">{nota}</p>}
			<div className="mt-4">{children}</div>
		</section>
	);
}

function Subseccion({ titulo, nota, children, origen }: { titulo: string; nota?: string; children: ReactNode; origen?: TipoOrigen }) {
	return (
		<section className="rounded-xl border border-border bg-card p-5" aria-label={titulo}>
			<div className="flex items-center gap-2">
				<h3 className="text-base font-semibold tracking-tight">{titulo}</h3>
				{origen && <Origen origen={origen} />}
			</div>
			{nota && <p className="mt-1 text-sm text-muted-foreground">{nota}</p>}
			<div className="mt-4">{children}</div>
		</section>
	);
}

/** Una cifra del resumen: qué cuenta, cuánto y adónde lleva. */
function Cifra({ titulo, valor, definicion, ancla, enlace, origen }: { titulo: string; valor: ReactNode; definicion: string; ancla: string; enlace: string; origen: TipoOrigen }) {
	return (
		<div className="flex flex-col rounded-xl border border-border bg-card p-4" data-cifra={titulo}>
			<p className="flex items-center gap-2 text-sm font-semibold">{titulo}<Origen origen={origen} /></p>
			<p className="mt-1 text-2xl font-semibold tabular-nums tracking-tight">{valor}</p>
			<p className="mt-1 flex-1 text-sm text-muted-foreground">{definicion}</p>
			<a href={`#${ancla}`} className="anillo-foco mt-3 inline-flex items-center gap-1.5 self-start rounded-sm text-sm hover:underline">
				{enlace}<ArrowRightIcon aria-hidden="true" className="size-3.5" />
			</a>
		</div>
	);
}

const de = (n: number, total: number) => <>{n}<span className="text-base font-normal text-muted-foreground"> de {total}</span></>;

function Resumen({ planes, inicio }: { planes: Carga<LecturaPlanes>; inicio: Carga<LecturaInicio> }) {
	const c = typeof planes === "object" ? contarPlanes(planes) : null;
	const espera = (x: Carga<unknown>) => (x === "cargando" ? "…" : "—");
	return (
		<div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4" aria-label="Resumen" data-tutorial="resumen-progreso">
			<Cifra titulo="Temas trabajados" valor={c ? de(c.temas.trabajados, c.temas.total) : espera(planes)} definicion="Temas de tus planes activos que ya tienen unidad." ancla="planes" enlace="Ver planes" origen="calculado" />
			<Cifra titulo="Tareas hechas" valor={c ? de(c.tareas.hechas, c.tareas.total) : espera(planes)} definicion="Tareas de tus planes activos que has marcado como hechas." ancla="planes" enlace="Ver planes" origen="tuyo" />
			<Cifra titulo="Hitos alcanzados" valor={c ? de(c.hitos.hechos, c.hitos.total) : espera(planes)} definicion="Hitos de tus planes activos que has marcado como hechos." ancla="planes" enlace="Ver planes" origen="tuyo" />
			<Cifra titulo="Repasos de hoy" valor={typeof inicio === "object" ? repasosDeHoy(inicio) : espera(inicio)} definicion="Fijados por la práctica para hoy o antes y aún sin hacer." ancla="ahora" enlace="Ver qué toca" origen="calculado" />
		</div>
	);
}

const ACCION_TAREA = (t: keyof typeof TAREA) => `Repaso: ${TAREA[t].toLowerCase()}`;
const fechaCorta = new Intl.DateTimeFormat("es-ES", { day: "numeric", month: "short", timeZone: "UTC" });
const dicho = (dia: string, hoy: string) => {
	if (dia === hoy) return "hoy";
	const ayer = new Date(`${hoy}T00:00:00Z`); ayer.setUTCDate(ayer.getUTCDate() - 1);
	if (dia === ayer.toISOString().slice(0, 10)) return "ayer";
	return fechaCorta.format(new Date(`${dia}T00:00:00Z`)).replace(".", "");
};

function Fila({ titulo, detalle, derecha, onClick, href }: { titulo: string; detalle: string; derecha?: string; onClick(): void; href: string }) {
	return (
		<li>
			<a href={href} onClick={(e) => { e.preventDefault(); onClick(); }} className="anillo-foco flex items-center gap-3 px-4 py-3 hover:bg-accent/40">
				<span className="min-w-0 flex-1">
					<span className="block text-base font-semibold leading-snug">{titulo}</span>
					<span className="block truncate text-sm text-muted-foreground">{detalle}</span>
				</span>
				{derecha && <span className="shrink-0 text-sm text-muted-foreground">{derecha}</span>}
				<ArrowRightIcon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
			</a>
		</li>
	);
}

function QueToca({ inicio, abrirUnidad }: { inicio: Carga<LecturaInicio>; abrirUnidad(id: string): void }) {
	if (inicio === "cargando") return <p className="text-sm text-muted-foreground" role="status">Cargando…</p>;
	if (inicio === "fallo") return <p className="text-sm text-muted-foreground">No se pudo leer qué toca. Se volverá a intentar con el próximo cambio.</p>;
	const pasos = [...(inicio.paso ? [inicio.paso] : []), ...inicio.pasos];
	if (pasos.length === 0 && inicio.repasos.length === 0) return <Vacio>Nada pendiente hoy en este espacio.</Vacio>;
	return (
		<ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card" data-testid="que-toca">
			{pasos.map(p => (
				<Fila key={`p-${p.unitId}-${p.tipo}`} href={`/unidad/${encodeURIComponent(p.unitId)}`} onClick={() => abrirUnidad(p.unitId)}
					titulo={p.titulo} detalle={`${p.accion}. ${p.motivo}`} />
			))}
			{inicio.repasos.map(r => (
				<Fila key={`r-${r.unitId}`} href={`/unidad/${encodeURIComponent(r.unitId)}`} onClick={() => abrirUnidad(r.unitId)}
					titulo={r.titulo} detalle={r.intentoId ? "Intento a medias" : ACCION_TAREA(r.tarea)} derecha={r.fecha ? `desde el ${fechaCorta.format(new Date(`${r.fecha}T00:00:00Z`)).replace(".", "")}` : undefined} />
			))}
		</ul>
	);
}

const ESTADO_PLURAL: Record<EstadoGrupo, [string, string]> = { hecho: ["hecha", "hechas"], pendiente: ["pendiente", "pendientes"], vacio: ["sin empezar", "sin empezar"] };
const TONO: Record<EstadoGrupo, string> = { hecho: "bg-[var(--lh-success)]", pendiente: "bg-[var(--lh-warning)]", vacio: "bg-foreground/10" };

function Planes({ planes, navegar }: { planes: Carga<LecturaPlanes>; navegar(ruta: string): void }) {
	if (planes === "cargando") return <p className="text-sm text-muted-foreground" role="status">Cargando…</p>;
	if (planes === "fallo") return <p className="text-sm text-muted-foreground">No se pudieron leer los planes. Se volverá a intentar con el próximo cambio.</p>;
	if (planes.planes.length === 0) return <Vacio>Aún no hay planes en este espacio. Crea uno desde la barra lateral o pídeselo al tutor.</Vacio>;
	const ciclo = cicloDeUnidades(planes);
	const unidades = GRUPOS.reduce((n, g) => Math.max(n, ciclo[g.id].hecho + ciclo[g.id].pendiente + ciclo[g.id].vacio), 0);
	return (
		<div className="space-y-4">
			<ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card" data-testid="planes-progreso">
				{planes.planes.map(p => {
					const temas = p.elementos.filter(e => e.tipo === "tema");
					return (
						<li key={p.id}>
							<a href={rutaPlan(p.id)} onClick={(e) => { e.preventDefault(); navegar(rutaPlan(p.id)); }} className="anillo-foco block px-4 py-3 hover:bg-accent/40">
								<span className="flex items-baseline gap-3">
									<span className="min-w-0 flex-1 text-base font-semibold leading-snug">{p.objetivo}</span>
									<span className="shrink-0 text-sm tabular-nums text-muted-foreground">{p.estado === "propuesto" ? "Propuesto" : `${p.hechos} de ${p.total} hechos`}</span>
								</span>
								<BarraProgreso className="mt-2" valor={p.hechos} total={p.total} etiqueta={`«${p.objetivo}»: elementos marcados como hechos`} />
								<span className="mt-1.5 block text-sm text-muted-foreground">
									{temas.filter(e => e.unidad).length} de {temas.length} temas con unidad
								</span>
							</a>
						</li>
					);
				})}
			</ul>
			<Subseccion titulo="Ciclo de las unidades" origen="calculado" nota={unidades === 0 ? undefined : "En qué estado está cada grupo del ciclo en las unidades del espacio, según lo que has hecho en ellas."}>
				{unidades === 0 ? <p className="text-sm text-muted-foreground">Ningún tema tiene unidad todavía. Pulsa «Trabajar» en un tema para empezar.</p> : (
					<ul className="space-y-3" data-testid="ciclo-unidades">
						{GRUPOS.map(g => {
							const n = ciclo[g.id], total = n.hecho + n.pendiente + n.vacio;
							const texto = (Object.keys(n) as EstadoGrupo[]).filter(e => n[e] > 0).map(e => `${n[e]} ${ESTADO_PLURAL[e][n[e] === 1 ? 0 : 1]}`).join(", ");
							return (
								<li key={g.id} data-grupo={g.id}>
									<div className="flex items-baseline justify-between gap-3 text-sm">
										<span>{g.nombre}</span>
										<span className="text-sm text-muted-foreground">{texto}</span>
									</div>
									<span role="img" aria-label={`${g.nombre}: ${texto}`} className="mt-1.5 flex h-1.5 gap-0.5 overflow-hidden rounded-full">
										{(["hecho", "pendiente", "vacio"] as EstadoGrupo[]).filter(e => n[e] > 0).map(e => (
											<span key={e} className={TONO[e]} style={{ flexGrow: n[e], flexBasis: 0 }} />
										))}
									</span>
									{total === 0 && <span className="sr-only">Sin unidades</span>}
								</li>
							);
						})}
					</ul>
				)}
			</Subseccion>
		</div>
	);
}

function Etapas({ unidades, abrirUnidad }: { unidades: LecturaProgreso["units"]; abrirUnidad(id: string): void }) {
	const atajo = useAtajoPaleta();
	if (!unidades.length) {
		return <p className="text-sm text-muted-foreground">Aún no hay unidades activas en este espacio. Confirma una en el plan o crea otra con {atajo}.</p>;
	}
	return (
		<ul className="space-y-4">
			{ETAPAS.map(e => {
				const suyas = unidades.filter(u => u.stage.kind === e.kind).sort((a, b) => a.title.localeCompare(b.title, "es"));
				if (!suyas.length) return null;
				return (
					<li key={e.kind} data-etapa={e.kind}>
						<div className="flex items-baseline gap-3">
							<span className="font-semibold">{e.titulo}</span>
							<span className="tabular-nums text-muted-foreground">{suyas.length}</span>
						</div>
						<p className="text-sm text-muted-foreground">{e.pista}</p>
						<ul className="mt-1.5 flex flex-wrap gap-1.5">
							{suyas.map(u => (
								<li key={u.unitId}>
									<a
										href={`/unidad/${encodeURIComponent(u.unitId)}`}
										onClick={(ev) => { ev.preventDefault(); abrirUnidad(u.unitId); }}
										title={u.stage.label}
										className="anillo-foco inline-flex items-center gap-1.5 rounded-md border border-border px-2 py-0.5 text-sm hover:bg-accent/60"
									>
										{u.title}
										{u.needsVerification && <span className="text-xs text-[var(--lh-warning)]">, pendiente de verificar</span>}
									</a>
								</li>
							))}
						</ul>
					</li>
				);
			})}
		</ul>
	);
}

/** El n de la calibración, dicho con su número: «4 intentos que cuentan como evidencia». */
const sobreIntentos = (n: number) => `${intentos(n)} ${n === 1 ? "que cuenta" : "que cuentan"} como evidencia`;

const REGLA_DE_LA_CALIBRACION =
	"Antes de cada intento declaras tu confianza. El Brier es la media de (confianza − resultado)², con resultado 1 si recuperaste completo y sin ayuda y 0 si no. " +
	"0 es una calibración perfecta; 0,25 es lo que se obtiene declarando siempre 50 %, como quien tira una moneda; por encima, tu confianza orienta peor que ese 50 % fijo.";

function Calibracion({ c }: { c: LecturaProgreso["calibration"] }) {
	if (!c) {
		return (
			<p className="text-sm text-muted-foreground">
				Sin evidencia. Aparece cuando haya intentos que cuenten como evidencia: tras un intervalo y sin exposición a la unidad en las 24 h previas.
			</p>
		);
	}
	return (
		<div>
			<p>{veredictoCalibracion(c)}</p>
			<dl className="mt-3 grid grid-cols-[auto_1fr_auto] items-center gap-x-3 gap-y-2 text-sm">
				{([["Confianza media", c.meanConfidence], ["Aciertos sin ayuda", c.successRate]] as const).map(([rotulo, valor]) => (
					<div key={rotulo} className="contents">
						<dt className="text-muted-foreground">{rotulo}</dt>
						<dd className="h-2 overflow-hidden rounded-full bg-muted" aria-hidden="true">
							<div className="h-full rounded-full bg-foreground/70" style={{ width: `${valor * 100}%` }} />
						</dd>
						<dd className="tabular-nums">{pct(valor)}</dd>
					</div>
				))}
			</dl>
			<p className="mt-2 text-sm text-muted-foreground" data-n-calibracion>{sobreIntentos(c.attempts)}</p>
			{/* El cálculo, plegado: el veredicto y las barras bastan para leer la calibración. */}
			<ComoSeCalcula regla={REGLA_DE_LA_CALIBRACION}>
				<p className="mt-2">
					<span>Brier {coma(c.brier)}</span>
					<span className="text-muted-foreground">{` en ${sobreIntentos(c.attempts)}.`}</span>
				</p>
			</ComoSeCalcula>
		</div>
	);
}

function Fallos({ fallos }: { fallos: LecturaProgreso["failures"] }) {
	const presentes = (Object.keys(FALLO) as TipoFallo[]).filter(f => fallos[f]).sort((a, b) => fallos[b]! - fallos[a]!);
	if (!presentes.length) return <p className="text-sm text-muted-foreground">Sin fallos registrados.</p>;
	const max = Math.max(...presentes.map(f => fallos[f]!));
	return (
		<ul className="grid grid-cols-[auto_1fr_auto] items-center gap-x-3 gap-y-2 text-sm">
			{presentes.map(f => (
				<li key={f} data-fallo={f} className="contents">
					<span>{FALLO[f]} <span className="text-muted-foreground">({PISTA_FALLO[f]})</span></span>
					<span className="h-2 overflow-hidden rounded-full bg-muted" aria-hidden="true">
						<span className="block h-full rounded-full bg-[var(--lh-warning)]" style={{ width: `${(fallos[f]! / max) * 100}%` }} />
					</span>
					<span className="tabular-nums">{fallos[f]}</span>
				</li>
			))}
		</ul>
	);
}

/** Lo hecho más reciente, del último día al primero, sin repetir lo mismo en el mismo día. */
export function recientes(a: LecturaAgenda, max = 6): { dia: string; hecho: HechoAgenda }[] {
	return [...a.dias].reverse().flatMap(d => d.hecho.map(hecho => ({ dia: d.dia, hecho }))).slice(0, max);
}
const QUE_HECHO: Record<HechoAgenda["tipo"], string> = {
	intento: "Intento de práctica", volcado: "Volcado inicial", "fuente-trabajada": "Fuente trabajada", "cierre-bloque": "Cierre de bloque", conversacion: "Conversación con el tutor",
};

function Recientes({ agenda, abrirUnidad, navegar }: { agenda: Carga<LecturaAgenda>; abrirUnidad(id: string): void; navegar(r: string): void }) {
	if (agenda === "cargando") return <p className="text-sm text-muted-foreground" role="status">Cargando…</p>;
	if (agenda === "fallo") return <p className="text-sm text-muted-foreground">No se pudo leer la actividad reciente.</p>;
	const lista = recientes(agenda);
	if (lista.length === 0) return <p className="text-sm text-muted-foreground">Nada en las dos últimas semanas.</p>;
	return (
		<ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card" data-testid="recientes">
			{lista.map(({ dia, hecho: h }, i) => {
				const ir = h.tipo === "conversacion" ? () => navegar(`/chat/${h.chatId}`) : () => abrirUnidad(h.unitId);
				const href = h.tipo === "conversacion" ? `/chat/${h.chatId}` : `/unidad/${encodeURIComponent(h.unitId)}`;
				const detalle = h.tipo === "intento" ? `${QUE_HECHO.intento}: ${TAREA[h.tarea].toLowerCase()}` : h.tipo === "cierre-bloque" && h.delta ? `${QUE_HECHO[h.tipo]} · Δ ${h.delta}` : QUE_HECHO[h.tipo];
				return <Fila key={`${dia}-${i}`} href={href} onClick={ir} titulo={h.titulo} detalle={detalle} derecha={dicho(dia, agenda.hoy)} />;
			})}
		</ul>
	);
}

export function ProgresoEstudio({ progreso, actividad, planes = "cargando", inicio = "cargando", agenda = "cargando", error, abrirUnidad, navegar = () => {} }: {
	/** null mientras carga. */
	progreso: LecturaProgreso | null;
	/** La actividad del año, de la lectura `ritmo`, o en qué está esa lectura. */
	actividad: Carga<LecturaRitmo["actividad"]>;
	planes?: Carga<LecturaPlanes>;
	inicio?: Carga<LecturaInicio>;
	/** Las dos últimas semanas de la lectura `agenda`, para lo hecho más reciente. */
	agenda?: Carga<LecturaAgenda>;
	error: string | null;
	abrirUnidad(id: string): void;
	navegar?(ruta: string): void;
}) {
	return (
		<div className="mx-auto w-full max-w-6xl px-8 pb-24 pt-4">
			<CabeceraPagina
				titulo="Progreso"
				descripcion="Dónde estás, qué has avanzado y qué necesita atención. Tus marcas en los planes, la evidencia de la práctica y la actividad se cuentan por separado: terminar una tarea no demuestra que sepas hacerlo."
			/>
			{error && <p role="alert" className="mt-4 text-sm text-destructive">{error}</p>}

			<div className="mt-8"><Resumen planes={planes} inicio={inicio} /></div>

			<div className="mt-12 grid gap-x-8 gap-y-12 lg:grid-cols-2">
				<Seccion id="ahora" titulo="Qué toca ahora" origen="calculado" nota="Los pasos que propone cada unidad y los repasos de hoy.">
					<QueToca inicio={inicio} abrirUnidad={abrirUnidad} />
				</Seccion>
				<Seccion id="planes" titulo="Planes" origen="tuyo" nota="Lo que has marcado como hecho. El ciclo de una unidad no marca su tema: eso lo decides tú.">
					<Planes planes={planes} navegar={navegar} />
				</Seccion>
			</div>

			<Seccion id="evidencia" className="mt-12" titulo="Evidencia" nota="Solo cuenta como evidencia un intento sin exposición a la unidad en las 24 h previas; el resto es práctica, útil pero sin alargar ningún intervalo. El historial de cada unidad está en su página.">
				{progreso === null ? (
					!error && <p className="text-sm text-muted-foreground" role="status">Cargando…</p>
				) : (
					<div className="grid gap-4 lg:grid-cols-2">
						<div className="lg:row-span-2"><Subseccion titulo="Unidades por etapa" origen="calculado"><Etapas unidades={progreso.units} abrirUnidad={abrirUnidad} /></Subseccion></div>
						<Subseccion titulo="Calibración" origen="calculado" nota="Cuánto se parece la confianza que declaras a lo que luego recuperas."><Calibracion c={progreso.calibration} /></Subseccion>
						<Subseccion titulo="Tipos de fallo" origen="tuyo" nota="Solo cuentan los que elegiste al valorar, en todos los intentos valorados, también los de práctica."><Fallos fallos={progreso.failures} /></Subseccion>
						<div className="text-sm text-muted-foreground lg:col-span-2">
							<p>La evidencia de cada registro de tu base está en Conocimiento.</p>
							<ul className="mt-1 flex flex-wrap gap-x-4">
								{(["capturado", "producido", "consolidado"] as const).map(p => {
									const ruta = `${RUTA_CONOCIMIENTO}?evidencia=${p}`;
									return <li key={p}><a href={ruta} onClick={e => { e.preventDefault(); navegar(ruta); }} className="anillo-foco rounded-sm text-foreground underline-offset-2 hover:underline">{p.charAt(0).toUpperCase() + p.slice(1)}</a></li>;
								})}
							</ul>
						</div>
					</div>
				)}
			</Seccion>

			<Seccion id="actividad" className="mt-12" titulo="Actividad" nota="Lo que has hecho, que no es lo mismo que lo que sabes. Un día cuenta si hiciste un intento, un volcado, trabajaste una fuente, cerraste un bloque o escribiste en una conversación del espacio.">
				<div className="grid gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
					<Subseccion titulo="Actividad del año" origen="calculado">
						{actividad === "cargando" ? <p className="text-sm text-muted-foreground">Cargando…</p>
							: actividad === "fallo" ? <p className="text-sm text-muted-foreground">No se pudo leer la actividad. Se volverá a intentar con el próximo cambio.</p>
							: <>
								{/* La frecuencia de la semana salió de Inicio (D6 del 16-dic-2026): aquí, y solo con datos que la hagan útil. */}
								{diasEstudiados(actividad) >= DIAS_PARA_LA_SEMANA && <p data-testid="esta-semana" className="mb-2 text-sm">Esta semana has estudiado {diasDeEstaSemana(actividad)} de 7 días.</p>}
								<GraficoActividad actividad={actividad} />
							</>}
					</Subseccion>
					<div>
						<div className="mb-3 flex items-center gap-2">
							<h3 className="text-base font-semibold tracking-tight">Lo último</h3>
							<Origen origen="calculado" />
						</div>
						<Recientes agenda={agenda} abrirUnidad={abrirUnidad} navegar={navegar} />
					</div>
				</div>
			</Seccion>
		</div>
	);
}

const mensaje = (e: unknown) => (e instanceof Error ? e.message : String(e));
const diaLocal = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** La página conectada: lee al entrar, al cambiar el espacio o cualquier dato de Estudio y al reconectar. Cada lectura
 * llega por su cuenta: si una falla, el resto se pinta igual. */
export function Progreso() {
	const router = useRouter();
	const [progreso, setProgreso] = useState<LecturaProgreso | null>(null);
	const [actividad, setActividad] = useState<Carga<LecturaRitmo["actividad"]>>("cargando");
	const [planes, setPlanes] = useState<Carga<LecturaPlanes>>("cargando");
	const [inicio, setInicio] = useState<Carga<LecturaInicio>>("cargando");
	const [agenda, setAgenda] = useState<Carga<LecturaAgenda>>("cargando");
	const [error, setError] = useState<string | null>(null);

	const ultima = useRef(0);
	const leer = useCallback(async () => {
		const esta = ++ultima.current;
		const si = <T,>(fijar: (v: Carga<T>) => void) => [(v: T) => { if (esta === ultima.current) fijar(v); }, () => { if (esta === ultima.current) fijar("fallo"); }] as const;
		void llamarEstudio<LecturaRitmo>("ritmo").then(r => r.actividad).then(...si(setActividad));
		void llamarEstudio<LecturaPlanes>("planes").then(...si(setPlanes));
		void llamarEstudio<LecturaInicio>("inicio").then(...si(setInicio));
		const hoy = new Date(), desde = new Date(hoy); desde.setDate(hoy.getDate() - 13);
		void llamarEstudio<LecturaAgenda>("agenda", { desde: diaLocal(desde), hasta: diaLocal(hoy) }).then(...si(setAgenda));
		try {
			const p = await llamarEstudio<LecturaProgreso>("progreso");
			if (esta !== ultima.current) return;
			setProgreso(p);
			setError(null);
		} catch (e) {
			if (esta === ultima.current) setError(mensaje(e));
		}
	}, []);
	useEffect(() => { void leer(); }, [leer]);
	useServerEvent("estudio-changed", () => { void leer(); });
	useServerResync(() => void leer());

	return (
		<div className="relative h-dvh overflow-y-auto font-prose">
			<BandaSuperior />
			<ProgresoEstudio
				progreso={progreso} actividad={actividad} planes={planes} inicio={inicio} agenda={agenda} error={error}
				abrirUnidad={(id) => router.push(`/unidad/${encodeURIComponent(id)}`)}
				navegar={(ruta) => router.push(ruta)}
			/>
		</div>
	);
}
