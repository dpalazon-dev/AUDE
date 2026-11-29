"use client";

/**
 * La vista de `Pregunta` en modo comprobar (variante C, validada con el prototipo): lista numerada sin cajas,
 * `1`–`9` eligen, `Enter` comprueba, `0` es «No lo sé», y las acciones son enlaces de texto con su tecla.
 * Resuelta, se pliega a una línea («Comprobación · Correcta: elegiste «…»») que se despliega con ✓/✗ y la
 * explicación. Solo dos estados: pendiente y resuelta.
 *
 * Es una vista pura: recibe el contenido ya resuelto y las funciones `alternar` y `enviar`; la implementación del
 * catálogo (`catalogo-nucleo.ts`) la conecta con el modelo de datos de la superficie.
 */

import { useEffect, useRef, type ComponentType } from "react";
import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import { GlyphMark } from "@/components/ui/glyph-mark";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { useOptionalInteractionLayers } from "@/components/interaction-layers";
import { isInteractionScopeEligible } from "@/components/interaction-scope";
import { composingQuestionKey } from "@/components/question-keys";
import { cn } from "@/lib/utils";

/** Lo que lleva una pregunta resuelta. En sondeo no hay `correctas`, `correcta` ni `explicacion`: la solución no
 *  viaja en la superficie y la línea no dice veredicto. */
export type ResultadoPregunta = {
	elegidas: string[];
	correctas?: string[];
	correcta?: boolean;
	noLoSe: boolean;
	explicacion?: string;
};

export interface PreguntaVistaProps {
	/** `sondear` mide sin enseñar: la resuelta dice solo lo elegido, sin veredicto ni solución. */
	modo: "comprobar" | "sondear";
	etiqueta: string;
	enunciado: string;
	detalles?: string;
	opciones: { label: string; value: string }[];
	multiple: boolean;
	estado: "pendiente" | "resuelta";
	resultado?: ResultadoPregunta;
	seleccion: string[];
	/** Solo la pregunta que espera respuesta responde al teclado y al ratón; las demás se ven inertes. */
	activa: boolean;
	/** La acción ya salió y espera al servidor. */
	enviando: boolean;
	alternar: (value: string) => void;
	/** Fija la selección (o «No lo sé») y dispara `responder`. */
	enviar: (opts?: { noLoSe?: boolean }) => void;
	/** El Markdown de la app (con KaTeX), el mismo de la prosa del tutor. */
	Md: ComponentType<{ markdown: string }>;
}

function veredicto(r: ResultadoPregunta): { texto: string; tono: "ok" | "mal" | "neutro" } {
	if (r.noLoSe) return { texto: "No lo sabías", tono: "neutro" };
	return r.correcta ? { texto: "Correcta", tono: "ok" } : { texto: "Incorrecta", tono: "mal" };
}
const tonoTexto = { ok: "text-success", mal: "text-error", neutro: "text-muted-foreground" } as const;

const FOCO = "outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50";

/** Markdown en una sola línea (con KaTeX), recortado con puntos suspensivos; desplegada, se parte. */
function EnLinea({ Md, md, className }: { Md: PreguntaVistaProps["Md"]; md: string; className?: string }) {
	return (
		<span
			className={cn(
				"min-w-0 flex-1 truncate group-data-[state=open]:whitespace-normal [&_p]:inline [&_p]:m-0 [&>*]:inline [&_.lh-prose]:text-sm! [&_.lh-prose]:leading-normal!",
				className,
			)}
		>
			<Md markdown={md} />
		</span>
	);
}

export type TeclaDePregunta = {
	key: string;
	repeat: boolean;
	altKey: boolean;
	metaKey: boolean;
	ctrlKey: boolean;
	defaultPrevented: boolean;
	isComposing?: boolean;
	keyCode?: number;
	/** El foco está en un campo donde las teclas son texto. */
	escribiendo: boolean;
};

export type AccionDeTeclado = { tipo: "alternar"; value: string } | { tipo: "noLoSe" } | { tipo: "enviar" };

/** Qué hace una tecla en una pregunta pendiente (lógica pura). `1`–`9` eligen, `0` es «No lo sé» y `Enter`
 *  comprueba si hay selección. Nunca roba teclas a un campo de texto, a un atajo con modificador ni a un editor de
 *  método de entrada, ni actúa mientras la respuesta ya salió. */
export function accionDeTecla(
	e: TeclaDePregunta,
	v: Pick<PreguntaVistaProps, "opciones" | "seleccion" | "enviando">,
): AccionDeTeclado | undefined {
	if (e.defaultPrevented || e.repeat || e.altKey || e.metaKey || e.ctrlKey || composingQuestionKey(e) || e.escribiendo || v.enviando) return undefined;
	const n = e.key.length === 1 ? Number(e.key) : Number.NaN;
	if (Number.isInteger(n) && n >= 1 && n <= Math.min(9, v.opciones.length)) return { tipo: "alternar", value: v.opciones[n - 1]!.value };
	if (e.key === "0") return { tipo: "noLoSe" };
	if (e.key === "Enter" && v.seleccion.length > 0) return { tipo: "enviar" };
	return undefined;
}

/** El teclado de una pregunta pendiente y activa; además respeta lo que esté en primer plano (diálogos, menús). */
function useTeclado(
	raiz: React.RefObject<HTMLElement | null>,
	activo: boolean,
	vista: Pick<PreguntaVistaProps, "opciones" | "seleccion" | "enviando" | "alternar" | "enviar">,
) {
	const controller = useOptionalInteractionLayers();
	const vistaRef = useRef(vista);
	vistaRef.current = vista;
	useEffect(() => {
		if (!activo) return;
		const onKey = (e: KeyboardEvent) => {
			const t = e.target as HTMLElement | null;
			const v = vistaRef.current;
			const accion = accionDeTecla(
				{
					key: e.key, repeat: e.repeat, altKey: e.altKey, metaKey: e.metaKey, ctrlKey: e.ctrlKey,
					defaultPrevented: e.defaultPrevented, isComposing: e.isComposing, keyCode: e.keyCode,
					escribiendo: !!t?.closest("input, textarea, select, [contenteditable]"),
				},
				v,
			);
			if (!accion || !isInteractionScopeEligible(raiz.current, controller)) return;
			e.preventDefault();
			if (accion.tipo === "alternar") v.alternar(accion.value);
			else if (accion.tipo === "noLoSe") v.enviar({ noLoSe: true });
			else v.enviar();
		};
		document.addEventListener("keydown", onKey);
		return () => document.removeEventListener("keydown", onKey);
	}, [activo, controller, raiz]);
}

export function PreguntaVista(v: PreguntaVistaProps) {
	const raiz = useRef<HTMLDivElement>(null);
	useTeclado(raiz, v.estado === "pendiente" && v.activa, v);

	if (v.estado === "resuelta" && v.resultado) return <PreguntaResuelta {...v} resultado={v.resultado} />;

	const bloqueada = !v.activa || v.enviando;
	return (
		<div ref={raiz} className="flex flex-col gap-2" data-estado="pendiente">
			<div className="font-medium">
				<v.Md markdown={v.enunciado} />
			</div>
			{v.detalles && (
				<div className="text-sm text-muted-foreground">
					<v.Md markdown={v.detalles} />
				</div>
			)}
			<ol className="flex flex-col">
				{v.opciones.map((o, i) => {
					const on = v.seleccion.includes(o.value);
					return (
						<li key={o.value}>
							<button
								type="button"
								aria-pressed={on}
								disabled={bloqueada}
								onClick={() => v.alternar(o.value)}
								className={cn(
									"flex w-full items-start gap-3 rounded-md px-2 py-1.5 text-left text-sm",
									FOCO,
									on ? "bg-accent font-medium" : "hover:bg-accent",
								)}
							>
								{i < 9 ? <Kbd className={cn("mt-0.5", on && "bg-ring text-background")}>{i + 1}</Kbd> : <span aria-hidden className="mt-0.5 min-w-5" />}
								<v.Md markdown={o.label} />
							</button>
						</li>
					);
				})}
			</ol>
			{v.activa && (
				<div className="flex items-center gap-4 pl-2 text-sm">
					<Button variant="link" size="sm" className="h-auto px-0" disabled={v.enviando || v.seleccion.length === 0} onClick={() => v.enviar()}>
						{v.enviando ? "Comprobando…" : "Comprobar"} <Kbd>Enter</Kbd>
					</Button>
					<Button variant="link" size="sm" className="h-auto px-0 text-muted-foreground" disabled={v.enviando} onClick={() => v.enviar({ noLoSe: true })}>
						No lo sé <Kbd>0</Kbd>
					</Button>
				</div>
			)}
		</div>
	);
}

function PreguntaResuelta(v: PreguntaVistaProps & { resultado: ResultadoPregunta }) {
	const r = v.resultado;
	const sondeo = v.modo === "sondear";
	const ver = veredicto(r);
	const elegidas = v.opciones.filter((o) => r.elegidas.includes(o.value)).map((o) => o.label);
	const eleccion = `elegiste «${elegidas.join("», «")}»`;
	return (
		<Collapsible data-estado="resuelta">
			<CollapsibleTrigger className={cn("group flex w-full items-baseline gap-1.5 rounded-sm text-left text-sm", FOCO)}>
				<span className="shrink-0 text-muted-foreground">{v.etiqueta} ·</span>
				{sondeo ? (
					// Sondeo: solo lo elegido, sin veredicto ni marca de acierto.
					elegidas.length > 0 ? (
						<EnLinea Md={v.Md} md={eleccion} className="text-foreground" />
					) : (
						<span className="shrink-0 text-muted-foreground">No lo sabías</span>
					)
				) : (
					<>
						<span className={cn("shrink-0 font-medium", tonoTexto[ver.tono])}>
							{ver.texto}
							{elegidas.length > 0 ? ":" : ""}
						</span>
						{elegidas.length > 0 && <EnLinea Md={v.Md} md={eleccion} className="text-muted-foreground" />}
					</>
				)}
			</CollapsibleTrigger>
			<CollapsibleContent>
				<DetalleDePregunta {...v} resultado={r} />
			</CollapsibleContent>
		</Collapsible>
	);
}

/** Lo que se ve al desplegar una pregunta resuelta: el enunciado, las opciones con ✓/✗ y la explicación. En sondeo,
 *  el enunciado y las opciones con lo elegido señalado, sin ✓/✗ ni explicación. */
export function DetalleDePregunta(v: PreguntaVistaProps & { resultado: ResultadoPregunta }) {
	const r = v.resultado;
	if (v.modo === "sondear") {
		return (
			<div className="flex flex-col gap-2 pt-2 text-sm">
				<v.Md markdown={v.enunciado} />
				<ul className="flex flex-col gap-1">
					{v.opciones.map((o) => {
						const elegida = r.elegidas.includes(o.value);
						return (
							<li key={o.value} className={cn("flex items-start gap-2", !elegida && "text-muted-foreground")} data-elegida={elegida ? "" : undefined}>
								<span aria-hidden className="mt-1 flex w-3.5 shrink-0 justify-center">{elegida ? "•" : ""}</span>
								<v.Md markdown={o.label} />
							</li>
						);
					})}
				</ul>
			</div>
		);
	}
	const correctas = r.correctas ?? [];
	return (
		<div className="flex flex-col gap-2 pt-2 text-sm">
			<v.Md markdown={v.enunciado} />
			<ul className="flex flex-col gap-1">
				{v.opciones.map((o) => {
					const elegida = r.elegidas.includes(o.value);
					const buena = correctas.includes(o.value);
					return (
						<li key={o.value} className={cn("flex items-start gap-2", !elegida && !buena && "text-muted-foreground")}>
							<span className={cn("mt-1 flex w-3.5 shrink-0", buena ? "text-success" : "text-error")} data-marca={buena ? "acierto" : elegida ? "fallo" : undefined}>
								{(buena || elegida) && <GlyphMark kind={buena ? "check" : "x"} className="size-3.5" />}
							</span>
							<v.Md markdown={o.label} />
						</li>
					);
				})}
			</ul>
			{r.explicacion && (
				<div className="text-muted-foreground">
					<v.Md markdown={r.explicacion} />
				</div>
			)}
		</div>
	);
}
