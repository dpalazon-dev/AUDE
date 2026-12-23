"use client";

/**
 * La vista de `Pregunta` (variante C, validada con el prototipo): lista numerada sin cajas, `1`–`9` eligen y las
 * acciones son enlaces de texto con su tecla. Tres modos:
 *
 * - comprobar (`quiz`) y sondear (`probe`): `Enter` congela la elección y pide la seguridad («¿Qué seguridad
 *   tienes?», `1`–`6` fijan y envían a la vez); `0` es «No lo sé» y envía sin seguridad. En sondeo la resuelta dice
 *   solo lo elegido, sin veredicto ni solución.
 * - preguntar (`ask_user_question`): sin seguridad ni «No lo sé»; «Otra…» es la última fila (con campo en línea) y,
 *   sin opciones, solo hay un campo de texto. Elegir una opción la envía si la pregunta es de una sola respuesta y no
 *   hay razonamiento ni respuesta propia a medias; si no, `Enter` envía.
 *
 * Además, «Razonar» (`R`) despliega el campo de razonamiento, «Descartar» (`Esc`) descarta la pregunta, y una
 * comprobación de fase teach llega plegada tras «Comprobar lo entendido». Resuelta, se pliega a una línea que se
 * despliega. Solo dos estados: pendiente y resuelta.
 *
 * Es una vista pura: recibe el contenido ya resuelto y las funciones `fijarSeleccion` y `enviar`; la implementación
 * del catálogo (`catalogo-nucleo.ts`) la conecta con el modelo de datos de la superficie.
 */

import { useEffect, useRef, useState, type ComponentType } from "react";
import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import { GlyphMark } from "@/components/ui/glyph-mark";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { useOptionalInteractionLayers } from "@/components/interaction-layers";
import { isInteractionScopeEligible } from "@/components/interaction-scope";
import { composingQuestionKey } from "@/components/question-keys";
import { cn } from "@/lib/utils";
import { CONFIDENCE_STOPS, MAX_TEXTO_PREGUNTA, type BorradorDeSuperficie } from "@/src/core";
import { isDictationActive } from "@/components/dictation";
import { PathInput } from "@/components/path-input";

export type ResultadoPregunta = {
	elegidas: string[];
	correctas?: string[];
	correcta?: boolean;
	noLoSe: boolean;
	explicacion?: string;
	/** El razonamiento de quien estudia (sobre la pregunta y mientras leía): se ve al desplegar. */
	razonamiento?: string;
	lectura?: string;
	/** Quedó sin responder: línea neutra, sin veredicto. */
	sinRespuesta?: boolean;
	/** ask: el texto de «Otra…». */
	otra?: string;
	/** ask sin opciones: la respuesta escrita. */
	texto?: string;
};

export type OpcionDePregunta = { label: string; value: string; descripcion?: string };

export interface PreguntaVistaProps {
	/** Por qué ahora no se puede enviar (compactación): el envío se deshabilita y lo dice. */
	bloqueo?: string;
	/** `sondear` mide sin enseñar y `preguntar` no tiene respuesta correcta: la resuelta dice solo lo elegido. */
	modo: "comprobar" | "sondear" | "preguntar";
	etiqueta: string;
	enunciado: string;
	detalles?: string;
	opciones: OpcionDePregunta[];
	multiple: boolean;
	estado: "pendiente" | "resuelta";
	resultado?: ResultadoPregunta;
	seleccion: string[];
	/** Solo la pregunta que espera respuesta responde al teclado y al ratón; las demás se ven inertes. */
	activa: boolean;
	/** La acción ya salió y espera al servidor. */
	enviando: boolean;
	/** Una comprobación de fase teach llega plegada tras «Comprobar lo entendido»; no se vuelve a plegar. */
	plegada: boolean;
	abrir: () => void;
	/** Descarta la pregunta (el mismo efecto que el diálogo de abortar). */
	descartar?: () => void;
	/** Lo que quien estudia dejó escrito (razonamiento, «Otra…») y dónde guardar lo que escribe. */
	borrador?: BorradorDeSuperficie;
	guardarBorrador?: (cambio: Partial<BorradorDeSuperficie>) => void;
	fijarSeleccion: (values: string[]) => void;
	/** Dispara `responder` con lo que se pasa (más la selección, que ya está en el modelo de datos). */
	enviar: (opts?: { noLoSe?: boolean; confianza?: number; razonamiento?: string; otra?: string }) => void;
	/** El Markdown de la app (con KaTeX), el mismo de la prosa del tutor. */
	Md: ComponentType<{ markdown: string }>;
}

export const FOCO = "outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background";

function veredicto(r: ResultadoPregunta): { texto: string; tono: "ok" | "mal" | "neutro" } {
	if (r.noLoSe) return { texto: "No lo sabías", tono: "neutro" };
	return r.correcta ? { texto: "Correcta", tono: "ok" } : { texto: "Incorrecta", tono: "mal" };
}
const tonoTexto = { ok: "text-success", mal: "text-error", neutro: "text-muted-foreground" } as const;

/** Markdown en una sola línea (con KaTeX), recortado con puntos suspensivos; desplegada, se parte. */
export function EnLinea({ Md, md, className }: { Md: PreguntaVistaProps["Md"]; md: string; className?: string }) {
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

// ─── el teclado (lógica pura) ────────────────────────────────────────────────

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

/** Lo que la lógica de teclas necesita saber de la pregunta. */
export type EstadoDeTeclado = Pick<PreguntaVistaProps, "modo" | "seleccion" | "enviando" | "plegada"> & {
	opciones: readonly { value: string }[];
	/** Paso 1: se elige; paso 2 (solo comprobar y sondear): se declara la seguridad. */
	paso: 1 | 2;
	/** ask sin opciones: solo hay un campo de texto. */
	libre: boolean;
	/** Hay algo que enviar: una opción elegida, o el texto de «Otra…» / el campo libre. */
	puedeEnviar: boolean;
};

export type AccionDeTeclado =
	| { tipo: "abrir" }
	| { tipo: "alternar"; value: string }
	| { tipo: "otra" }
	| { tipo: "noLoSe" }
	| { tipo: "confirmar" }
	| { tipo: "confianza"; valor: number }
	| { tipo: "enviar" }
	| { tipo: "volver" }
	| { tipo: "razonar" }
	| { tipo: "descartar" };

/** Qué hace una tecla en una pregunta pendiente. Nunca roba teclas a un campo de texto, a un atajo con modificador ni a
 *  un editor de método de entrada, ni actúa mientras la respuesta ya salió (los campos tienen sus propias teclas).
 *  - Plegada: `Enter` la abre y `R` abre el razonamiento (sin abrir la pregunta).
 *  - `Esc`: en el paso 2 vuelve al 1; si no, descarta. En el paso 2 también `Backspace` vuelve.
 *  - `R` abre el razonamiento.
 *  - Sin opciones (ask): `Enter` envía.
 *  - Paso 2: `1`–`6` fijan la seguridad (y envían), `0` es «No lo sé».
 *  - Paso 1: `1`–`9` eligen; en ask, el dígito siguiente (si cabe) es «Otra…»; `0` es «No lo sé» (no en ask);
 *    `Enter` envía en ask y pasa al paso 2 en comprobar y sondear. */
export function accionDeTecla(e: TeclaDePregunta, v: EstadoDeTeclado): AccionDeTeclado | undefined {
	if (e.defaultPrevented || e.repeat || e.altKey || e.metaKey || e.ctrlKey || composingQuestionKey(e) || e.escribiendo || v.enviando) return undefined;
	if (e.key === "Escape") return !v.plegada && v.paso === 2 ? { tipo: "volver" } : { tipo: "descartar" };
	if (v.plegada) return e.key === "Enter" ? { tipo: "abrir" } : e.key === "r" || e.key === "R" ? { tipo: "razonar" } : undefined;
	if (e.key === "Backspace") return v.paso === 2 ? { tipo: "volver" } : undefined;
	if (e.key === "r" || e.key === "R") return { tipo: "razonar" };
	const ask = v.modo === "preguntar";
	if (v.libre) return e.key === "Enter" && v.puedeEnviar ? { tipo: "enviar" } : undefined;
	const n = e.key.length === 1 ? Number(e.key) : Number.NaN;
	if (v.paso === 2) {
		if (Number.isInteger(n) && n >= 1 && n <= CONFIDENCE_STOPS.length) return { tipo: "confianza", valor: CONFIDENCE_STOPS[n - 1]! };
		return e.key === "0" ? { tipo: "noLoSe" } : undefined;
	}
	if (Number.isInteger(n) && n >= 1 && n <= Math.min(9, v.opciones.length)) return { tipo: "alternar", value: v.opciones[n - 1]!.value };
	if (ask && v.opciones.length <= 8 && n === v.opciones.length + 1) return { tipo: "otra" };
	if (e.key === "0" && !ask) return { tipo: "noLoSe" };
	if (e.key === "Enter" && v.puedeEnviar) return ask ? { tipo: "enviar" } : { tipo: "confirmar" };
	return undefined;
}

/** El teclado de una pregunta pendiente y activa (`decidir` es la lógica pura de cada componente); además respeta lo que
 *  esté en primer plano (diálogos, menús). */
export function useTeclado<E, A>(
	raiz: React.RefObject<HTMLElement | null>,
	activo: boolean,
	estado: () => E,
	decidir: (tecla: TeclaDePregunta, estado: E) => A | undefined,
	alAccionar: (a: A) => void,
) {
	const controller = useOptionalInteractionLayers();
	const estadoRef = useRef(estado);
	estadoRef.current = estado;
	const alAccionarRef = useRef(alAccionar);
	alAccionarRef.current = alAccionar;
	useEffect(() => {
		if (!activo) return;
		const onKey = (e: KeyboardEvent) => {
			// Con un dictado en marcha, el primer Esc lo cancela (la cadena global), como en el dock.
			if (e.key === "Escape" && isDictationActive()) return;
			const t = e.target as HTMLElement | null;
			const accion = decidir(
				{
					key: e.key, repeat: e.repeat, altKey: e.altKey, metaKey: e.metaKey, ctrlKey: e.ctrlKey,
					defaultPrevented: e.defaultPrevented, isComposing: e.isComposing, keyCode: e.keyCode,
					escribiendo: !!t?.closest("input, textarea, select, [contenteditable]"),
				},
				estadoRef.current(),
			);
			if (!accion || !isInteractionScopeEligible(raiz.current, controller)) return;
			// Esc: la pregunta lo reclama para que el atajo global de abortar no lo lea además.
			if (e.key === "Escape") controller?.claimEscape(e);
			e.preventDefault();
			alAccionarRef.current(accion);
		};
		document.addEventListener("keydown", onKey);
		return () => document.removeEventListener("keydown", onKey);
	}, [activo, controller, raiz, decidir]);
}

/** La tecla `Esc` de un campo de la pregunta, como en el dock: con un dictado activo lo cancela (y nada más); si no,
 *  saca el foco y deja lo escrito y la fila elegida. */
export function escDeCampo(e: React.KeyboardEvent<HTMLElement>, controller: ReturnType<typeof useOptionalInteractionLayers>) {
	controller?.claimEscape(e);
	e.preventDefault();
	e.stopPropagation();
	if (isDictationActive()) window.dispatchEvent(new CustomEvent("lh:kbd-cancel-dictation"));
	else e.currentTarget.blur();
}

/** El contador de longitud de un campo libre: aparece desde el 90 % del límite y, pasado, avisa de que no se envía. */
export function AvisoDeLongitud({ largo }: { largo: number }) {
	if (largo <= MAX_TEXTO_PREGUNTA * 0.9) return null;
	const demasiado = largo > MAX_TEXTO_PREGUNTA;
	return (
		<span role={demasiado ? "alert" : undefined} data-aviso-longitud="" className={cn("text-xs text-muted-foreground", demasiado && "text-error")}>
			{largo}/{MAX_TEXTO_PREGUNTA}{demasiado ? ": demasiado largo, acórtalo para enviar" : ""}
		</span>
	);
}

export const noEsEnter = (e: React.KeyboardEvent) => e.key !== "Enter" || e.shiftKey || composingQuestionKey(e);

// ─── la vista ────────────────────────────────────────────────────────────────

/** El razonamiento de la pregunta: lo mismo plegada que abierta (pensar mientras se lee la enseñanza es razonar la
 *  respuesta), así que su estado vive por encima de las dos vistas. */
export type Razon = {
	razonando: boolean;
	razonamiento: string;
	/** El campo nace enfocado solo si quien estudia lo pidió con «Razonar»; al abrir la comprobación, el teclado es de la pregunta. */
	enfocar: boolean;
	pedir: () => void;
	soltar: () => void;
	cambiar: (texto: string) => void;
};

export function PreguntaVista(v: PreguntaVistaProps) {
	const [razonando, setRazonando] = useState(!!v.borrador?.razonamiento);
	const [razonamiento, setRazonamiento] = useState(v.borrador?.razonamiento ?? "");
	const [enfocar, setEnfocar] = useState(false);
	const cambiar = (texto: string) => {
		setRazonamiento(texto);
		v.guardarBorrador?.({ razonamiento: texto });
	};
	const razon: Razon = {
		razonando,
		razonamiento,
		enfocar,
		pedir: () => { setRazonando(true); setEnfocar(true); },
		soltar: () => setEnfocar(false),
		cambiar,
	};
	if (v.estado === "resuelta" && v.resultado) return <PreguntaResuelta {...v} resultado={v.resultado} />;
	if (v.plegada) return <PreguntaPlegada {...v} razon={razon} />;
	return <PreguntaPendiente {...v} razon={razon} />;
}

/** El campo de razonamiento («Razonar `R`»): `Enter` hace lo que haría fuera del campo, `Shift+Enter` es un salto de
 *  línea y `Esc` saca el foco (o cancela un dictado). */
export function CampoDeRazonamiento({ razon, bloqueada, placeholder, alEnter, alEscape }: { razon: Razon; bloqueada: boolean; placeholder: string; alEnter: () => void; alEscape: (e: React.KeyboardEvent<HTMLElement>) => void }) {
	const ref = useRef<HTMLDivElement>(null);
	useEffect(() => {
		if (razon.enfocar) ref.current?.focus();
	}, [razon.enfocar]);
	return (
		<>
			<PathInput
				ref={ref}
				value={razon.razonamiento}
				inert={bloqueada || undefined}
				placeholder={placeholder}
				aria-label="Razonamiento"
				onValueChange={razon.cambiar}
				onBlur={razon.soltar}
				onKeyDown={(e) => {
					if (e.key === "Escape") return alEscape(e);
					if (noEsEnter(e)) return;
					e.preventDefault();
					alEnter();
				}}
				className={cn("max-h-48 min-h-16 rounded-md border border-border/70 bg-transparent px-2 py-1.5 text-sm", FOCO)}
			/>
			<AvisoDeLongitud largo={razon.razonamiento.trim().length} />
		</>
	);
}

/** Una comprobación de fase teach: una línea con «Comprobar lo entendido» (`Enter` o clic la abren) y «Razonar» (`R`), para
 *  pensar mientras se lee sin ver la pregunta. Lo escrito pasa al razonamiento de la pregunta al abrirla. */
export function PreguntaPlegada(v: Pick<PreguntaVistaProps, "etiqueta" | "activa" | "abrir" | "descartar"> & { razon: Razon }) {
	const raiz = useRef<HTMLDivElement>(null);
	const controller = useOptionalInteractionLayers();
	useTeclado(raiz, v.activa, (): EstadoDeTeclado => ({ modo: "comprobar", seleccion: [], enviando: false, plegada: true, opciones: [], paso: 1, libre: false, puedeEnviar: false }), accionDeTecla, (a) => {
		if (a.tipo === "abrir") v.abrir();
		else if (a.tipo === "razonar") v.razon.pedir();
		else if (a.tipo === "descartar") v.descartar?.();
	});
	return (
		<div ref={raiz} data-estado="plegada" className="flex flex-col gap-2 text-sm">
			<div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
				<span className="flex items-baseline gap-1.5">
					<span className="shrink-0 text-muted-foreground">{v.etiqueta} ·</span>
					<Button variant="link" size="sm" className="h-auto px-0 text-muted-foreground" onClick={v.abrir}>
						Comprobar lo entendido {v.activa && <Kbd>Enter</Kbd>}
					</Button>
				</span>
				{v.activa && (
					<Button variant="link" size="sm" className="h-auto px-0 text-muted-foreground" onClick={v.razon.pedir}>
						Razonar <Kbd>R</Kbd>
					</Button>
				)}
			</div>
			{v.razon.razonando && (
				<CampoDeRazonamiento
					razon={v.razon}
					bloqueada={!v.activa}
					placeholder="Lo que se te ocurra mientras lees."
					alEnter={() => {
						v.razon.soltar();
						v.abrir();
					}}
					alEscape={(e) => escDeCampo(e, controller)}
				/>
			)}
		</div>
	);
}

function PreguntaPendiente(v: PreguntaVistaProps & { razon: Razon }) {
	const raiz = useRef<HTMLDivElement>(null);
	const controller = useOptionalInteractionLayers();
	const ask = v.modo === "preguntar";
	const libre = ask && v.opciones.length === 0;
	const conConfianza = !ask;
	const [paso, setPaso] = useState<1 | 2>(1);
	const { razonando, razonamiento } = v.razon;
	const [otraElegida, setOtraElegida] = useState(!!v.borrador?.otra);
	const [otra, setOtraTexto] = useState(v.borrador?.otra ?? "");
	const setOtra = (texto: string) => {
		setOtraTexto(texto);
		v.guardarBorrador?.({ otra: texto });
	};
	const otraRef = useRef<HTMLDivElement>(null);
	const libreRef = useRef<HTMLDivElement>(null);

	const textoLibre = otra.trim();
	// Sin `maxLength` (los campos admiten rutas y citas): pasarse del límite bloquea el envío y lo avisa.
	const libreDemasiado = (libre || otraElegida) && textoLibre.length > MAX_TEXTO_PREGUNTA;
	const razonDemasiado = razonamiento.trim().length > MAX_TEXTO_PREGUNTA;
	const puedeEnviar = !v.bloqueo && !libreDemasiado && !razonDemasiado && (libre ? textoLibre !== "" : v.seleccion.length > 0 || (otraElegida && textoLibre !== ""));
	const bloqueada = !v.activa || v.enviando;
	const conDigitoOtra = ask && !libre && v.opciones.length <= 8;

	// Sin opciones, el campo nace enfocado (cuando la pregunta espera respuesta).
	useEffect(() => {
		// Sin robar el foco a otro campo (el compositor, por ejemplo) ni desplazar el hilo.
		if (libre && v.activa && !document.activeElement?.closest?.("input, textarea, [contenteditable]")) libreRef.current?.focus({ preventScroll: true });
	}, [libre, v.activa]);

	// En una pregunta sin nota (ask), de una sola respuesta y sin nada escrito, elegir ES responder (dos clics de la spec de
	// progresión). El envío sale en el efecto, con la selección ya puesta en el modelo de datos de la superficie.
	const directa = ask && !v.multiple && !v.bloqueo && !razonando && razonamiento.trim() === "" && textoLibre === "";
	const [porEnviar, setPorEnviar] = useState<string | null>(null);
	useEffect(() => {
		if (porEnviar === null || v.seleccion[0] !== porEnviar) return;
		setPorEnviar(null);
		if (!v.enviando) v.enviar({ razonamiento: "" });
	}, [porEnviar, v]);

	const elegir = (value: string) => {
		if (directa) setPorEnviar(value);
		const ya = v.seleccion.includes(value);
		if (v.multiple) v.fijarSeleccion(ya ? v.seleccion.filter((s) => s !== value) : [...v.seleccion, value]);
		else {
			v.fijarSeleccion([value]);
			setOtraElegida(false);
		}
	};
	const elegirOtra = () => {
		if (v.multiple && otraElegida) {
			setOtraElegida(false);
			return;
		}
		setOtraElegida(true);
		if (!v.multiple) v.fijarSeleccion([]);
		otraRef.current?.focus();
	};
	const enviarAsk = () => {
		if (!puedeEnviar || v.enviando) return;
		v.enviar({ razonamiento, ...(libre || otraElegida ? { otra: textoLibre } : {}) });
	};
	const enviarConfianza = (valor: number) => !v.bloqueo && !razonDemasiado && v.enviar({ confianza: valor, razonamiento });
	const enviarNoLoSe = () => !v.bloqueo && !razonDemasiado && v.enviar({ noLoSe: true, razonamiento });
	const confirmar = () => {
		if (v.seleccion.length === 0 || v.enviando || razonDemasiado) return;
		setPaso(2);
		(document.activeElement as HTMLElement | null)?.blur?.();
	};
	/** `Enter` en el campo de razonamiento hace lo mismo que fuera. */
	const enterFuera = () => (ask ? enviarAsk() : confirmar());

	useTeclado(
		raiz,
		v.activa,
		() => ({ modo: v.modo, seleccion: v.seleccion, enviando: v.enviando, plegada: false, opciones: v.opciones, paso, libre, puedeEnviar }),
		accionDeTecla,
		(a) => {
			if (a.tipo === "alternar") elegir(a.value);
			else if (a.tipo === "otra") elegirOtra();
			else if (a.tipo === "noLoSe") enviarNoLoSe();
			else if (a.tipo === "confirmar") confirmar();
			else if (a.tipo === "confianza") enviarConfianza(a.valor);
			else if (a.tipo === "enviar") enviarAsk();
			else if (a.tipo === "volver") setPaso(1);
			else if (a.tipo === "razonar") v.razon.pedir();
			else if (a.tipo === "descartar") v.descartar?.();
		},
	);

	const congelada = paso === 2;
	return (
		<div ref={raiz} className="flex flex-col gap-2" data-estado="pendiente" data-paso={paso}>
			<div>
				<v.Md markdown={v.enunciado} />
			</div>
			{v.detalles && (
				<div className="text-sm text-muted-foreground">
					<v.Md markdown={v.detalles} />
				</div>
			)}
			{libre ? (
				<PathInput
					ref={libreRef}
					value={otra}
					inert={bloqueada || undefined}
					placeholder="Escribe tu respuesta…"
					aria-label="Tu respuesta"
					onValueChange={setOtra}
					onKeyDown={(e) => {
						if (e.key === "Escape") return escDeCampo(e, controller);
						if (noEsEnter(e)) return;
						e.preventDefault();
						enviarAsk();
					}}
					className={cn("max-h-48 min-h-8 rounded-md bg-transparent px-2 py-1.5 text-sm", FOCO)}
				/>
			) : (
				<ol className="flex flex-col">
					{v.opciones.map((o, i) => {
						const on = v.seleccion.includes(o.value);
						return (
							<li key={o.value}>
								<button
									type="button"
									aria-pressed={on}
									disabled={bloqueada || congelada}
									onClick={() => elegir(o.value)}
									className={cn(
										"flex w-full items-start gap-3 rounded-md px-2 py-1.5 text-left text-sm",
										FOCO,
										on ? "bg-accent" : !congelada && "hover:bg-accent",
										congelada && !on && "opacity-50",
									)}
								>
									{i < 9 ? <Kbd className={cn("mt-0.5", on && "bg-ring text-background")}>{i + 1}</Kbd> : <span aria-hidden className="mt-0.5 min-w-5" />}
									<span className="min-w-0">
										<v.Md markdown={o.label} />
										{o.descripcion && (
											<span className="block text-xs font-normal text-muted-foreground">
												<v.Md markdown={o.descripcion} />
											</span>
										)}
									</span>
								</button>
							</li>
						);
					})}
					{ask && (
						<li>
							<div
								data-otra=""
								role="group"
								aria-label="Otra respuesta"
								data-elegida={otraElegida ? "" : undefined}
								onClick={() => !bloqueada && elegirOtra()}
								className={cn("flex w-full items-start gap-3 rounded-md px-2 py-1.5 text-sm", otraElegida ? "bg-accent" : "hover:bg-accent")}
							>
								{conDigitoOtra ? <Kbd className={cn("mt-0.5", otraElegida && "bg-ring text-background")}>{v.opciones.length + 1}</Kbd> : <span aria-hidden className="mt-0.5 min-w-5" />}
								<PathInput
									ref={otraRef}
									singleLine
									inert={bloqueada || undefined}
									value={otra}
									placeholder="Escribe tu propia respuesta…"
									aria-label="Otra respuesta"
									onClick={(e) => e.stopPropagation()}
									onFocus={() => {
										if (!otraElegida) elegirOtra();
									}}
									onValueChange={(texto) => {
										setOtra(texto);
										if (!otraElegida) {
											setOtraElegida(true);
											if (!v.multiple) v.fijarSeleccion([]);
										}
									}}
									onKeyDown={(e) => {
										if (e.key === "Escape") return escDeCampo(e, controller);
										if (noEsEnter(e)) return;
										e.preventDefault();
										enviarAsk();
									}}
									className={cn("min-w-0 flex-1 bg-transparent", FOCO)}
								/>
							</div>
						</li>
					)}
				</ol>
			)}
			{v.bloqueo && <p role="status" className="text-xs text-muted-foreground">{v.bloqueo}</p>}
			{(libre || otraElegida) && <AvisoDeLongitud largo={textoLibre.length} />}
			{congelada && (
				<div className="flex flex-wrap items-center gap-x-3 gap-y-1 pl-2 text-sm" data-confianza="">
					<span className="text-muted-foreground">¿Qué seguridad tienes?</span>
					{CONFIDENCE_STOPS.map((valor, i) => (
						<Button key={valor} variant="link" size="sm" className="h-auto px-0" disabled={bloqueada} onClick={() => enviarConfianza(valor)}>
							<Kbd>{i + 1}</Kbd> {valor}
						</Button>
					))}
					<span className="text-muted-foreground">%</span>
				</div>
			)}
			{v.activa && (
				<div className="flex flex-wrap items-center gap-x-4 gap-y-1 pl-2 text-sm">
					{!congelada && (
						<Button variant="link" size="sm" className="h-auto px-0" disabled={v.enviando || !puedeEnviar} onClick={ask ? enviarAsk : confirmar}>
							{v.enviando ? (v.modo === "comprobar" ? "Comprobando…" : "Enviando…") : ask ? "Enviar" : v.modo === "sondear" ? "Responder" : "Comprobar"} <Kbd>Enter</Kbd>
						</Button>
					)}
					{conConfianza && (
						<Button variant="link" size="sm" className="h-auto px-0 text-muted-foreground" disabled={v.enviando} onClick={enviarNoLoSe}>
							No lo sé <Kbd>0</Kbd>
						</Button>
					)}
					<Button variant="link" size="sm" className="h-auto px-0 text-muted-foreground" disabled={v.enviando} onClick={v.razon.pedir}>
						Razonar <Kbd>R</Kbd>
					</Button>
					{congelada ? (
						<Button variant="link" size="sm" className="h-auto px-0 text-muted-foreground" disabled={v.enviando} onClick={() => setPaso(1)}>
							Cambiar respuesta <Kbd>Esc</Kbd>
						</Button>
					) : (
						v.descartar && (
							<Button variant="link" size="sm" className="h-auto px-0 text-muted-foreground" disabled={v.enviando} onClick={v.descartar}>
								Descartar <Kbd>Esc</Kbd>
							</Button>
						)
					)}
				</div>
			)}
			{razonando && (
				<CampoDeRazonamiento
					razon={v.razon}
					bloqueada={bloqueada}
					placeholder="¿Por qué esta respuesta? Lo que se te ocurra."
					alEnter={() => {
						enterFuera();
						if (!ask && v.seleccion.length > 0) (document.activeElement as HTMLElement | null)?.blur?.();
					}}
					alEscape={(e) => escDeCampo(e, controller)}
				/>
			)}
		</div>
	);
}

function PreguntaResuelta(v: PreguntaVistaProps & { resultado: ResultadoPregunta }) {
	const r = v.resultado;
	const neutra = v.modo !== "comprobar" || !!r.sinRespuesta;
	const ver = veredicto(r);
	const elegidas = [...v.opciones.filter((o) => r.elegidas.includes(o.value)).map((o) => o.label), ...(r.otra ? [r.otra] : [])];
	const eleccion = r.texto ? `respondiste «${r.texto}»` : `elegiste «${elegidas.join("», «")}»`;
	const hayEleccion = elegidas.length > 0 || !!r.texto;
	return (
		<Collapsible data-estado="resuelta">
			<CollapsibleTrigger className={cn("group flex w-full items-baseline gap-1.5 rounded-sm text-left text-sm", FOCO)}>
				<span className="shrink-0 text-muted-foreground">{v.etiqueta} ·</span>
				{neutra ? (
					// Sondeo y pregunta: solo lo elegido, sin veredicto ni marca de acierto.
					r.sinRespuesta ? (
						<span className="shrink-0 text-muted-foreground">sin respuesta</span>
					) : hayEleccion ? (
						<EnLinea Md={v.Md} md={eleccion} className="text-foreground" />
					) : (
						<span className="shrink-0 text-muted-foreground">No lo sabías</span>
					)
				) : (
					<>
						<span className={cn("shrink-0 font-semibold", tonoTexto[ver.tono])}>
							{ver.texto}
							{hayEleccion ? ":" : ""}
						</span>
						{hayEleccion && <EnLinea Md={v.Md} md={eleccion} className="text-muted-foreground" />}
					</>
				)}
			</CollapsibleTrigger>
			<CollapsibleContent>
				<DetalleDePregunta {...v} resultado={r} />
			</CollapsibleContent>
		</Collapsible>
	);
}

/** Lo que se ve al desplegar una pregunta resuelta: el enunciado, las opciones con ✓/✗ y la explicación. En sondeo y
 *  en pregunta, el enunciado y las opciones con lo elegido señalado, sin ✓/✗ ni explicación. */
export function DetalleDePregunta(v: PreguntaVistaProps & { resultado: ResultadoPregunta }) {
	return (
		<>
			<DetalleDeResultado {...v} />
			<RazonamientoDelEstudiante resultado={v.resultado} />
		</>
	);
}

/** El razonamiento que quien estudia escribió, tal cual (texto plano), primero el de la lectura (es anterior a la pregunta). */
export function RazonamientoDelEstudiante({ resultado: r }: { resultado: Pick<ResultadoPregunta, "lectura" | "razonamiento"> }) {
	const bloques = [
		...(r.lectura ? [{ clave: "lectura", titulo: "Razonamiento mientras lees", texto: r.lectura }] : []),
		...(r.razonamiento ? [{ clave: "razonamiento", titulo: "Tu razonamiento", texto: r.razonamiento }] : []),
	];
	if (bloques.length === 0) return null;
	return (
		<div className="flex flex-col gap-2 pt-2 text-sm" data-razonamiento="">
			{bloques.map((b) => (
				<div key={b.clave} data-razonamiento-de={b.clave}>
					<div className="cuerpo-ui-fuerte text-foreground">{b.titulo}</div>
					<p className="whitespace-pre-wrap">{b.texto}</p>
				</div>
			))}
		</div>
	);
}

function DetalleDeResultado(v: PreguntaVistaProps & { resultado: ResultadoPregunta }) {
	const r = v.resultado;
	if (v.modo !== "comprobar" || r.sinRespuesta) {
		const filas = [...v.opciones.map((o) => ({ clave: o.value, label: o.label, elegida: r.elegidas.includes(o.value) })), ...(r.otra ? [{ clave: "__otra", label: r.otra, elegida: true }] : [])];
		return (
			<div className="flex flex-col gap-2 pt-2 text-sm">
				<v.Md markdown={v.enunciado} />
				{r.texto ? (
					<div data-elegida="">
						<v.Md markdown={r.texto} />
					</div>
				) : (
					<ul className="flex flex-col gap-1">
						{filas.map((f) => (
							<li key={f.clave} className={cn("flex items-start gap-2", !f.elegida && "text-muted-foreground")} data-elegida={f.elegida ? "" : undefined}>
								<span aria-hidden className="mt-1 flex w-3.5 shrink-0 justify-center">{f.elegida ? "•" : ""}</span>
								<v.Md markdown={f.label} />
							</li>
						))}
					</ul>
				)}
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
