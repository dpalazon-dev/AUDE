"use client";

/**
 * La vista de `Problema` (ADR 0008, ticket 20): el problema de una sesión de práctica (`problem`). Pendiente, el
 * enunciado y un campo para el razonamiento de quien estudia (con «Dibujar», que adjunta un PNG al intento); `Enter` envía
 * (`Shift+Enter` es un salto de línea, `⌘/Ctrl+Enter` también envía), como el dock de siempre. Un problema recibe
 * varios intentos y cada uno abre un turno con el tutor: la superficie no se cierra al enviar (el campo se vacía y
 * sigue ahí) y no enseña nunca la solución; esa llega en la traza de `conclude`. «Descartar» (`Esc`) abandona el problema.
 *
 * Resuelto, se pliega a una línea «Problema · <resultado>» que despliega el enunciado y los intentos.
 *
 * Es una vista pura: recibe el contenido ya resuelto y la función `enviar`; la implementación del catálogo
 * (`catalogo-nucleo.ts`) la conecta con el modelo de datos de la superficie.
 */

import { useCallback, useEffect, useRef, useState, type ComponentType } from "react";
import { Button } from "@/components/ui/button";
import { PathInput } from "@/components/path-input";
import { Kbd } from "@/components/ui/kbd";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { useOptionalInteractionLayers } from "@/components/interaction-layers";
import { composingQuestionKey } from "@/components/question-keys";
import { finishDictation, isDictationActive, joinDictation, useDictationTarget } from "@/components/dictation";
import { BotonDibujar, PanelDibujo } from "@/components/dibujar/lienzo";
import type { Dibujo } from "@/components/dibujar/use-dibujo";
import { cn } from "@/lib/utils";
import { MAX_TEXTO_PREGUNTA, type BorradorDeSuperficie } from "@/src/core";
import { accionDeTeclaExplicacion } from "./explicacion-vista";
import { AvisoDeLongitud, escDeCampo, FOCO, useTeclado } from "./pregunta-vista";

export type ResultadoProblema = {
	/** El resultado de `conclude`: solved, solvedWithHints, movedOn, surrendered o dismissed. */
	resultado: string;
	intentos: { texto: string; imagenes?: number }[];
};

export interface ProblemaVistaProps {
	enunciado: string;
	estado: "pendiente" | "resuelta";
	resultado?: ResultadoProblema;
	/** Por qué ahora no se puede enviar (compactación, un turno ajeno en marcha): «Enviar» se deshabilita y lo dice. */
	bloqueo?: string;
	/** El problema espera intentos (es el activo): responde al teclado y al ratón. */
	activa: boolean;
	/** Un intento ya salió y su turno sigue en marcha: no se envía otro hasta que termine. */
	enviando: boolean;
	/** Cuántos intentos ha aceptado ya el servidor: el campo se vacía al subir. */
	envios: number;
	/** Abandona el problema (el mismo efecto que el diálogo de abortar). */
	descartar?: () => void;
	/** Lo que quien estudia dejó escrito y dónde guardar lo que escribe. */
	borrador?: BorradorDeSuperficie;
	guardarBorrador?: (cambio: Partial<BorradorDeSuperficie>) => void;
	/** El lienzo «Dibujar»: su PNG viaja como imagen del intento. */
	dibujo?: Dibujo;
	/** Dispara `intentar` con el texto del campo (el dibujo lo adjunta quien entrega la acción). */
	enviar: (opts: { texto: string }) => void;
	/** El Markdown de la app (con KaTeX), el mismo de la prosa del tutor. */
	Md: ComponentType<{ markdown: string }>;
}

const RESULTADOS: Record<string, string> = {
	solved: "resuelto",
	solvedWithHints: "resuelto con pistas",
	movedOn: "seguiste adelante",
	surrendered: "te rendiste",
	dismissed: "descartado",
};

/** El resultado de un problema como se lee en su línea; uno desconocido se enseña tal cual. */
export const resultadoDeProblema = (resultado: string) => RESULTADOS[resultado] ?? (resultado || "concluido");

export function ProblemaVista(v: ProblemaVistaProps) {
	// Una resuelta guardada sin resultado (malformada) se lee como concluida, no como un campo inerte.
	if (v.estado === "resuelta") return <ProblemaResuelto {...v} resultado={v.resultado ?? { resultado: "", intentos: [] }} />;
	return <ProblemaPendiente {...v} />;
}

function ProblemaPendiente(v: ProblemaVistaProps) {
	const raiz = useRef<HTMLDivElement>(null);
	const campo = useRef<HTMLDivElement>(null);
	const controller = useOptionalInteractionLayers();
	const [texto, setTexto] = useState(v.borrador?.texto ?? "");
	// El texto vive también en una referencia: un envío que espera a que termine el dictado lee el último.
	const textoRef = useRef(v.borrador?.texto ?? "");
	const guardarRef = useRef(v.guardarBorrador);
	guardarRef.current = v.guardarBorrador;
	const cambiarTexto = useCallback((t: string) => {
		textoRef.current = t;
		setTexto(t);
		guardarRef.current?.({ texto: t });
	}, []);
	// Un solo envío en vuelo: un Enter repetido o uno durante el dictado no encola otro. Se libera cuando el turno acaba o el envío se rechaza.
	const enVuelo = useRef(false);
	useEffect(() => {
		if (!v.enviando) enVuelo.current = false;
	}, [v.enviando]);
	// Lo enviado se borra solo cuando el servidor lo acepta, y solo si no se ha escrito nada más: un envío rechazado lo conserva.
	const enviado = useRef<string | null>(null);
	const enviosVistos = useRef(v.envios);
	useEffect(() => {
		if (v.envios === enviosVistos.current) return;
		enviosVistos.current = v.envios;
		if (enviado.current !== null && textoRef.current.trim() === enviado.current) cambiarTexto("");
		enviado.current = null;
	}, [v.envios, cambiarTexto]);
	useDictationTarget(useCallback((t: string) => cambiarTexto(joinDictation(textoRef.current, t)), [cambiarTexto]), v.activa);

	const largo = texto.trim().length;
	const demasiado = largo > MAX_TEXTO_PREGUNTA;
	const conDibujo = !!v.dibujo?.tiene;
	const puedeEnviar = (largo > 0 || conDibujo) && !demasiado && !v.bloqueo;
	const bloqueada = !v.activa;

	// El campo nace enfocado, sin robar el foco a otro campo ni desplazar el hilo.
	useEffect(() => {
		if (v.activa && !document.activeElement?.closest?.("input, textarea, [contenteditable]")) campo.current?.focus({ preventScroll: true });
	}, [v.activa]);

	const enviar = () => {
		if (!v.activa || v.enviando || enVuelo.current) return;
		enVuelo.current = true;
		const hacerlo = () => {
			const t = textoRef.current.trim();
			if ((t === "" && !v.dibujo?.tieneAhora()) || t.length > MAX_TEXTO_PREGUNTA) {
				enVuelo.current = false;
				return;
			}
			enviado.current = t;
			v.enviar({ texto: t });
		};
		// Un dictado en marcha termina primero: lo último que se dijo no se pierde.
		if (isDictationActive()) void finishDictation().then(hacerlo);
		else hacerlo();
	};

	// `Enter` desde cualquier sitio envía (con el dictado el campo casi nunca tiene el foco) o, sin nada que enviar, lleva el foco al campo.
	useTeclado(
		raiz,
		v.activa,
		() => ({ enviando: v.enviando, plegada: false, puedeEnviar }),
		accionDeTeclaExplicacion,
		(a) => {
			if (a.tipo === "enviar") enviar();
			else if (a.tipo === "enfocar") campo.current?.focus({ preventScroll: true });
			else if (a.tipo === "descartar") v.descartar?.();
		},
	);

	return (
		<div ref={raiz} className="flex flex-col gap-2" data-estado="pendiente">
			<div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Problema</div>
			<div className="font-medium">
				<v.Md markdown={v.enunciado} />
			</div>
			{v.dibujo?.abierto && <PanelDibujo dibujo={v.dibujo} />}
			<PathInput
				ref={campo}
				value={texto}
				inert={bloqueada || undefined}
				placeholder="Trabaja aquí, piensa en voz alta."
				aria-label="Tu razonamiento"
				onValueChange={cambiarTexto}
				onKeyDown={(e) => {
					if (e.key === "Escape") return escDeCampo(e, controller);
					if (e.key !== "Enter" || composingQuestionKey(e) || (e.shiftKey && !e.metaKey && !e.ctrlKey)) return;
					e.preventDefault();
					if (puedeEnviar) enviar();
				}}
				className={cn("max-h-72 min-h-20 rounded-md border border-border/70 bg-transparent px-2 py-1.5 text-sm", FOCO)}
			/>
			<p className="text-xs text-muted-foreground" data-pista="">
				{v.bloqueo ?? "Enter envía · Shift+Enter salto de línea"}
				<span className="ml-3"><AvisoDeLongitud largo={largo} /></span>
			</p>
			<div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
				<Button variant="link" size="sm" className="h-auto px-0" disabled={v.enviando || !v.activa || !puedeEnviar} onClick={enviar}>
					{v.enviando ? "Enviando…" : "Enviar"} <Kbd>Enter</Kbd>
				</Button>
				{v.descartar && (
					<Button variant="link" size="sm" className="h-auto px-0 text-muted-foreground" onClick={v.descartar}>
						Descartar <Kbd>Esc</Kbd>
					</Button>
				)}
				{v.dibujo && <BotonDibujar dibujo={v.dibujo} className="size-8" />}
			</div>
		</div>
	);
}

function ProblemaResuelto(v: ProblemaVistaProps & { resultado: ResultadoProblema }) {
	return (
		<Collapsible data-estado="resuelta">
			<CollapsibleTrigger className={cn("group flex w-full items-baseline gap-1.5 rounded-sm text-left text-sm", FOCO)}>
				<span className="shrink-0 text-muted-foreground">Problema ·</span>
				<span className="text-foreground">{resultadoDeProblema(v.resultado.resultado)}</span>
			</CollapsibleTrigger>
			<CollapsibleContent>
				<DetalleDeProblema {...v} />
			</CollapsibleContent>
		</Collapsible>
	);
}

/** Lo que se ve al desplegar: el enunciado y los intentos de quien estudia (con cuántos dibujos llevó cada uno). */
export function DetalleDeProblema(v: Pick<ProblemaVistaProps, "enunciado" | "Md"> & { resultado: ResultadoProblema }) {
	const intentos = v.resultado.intentos;
	const titulo = "text-xs font-medium uppercase tracking-wide text-muted-foreground";
	return (
		<div className="flex flex-col gap-2 pt-2 text-sm">
			<v.Md markdown={v.enunciado} />
			{intentos.length > 0 && (
				<div data-intentos="" className="flex flex-col gap-2">
					<div className={titulo}>{intentos.length === 1 ? "Tu intento" : "Tus intentos"}</div>
					{intentos.map((intento, i) => (
						<div key={i} data-intento="" className="text-muted-foreground">
							{intento.texto !== "" && <v.Md markdown={intento.texto} />}
							{!!intento.imagenes && <p className="text-xs">{intento.imagenes === 1 ? "Con un dibujo" : `Con ${intento.imagenes} dibujos`}</p>}
						</div>
					))}
				</div>
			)}
		</div>
	);
}
