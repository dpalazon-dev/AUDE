"use client";

/**
 * La vista de `Explicacion` (ADR 0008, ticket 19): el tutor pide explicar algo con las propias palabras (`explain`,
 * `recall`). Un campo de texto, sin opciones ni «No lo sé»; `Enter` envía (`Shift+Enter` es un salto de línea, `⌘/Ctrl+Enter`
 * también envía), como el dock de siempre y como el campo libre de `Pregunta`. No se califica en el cliente: al enviar
 * se enseña la respuesta que el tutor comprometió antes de preguntar y la valoración es su siguiente respuesta.
 *
 * Una comprobación de fase teach llega plegada tras «Comprobar lo entendido», con «Razonar» (`R`) para pensar mientras
 * se lee; lo escrito ahí viaja como el razonamiento de la lectura. «Descartar» (`Esc`) descarta la pregunta. Resuelta,
 * se pliega a una línea que se despliega con el texto de David, la respuesta del tutor y su razonamiento.
 *
 * Es una vista pura: recibe el contenido ya resuelto y la función `enviar`; la implementación del catálogo
 * (`catalogo-nucleo.ts`) la conecta con el modelo de datos de la superficie.
 */

import { useCallback, useEffect, useRef, useState, type ComponentType } from "react";
import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { useOptionalInteractionLayers } from "@/components/interaction-layers";
import { composingQuestionKey } from "@/components/question-keys";
import { finishDictation, isDictationActive, joinDictation, useDictationTarget } from "@/components/dictation";
import { cn } from "@/lib/utils";
import { MAX_TEXTO_PREGUNTA, type BorradorDeSuperficie } from "@/src/core";
import { CampoDeRazonamiento, EnLinea, escDeCampo, FOCO, PreguntaPlegada, RazonamientoDeDavid, useTeclado, type Razon, type TeclaDePregunta } from "./pregunta-vista";

export type ResultadoExplicacion = {
	/** Lo que escribió David. */
	texto: string;
	/** La respuesta que el tutor comprometió antes de preguntar. */
	comprometida?: string;
	razonamiento?: string;
	/** Lo que pensó mientras leía (el campo de «Razonar» de la comprobación plegada). */
	lectura?: string;
	/** Quedó sin responder: línea neutra, sin la respuesta comprometida. */
	sinRespuesta?: boolean;
};

export interface ExplicacionVistaProps {
	etiqueta: string;
	enunciado: string;
	detalles?: string;
	estado: "pendiente" | "resuelta";
	resultado?: ResultadoExplicacion;
	/** Solo la pregunta que espera respuesta responde al teclado y al ratón; las demás se ven inertes. */
	activa: boolean;
	/** La acción ya salió y espera al servidor. */
	enviando: boolean;
	/** Una comprobación de fase teach llega plegada tras «Comprobar lo entendido»; no se vuelve a plegar. */
	plegada: boolean;
	abrir: () => void;
	/** Descarta la pregunta (el mismo efecto que el diálogo de abortar). */
	descartar?: () => void;
	/** Lo que David dejó escrito (texto, razonamiento) y dónde guardar lo que escribe. */
	borrador?: BorradorDeSuperficie;
	guardarBorrador?: (cambio: Partial<BorradorDeSuperficie>) => void;
	/** Dispara `responder` con el texto y el razonamiento de la lectura. */
	enviar: (opts: { texto: string; razonamiento?: string }) => void;
	/** El Markdown de la app (con KaTeX), el mismo de la prosa del tutor. */
	Md: ComponentType<{ markdown: string }>;
}

// ─── el teclado (lógica pura) ────────────────────────────────────────────────

export type EstadoDeTecladoExplicacion = Pick<ExplicacionVistaProps, "enviando" | "plegada"> & {
	/** Hay texto que enviar. */
	puedeEnviar: boolean;
};

export type AccionDeTecladoExplicacion = { tipo: "enviar" } | { tipo: "enfocar" } | { tipo: "descartar" };

/** Qué hace una tecla en una explicación pendiente y abierta. Nunca roba teclas a un campo de texto, a un atajo con
 *  modificador ni a un editor de método de entrada, ni actúa mientras la respuesta ya salió.
 *  - `Esc`: descarta (dentro de un campo, `Esc` es del campo).
 *  - `Enter` envía si hay texto y, si no, lleva el foco al campo. */
export function accionDeTeclaExplicacion(e: TeclaDePregunta, v: EstadoDeTecladoExplicacion): AccionDeTecladoExplicacion | undefined {
	if (e.defaultPrevented || e.repeat || e.altKey || e.metaKey || e.ctrlKey || composingQuestionKey(e) || e.escribiendo || v.enviando) return undefined;
	if (e.key === "Escape") return { tipo: "descartar" };
	if (e.key === "Enter") return v.puedeEnviar ? { tipo: "enviar" } : { tipo: "enfocar" };
	return undefined;
}

// ─── la vista ────────────────────────────────────────────────────────────────

export function ExplicacionVista(v: ExplicacionVistaProps) {
	const [razonando, setRazonando] = useState(!!v.borrador?.razonamiento);
	const [razonamiento, setRazonamiento] = useState(v.borrador?.razonamiento ?? "");
	const [enfocar, setEnfocar] = useState(false);
	// Lo que se dicta mientras la comprobación está plegada es lo que se piensa al leer: el campo lo reclama.
	const razonRef = useRef(v.borrador?.razonamiento ?? "");
	const guardarRef = useRef(v.guardarBorrador);
	guardarRef.current = v.guardarBorrador;
	const cambiar = useCallback((texto: string) => {
		razonRef.current = texto;
		setRazonamiento(texto);
		guardarRef.current?.({ razonamiento: texto });
	}, []);
	useDictationTarget(useCallback((t: string) => { setRazonando(true); cambiar(joinDictation(razonRef.current, t)); }, [cambiar]), v.plegada && v.activa);
	const razon: Razon = {
		razonando,
		razonamiento,
		enfocar,
		pedir: () => { setRazonando(true); setEnfocar(true); },
		soltar: () => setEnfocar(false),
		cambiar,
	};
	if (v.estado === "resuelta" && v.resultado) return <ExplicacionResuelta {...v} resultado={v.resultado} />;
	// La comprobación plegada es la misma línea que la de `Pregunta`, con su campo de «Razonar».
	if (v.plegada) return <PreguntaPlegada etiqueta={v.etiqueta} activa={v.activa} abrir={v.abrir} descartar={v.descartar} razon={razon} />;
	return <ExplicacionPendiente {...v} razon={razon} />;
}

function ExplicacionPendiente(v: ExplicacionVistaProps & { razon: Razon }) {
	const raiz = useRef<HTMLDivElement>(null);
	const campo = useRef<HTMLTextAreaElement>(null);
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
	// Un solo envío en vuelo: un Enter repetido o uno durante el dictado no encola otro. Se libera si el envío se rechaza.
	const enVuelo = useRef(false);
	useEffect(() => {
		if (!v.enviando) enVuelo.current = false;
	}, [v.enviando]);
	// Pendiente y abierta, el campo recibe lo que se dicta.
	useDictationTarget(useCallback((t: string) => cambiarTexto(joinDictation(textoRef.current, t)), [cambiarTexto]), v.activa);

	const bloqueada = !v.activa || v.enviando;
	const largo = texto.trim().length;
	const demasiado = largo > MAX_TEXTO_PREGUNTA;
	const puedeEnviar = largo > 0 && !demasiado;
	const { razonando, razonamiento } = v.razon;

	// El campo nace enfocado cuando la pregunta espera respuesta, sin robar el foco a otro campo ni desplazar el hilo.
	useEffect(() => {
		if (v.activa && !document.activeElement?.closest?.("input, textarea, [contenteditable]")) campo.current?.focus({ preventScroll: true });
	}, [v.activa]);

	const enviar = () => {
		if (v.enviando || enVuelo.current) return;
		enVuelo.current = true;
		const hacerlo = () => {
			const t = textoRef.current.trim();
			if (t === "" || t.length > MAX_TEXTO_PREGUNTA) {
				enVuelo.current = false;
				return;
			}
			v.enviar({ texto: t, razonamiento });
		};
		// Un dictado en marcha termina primero: lo último que se dijo no se pierde.
		if (isDictationActive()) void finishDictation().then(hacerlo);
		else hacerlo();
	};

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
			<div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{v.etiqueta}</div>
			<div className="font-medium">
				<v.Md markdown={v.enunciado} />
			</div>
			{v.detalles && (
				<div className="text-sm text-muted-foreground">
					<v.Md markdown={v.detalles} />
				</div>
			)}
			<textarea
				ref={campo}
				value={texto}
				disabled={bloqueada}
				rows={3}
				placeholder="Explícalo con tus palabras…"
				aria-label="Tu explicación"
				onChange={(e) => cambiarTexto(e.target.value)}
				onKeyDown={(e) => {
					if (e.key === "Escape") return escDeCampo(e, controller);
					if (e.key !== "Enter" || composingQuestionKey(e) || (e.shiftKey && !e.metaKey && !e.ctrlKey)) return;
					e.preventDefault();
					if (puedeEnviar) enviar();
				}}
				className={cn("field-sizing-content max-h-72 min-h-20 w-full resize-none rounded-md border border-border/70 bg-transparent px-2 py-1.5 text-sm placeholder:text-muted-foreground", FOCO)}
			/>
			{v.activa && (
				<p className="text-xs text-muted-foreground" data-pista="">
					Enter envía · Shift+Enter salto de línea
					{largo > MAX_TEXTO_PREGUNTA * 0.9 && (
						<span role={demasiado ? "alert" : undefined} className={cn("ml-3", demasiado && "text-error")}>
							{largo}/{MAX_TEXTO_PREGUNTA}{demasiado ? ": demasiado largo, acórtalo para enviar" : ""}
						</span>
					)}
				</p>
			)}
			{v.activa && (
				<div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
					<Button variant="link" size="sm" className="h-auto px-0" disabled={v.enviando || !puedeEnviar} onClick={enviar}>
						{v.enviando ? "Enviando…" : "Enviar"} <Kbd>Enter</Kbd>
					</Button>
					{v.descartar && (
						<Button variant="link" size="sm" className="h-auto px-0 text-muted-foreground" disabled={v.enviando} onClick={v.descartar}>
							Descartar <Kbd>Esc</Kbd>
						</Button>
					)}
				</div>
			)}
			{razonando && (
				// Lo que se pensó al leer, ya abierta la comprobación: sigue ahí y viaja con la respuesta. `Enter` vuelve a la respuesta.
				<CampoDeRazonamiento
					razon={v.razon}
					bloqueada={bloqueada}
					placeholder="Lo que se te ocurra mientras lees."
					alEnter={() => campo.current?.focus({ preventScroll: true })}
					alEscape={(e) => escDeCampo(e, controller)}
				/>
			)}
		</div>
	);
}

function ExplicacionResuelta(v: ExplicacionVistaProps & { resultado: ResultadoExplicacion }) {
	const r = v.resultado;
	return (
		<Collapsible data-estado="resuelta">
			<CollapsibleTrigger className={cn("group flex w-full items-baseline gap-1.5 rounded-sm text-left text-sm", FOCO)}>
				<span className="shrink-0 text-muted-foreground">{v.etiqueta} ·</span>
				{r.sinRespuesta ? (
					<span className="shrink-0 text-muted-foreground">sin respuesta</span>
				) : (
					// Sin veredicto: la valoración es la siguiente respuesta del tutor.
					<EnLinea Md={v.Md} md={`respondiste «${r.texto}»`} className="text-foreground" />
				)}
			</CollapsibleTrigger>
			<CollapsibleContent>
				<DetalleDeExplicacion {...v} resultado={r} />
			</CollapsibleContent>
		</Collapsible>
	);
}

/** Lo que se ve al desplegar: el enunciado, lo que escribió David, la respuesta del tutor y su razonamiento. */
export function DetalleDeExplicacion(v: ExplicacionVistaProps & { resultado: ResultadoExplicacion }) {
	const r = v.resultado;
	const titulo = "text-xs font-medium uppercase tracking-wide text-muted-foreground";
	return (
		<>
			<div className="flex flex-col gap-2 pt-2 text-sm">
				<v.Md markdown={v.enunciado} />
				{!r.sinRespuesta && (
					<div data-tu-respuesta="">
						<div className={titulo}>Tu respuesta</div>
						<v.Md markdown={r.texto} />
					</div>
				)}
				{r.comprometida && (
					<div data-respuesta-del-tutor="">
						<div className={titulo}>Respuesta del tutor</div>
						<div className="text-muted-foreground">
							<v.Md markdown={r.comprometida} />
						</div>
					</div>
				)}
			</div>
			<RazonamientoDeDavid resultado={r} />
		</>
	);
}
