"use client";

/**
 * La pantalla de intento dedicada (ticket 06, historias 35 y 36): el intento
 * ocupa la ventana, sin barra lateral ni acceso a fuentes, para que la fuente
 * quede de verdad retirada. Confianza, respuesta sin fuente, contraste y
 * valoración, con las operaciones de práctica de siempre; la lógica del
 * intento no cambia. Al valorar se vuelve a la unidad. Un intento terminado
 * se discute en una conversación nueva con la respuesta congelada y el
 * contraste como contexto (ADR 0003).
 *
 * `PantallaConfianzaEstudio` y `PantallaIntentoEstudio` son puras;
 * `PantallaPracticar` y `PantallaIntento` las conectan con Estudio.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { MessageSquareIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { llamarEstudio } from "./llamar";
import { useAbrirConversacion } from "./abrir-conversacion";
import { TextoConMates } from "./texto-con-mates";
import { EditorMarkdown } from "./editor-markdown";
import { Origen } from "./origen";
import { fechaCorta } from "./fecha";
import type { IntentoPublico, LecturaIntento, LecturaUnidad, Tarea, TipoFallo } from "./tipos";
import { useConfirmar } from "@/components/use-confirmar";
import { AvisoDeError, errorVisible, type ErrorVisible } from "./error-visible";

export const TAREA: Record<Tarea, string> = {
	guiada: "Pregunta guiada", libre: "Reconstrucción libre", estructural: "Reconstrucción estructural",
	aplicada: "Caso aplicado", comparacion: "Comparación", transferencia: "Transferencia",
};
export const FIDELIDAD = ["No lo tenía", "Errores importantes", "Incompleto", "Completo"];
export const FALLO: Record<TipoFallo, string> = {
	acceso: "Acceso", precision: "Precisión", estructural: "Estructura", discriminacion: "Discriminación", aplicacion: "Aplicación", transferencia: "Transferencia",
};
const USO = ["No lo apliqué", "Con pistas", "Sin pistas"];
const PASOS = ["Confianza", "Respuesta", "Contraste", "Valoración"];
/** Escalera de pistas de Estudio: cinco; el nivel 6 es «fuente abierta». */
const PISTAS = 5;
const FUENTE_ABIERTA = 6;

/** A dónde vuelve la pantalla al salir o al valorar: la unidad, salvo que se llegue con `?volver=` (los repasos que
 * lanza el inicio vuelven al inicio). Solo rutas propias de la app: nada que empiece por `//` ni con barra invertida. */
export function destinoDeVuelta(volver: string | null | undefined): string | null {
	return typeof volver === "string" && /^\/(?![/\\])[^\\]*$/.test(volver) ? volver : null;
}
const conVuelta = (ruta: string, volver?: string, otros: Record<string, string> = {}) => {
	const q = new URLSearchParams(otros);
	if (destinoDeVuelta(volver)) q.set("volver", volver!);
	const consulta = q.toString();
	return consulta ? `${ruta}?${consulta}` : ruta;
};

/** Lo que dice la pantalla, en la unidad y junto a la rúbrica, mientras la unidad no tenga Capacidad y Criterio. Se calcula
 * del estado actual (`sinDefinir` de la lectura) y no se guarda. */
export const AVISO_SIN_DEFINIR = "sin criterio declarado: la rúbrica la dedujo el modelo del título";
export const AVISO_SIN_CONTRASTE = "Este intento no tiene contraste del modelo. Puedes pedirlo otra vez o valorarlo sin él.";

/** Una frase por estado de los registros sobre los que se generó la tarea y que hoy están retirados o sustituidos: informa, no bloquea ni cambia nada.
 * De varios sustituidos solo se dice la fecha si es uno. */
export function avisosSinVigencia(registros: LecturaIntento["registrosSinVigencia"]): string[] {
	const retirados = registros.filter(r => r.estado === "retirado").length;
	const sustituidos = registros.filter(r => r.estado === "sustituido");
	const el = sustituidos.length === 1 && sustituidos[0]!.sustituidoEl ? ` el ${fechaCorta(sustituidos[0]!.sustituidoEl)}` : "";
	return [
		...(retirados === 0 ? [] : [`Esta tarea se generó sobre ${retirados === 1 ? "un registro que ya no está" : `${retirados} registros que ya no están`} en la base (${retirados === 1 ? "retirado" : "retirados"}).`]),
		...(sustituidos.length === 0 ? [] : [`Esta tarea se generó sobre ${sustituidos.length === 1 ? "un hecho sustituido" : `${sustituidos.length} hechos sustituidos`}${el}.`]),
	];
}

/** Una pregunta de recuperación de un cuaderno (ticket 09): se practica en vez de la tarea que prepara el modelo. */
export interface PreguntaCuaderno { cuaderno: string; bloque: string }

/** Las dos rutas de la pantalla de intento; ninguna pinta la barra lateral. */
export const rutaPracticar = (unitId: string, opciones: { volver?: string; pregunta?: PreguntaCuaderno } = {}) =>
	conVuelta(`/practicar/${unitId}`, opciones.volver, opciones.pregunta ? { cuaderno: opciones.pregunta.cuaderno, bloque: opciones.pregunta.bloque } : {});
export const rutaIntento = (attemptId: string, opciones: { volver?: string } = {}) => conVuelta(`/intento/${attemptId}`, opciones.volver);
/** El texto del botón que vuelve, según el destino. */
export const textoVolver = (destino: string | null) =>
	destino === "/" ? "Volver al inicio" : destino?.startsWith("/cuadernos/") ? "Volver al cuaderno" : "Volver a la unidad";

function Pasos({ actual }: { actual: number }) {
	return (
		<ol className="flex gap-4 text-xs" aria-label="Pasos del intento">
			{PASOS.map((p, i) => (
				<li key={p} data-estado={i < actual ? "hecho" : i === actual ? "actual" : "pendiente"}
					aria-current={i === actual ? "step" : undefined}
					className={cn("flex items-center gap-1.5", i === actual ? "text-foreground" : "text-muted-foreground")}>
					<span className={cn("size-1.5 rounded-full", i < actual ? "bg-primary" : i === actual ? "bg-foreground" : "bg-border")} />{p}
				</li>
			))}
		</ol>
	);
}

/** El marco común: sin barra lateral; arriba, la unidad y la salida. */
function Marco({ titulo, paso, salir, salirTexto = "Volver a la unidad", ocupado, children }: {
	titulo: string; paso: number; salir(): void; salirTexto?: string; ocupado: boolean; children: React.ReactNode;
}) {
	return (
		<div className="relative h-dvh overflow-y-auto bg-background font-prose" data-pantalla="intento">
			<div className="lh-drag absolute inset-x-0 top-0 h-13" aria-hidden="true" />
			<main className="mx-auto w-full max-w-3xl px-6 pb-24 pt-14">
				<header className="flex flex-wrap items-center gap-x-6 gap-y-3">
					<p className="flex-1 text-sm text-muted-foreground">Práctica · <span className="text-foreground">{titulo}</span></p>
					<Button size="sm" variant="ghost" disabled={ocupado} onClick={salir}>{salirTexto}</Button>
				</header>
				<div className="mt-4"><Pasos actual={paso} /></div>
				{children}
			</main>
		</div>
	);
}

/** Paso 1: la confianza se declara antes de ver la tarea. */
export function PantallaConfianzaEstudio({ titulo, confianza, ocupado, mensaje, error, volver = null, acciones }: {
	titulo: string;
	/** El destino de vuelta, si no es la unidad. */
	volver?: string | null;
	confianza: number;
	ocupado: boolean;
	/** Qué espera mientras el modelo prepara la tarea. */
	mensaje: string | null;
	error: ErrorVisible | string | null;
	acciones: { cambiar(valor: number): void; empezar(): void; salir(): void };
}) {
	return (
		<Marco titulo={titulo} paso={0} salir={acciones.salir} salirTexto={textoVolver(volver)} ocupado={ocupado}>
			<h1 className="mt-10 font-title text-3xl tracking-tight">¿Cuánto confías en recordarlo sin mirar?</h1>
			<p className="mt-2 text-sm text-muted-foreground">Decláralo antes de ver la tarea: después se compara con lo que de verdad recuerdas.</p>
			<label className="mt-8 flex items-center gap-3 text-sm">
				<span className="sr-only">Confianza antes de empezar</span>
				<span aria-hidden="true" className="text-xs text-muted-foreground">Nada</span>
				<input
					type="range" min={0} max={100} step={5} value={confianza} name="confidence" aria-label="Confianza antes de empezar"
					aria-valuetext={`${confianza} %`}
					disabled={ocupado} onChange={(e) => acciones.cambiar(Number(e.target.value))}
					className="flex-1 accent-primary"
				/>
				<span aria-hidden="true" className="text-xs text-muted-foreground">Seguro</span>
				<output className="w-14 text-right tabular-nums">{confianza} %</output>
			</label>
			<div className="mt-8 flex items-center gap-3">
				<Button disabled={ocupado} onClick={acciones.empezar}>Empezar</Button>
				{mensaje && <p className="text-sm text-muted-foreground" aria-live="polite">{mensaje}</p>}
			</div>
			{error && <AvisoDeError error={error} className="mt-4" />}
		</Marco>
	);
}

/** Como en Cuadernos: lo que se ve junto a la respuesta mientras se guarda sola. */
export type EstadoGuardadoRespuesta = { tipo: "guardado" } | { tipo: "sin-guardar" } | { tipo: "guardando" } | { tipo: "error"; motivo: string };
const TEXTO_GUARDADO = { guardado: "Guardado", "sin-guardar": "Sin guardar", guardando: "Guardando…" } as const;
export const textoGuardadoRespuesta = (g: EstadoGuardadoRespuesta) => g.tipo === "error" ? `No se pudo guardar: ${g.motivo}` : TEXTO_GUARDADO[g.tipo];

/** Lo que se pregunta al salir si la respuesta no se pudo guardar. */
export const AVISO_SALIR_SIN_GUARDAR = "No se pudo guardar tu respuesta. Si sales ahora, perderás lo último que escribiste.";

/** Salir de un intento: primero se guarda; si falla, solo se sale si quien estudia lo confirma. */
export async function salirGuardando(guardar: () => Promise<void>, confirmar: (texto: string) => Promise<boolean>, ir: () => void): Promise<void> {
	try {
		await guardar();
	} catch {
		if (!await confirmar(AVISO_SALIR_SIN_GUARDAR)) return;
	}
	ir();
}

/**
 * La respuesta se guarda sola 1,5 s después de dejar de escribir, y antes de cada operación y de salir. `guardar` lanza si
 * falla, para que quien llama decida; el estado lo cuenta siempre.
 */
export function useGuardarRespuesta(id: string, abierto: boolean) {
	const [guardado, setGuardado] = useState<EstadoGuardadoRespuesta | null>(null);
	/** La última respuesta guardada en Estudio, para no guardar dos veces lo mismo. */
	const guardada = useRef("");
	const actual = useRef("");
	const espera = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
	const guardar = useCallback(async () => {
		clearTimeout(espera.current);
		const texto = actual.current;
		if (!abierto || texto === guardada.current) return;
		setGuardado({ tipo: "guardando" });
		try {
			await llamarEstudio("guardar-respuesta", { attemptId: id, answer: texto });
		} catch (e) {
			setGuardado({ tipo: "error", motivo: e instanceof Error ? e.message : "error desconocido" });
			throw e;
		}
		guardada.current = texto;
		setGuardado(actual.current === texto ? { tipo: "guardado" } : { tipo: "sin-guardar" });
	}, [abierto, id]);
	useEffect(() => () => clearTimeout(espera.current), []);
	const cargar = useCallback((texto: string) => { guardada.current = texto; actual.current = texto; }, []);
	return {
		guardado,
		guardar,
		/** Lo leído de Estudio: ya está guardado. */
		cargar,
		/** Lo que quien estudia escribe: se guarda solo al rato. El fallo queda en `guardado`. */
		escribir: (texto: string) => {
			actual.current = texto;
			setGuardado(g => (g?.tipo === "error" ? g : { tipo: "sin-guardar" }));
			clearTimeout(espera.current);
			espera.current = setTimeout(() => void guardar().catch(() => {}), 1500);
		},
	};
}

export interface AccionesIntento {
	escribir(texto: string): void;
	congelar(): void;
	pista(): void;
	/** Ver la referencia sin haber terminado: el intento cuenta como no recuperado. */
	verReferencia(): void;
	abandonar(): void;
	autoevaluar(valoracion: { fidelity: number; failureType: TipoFallo | null; use?: number }): void;
	/** Pide otra vez el contraste del modelo a un intento congelado que no lo tiene. */
	pedirContraste(): void;
	/** Abre una conversación nueva con la respuesta congelada y el contraste. */
	discutir(): void;
	/** Vuelve a la unidad (o al destino de vuelta); un intento a medias se conserva. */
	salir(): void;
}

/** Lo que admite la respuesta (Estudio: `LIMITS.answer`). */
const RESPUESTA_MAX = 20000;

/** La caja de la respuesta: se escribe en Markdown y se ve ya pintado (fórmulas incluidas), sin vista previa aparte. */
function CajaRespuesta({ borrador, ocupado, escribir }: { borrador: string; ocupado: boolean; escribir(texto: string): void }) {
	const [pasado, setPasado] = useState(false);
	return (
		<>
			<EditorMarkdown
				id="respuesta"
				etiqueta="Tu respuesta"
				valor={borrador}
				alCambiar={(md) => { setPasado(false); escribir(md); }}
				deshabilitado={ocupado}
				autoFocus
				maxCaracteres={RESPUESTA_MAX}
				alSuperarLimite={() => setPasado(true)}
				placeholder="Escribe tu respuesta sin mirar ninguna fuente."
				className="mt-6 min-h-[18rem] overflow-y-auto rounded-xl border border-border bg-background focus-within:ring-2 focus-within:ring-ring"
				claseContenido="min-h-[18rem] px-4 py-3 text-foreground [--lh-prose-leading:1.6]"
			/>
			{pasado && <p role="alert" className="mt-1.5 text-xs text-destructive">La respuesta no puede pasar de {RESPUESTA_MAX} caracteres.</p>}
		</>
	);
}

/** Pasos 2 a 4: respuesta sin fuente, contraste y valoración, o el intento ya cerrado. */
export function PantallaIntentoEstudio({ intento, borrador, guardado = null, pidiendoContraste = false, ocupado, mensaje, error, volver = null, acciones }: {
	intento: LecturaIntento;
	/** Cómo va el guardado de la respuesta mientras se escribe; null antes de escribir nada. */
	guardado?: EstadoGuardadoRespuesta | null;
	/** El destino de vuelta, si no es la unidad. */
	volver?: string | null;
	/** La respuesta tal como quien estudia la está escribiendo. */
	borrador: string;
	/** Se está pidiendo otra vez el contraste del modelo. */
	pidiendoContraste?: boolean;
	ocupado: boolean;
	mensaje: string | null;
	error: ErrorVisible | string | null;
	acciones: AccionesIntento;
}) {
	const { attempt: a } = intento;
	const paso = a.status === "open" ? 1 : a.status === "frozen" ? 3 : 4;
	const pie = (
		<>
			{mensaje && <p className="mt-4 text-sm text-muted-foreground" aria-live="polite">{mensaje}</p>}
			{error && <AvisoDeError error={error} className="mt-4" />}
		</>
	);
	const enunciado = (
		<section className="mt-10">
			<div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
				<span className="rounded-md border border-border px-1.5 py-0.5 text-xs">{TAREA[a.taskKind]}</span>
				<span>Confianza declarada: {a.confidence} %</span>
			</div>
			<TextoConMates className="mt-4 [--lh-prose-size:18px]">{intento.prompt}</TextoConMates>
			{intento.cues.length > 0 && a.status === "open" && (
				<ol className="mt-4 list-decimal space-y-1 pl-5 text-sm text-muted-foreground" aria-label="Pistas">
					{intento.cues.map((c, i) => <li key={i}><TextoConMates className="[--lh-prose-size:14px] [&_p]:inline">{c}</TextoConMates></li>)}
				</ol>
			)}
			{avisosSinVigencia(intento.registrosSinVigencia).map(texto => (
				<p key={texto} data-aviso="sin-vigencia" className="mt-3 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
					<span>{texto}</span>
					<Origen origen="calculado" />
				</p>
			))}
		</section>
	);

	if (a.status === "abandoned") {
		return (
			<Marco titulo={intento.titulo} paso={1} salir={acciones.salir} salirTexto={textoVolver(volver)} ocupado={ocupado}>
				{enunciado}
				<p className="mt-8 text-sm text-muted-foreground">Abandonaste este intento antes de terminar la respuesta: no cuenta como evidencia.</p>
				{pie}
			</Marco>
		);
	}

	if (a.status === "open") {
		const fuenteAbierta = a.cueLevel > PISTAS;
		return (
			<Marco titulo={intento.titulo} paso={paso} salir={acciones.salir} salirTexto="Salir y seguir luego" ocupado={ocupado}>
				{enunciado}
				<CajaRespuesta borrador={borrador} ocupado={ocupado} escribir={acciones.escribir} />
				<div className="mt-3 flex flex-wrap items-center gap-2">
					<Button disabled={ocupado} onClick={acciones.congelar} aria-describedby="terminar-fija">Terminar y comparar</Button>
					<Button variant="outline" disabled={ocupado || a.cueLevel >= PISTAS} onClick={acciones.pista}>Necesito una pista</Button>
					<Button variant="ghost" disabled={ocupado || fuenteAbierta} onClick={acciones.verReferencia}>Me rindo: ver la referencia</Button>
					<Button variant="ghost" disabled={ocupado} onClick={acciones.abandonar}>Abandonar</Button>
					{guardado && (
						<span role="status" data-guardado={guardado.tipo} className={cn("ml-auto text-xs", guardado.tipo === "error" ? "text-destructive" : "text-muted-foreground")}>
							{textoGuardadoRespuesta(guardado)}
						</span>
					)}
				</div>
				<p id="terminar-fija" className="mt-2 text-xs text-muted-foreground">Al terminar, la respuesta queda fija: ya no podrás cambiarla.</p>
				{pie}
			</Marco>
		);
	}

	const juicio = a.judgments.at(-1) ?? null;
	const valoracion = a.grades.at(-1) ?? null;
	// Se deduce de los datos, no de un aviso pasajero: sigue ahí tras recargar y se va al valorar.
	const sinContraste = a.status === "frozen" && !juicio;
	return (
		<Marco titulo={intento.titulo} paso={paso} salir={acciones.salir} salirTexto={textoVolver(volver)} ocupado={ocupado}>
			{enunciado}
			<div className="mt-8 grid gap-6 sm:grid-cols-2">
				<section className="min-w-0">
					<h2 className="mb-2 text-xs font-medium uppercase tracking-[0.08em] text-muted-foreground">Tu respuesta</h2>
					<div className="rounded-xl border border-border px-4 py-3">{a.answer ? <TextoConMates className="[--lh-prose-size:14px]">{a.answer}</TextoConMates> : <p className="text-sm">(vacía)</p>}</div>
					{a.cueLevel === FUENTE_ABIERTA && <p className="mt-1.5 text-xs text-muted-foreground">Viste la referencia antes de terminar: cuenta como no recuperado.</p>}
				</section>
				<section className="min-w-0">
					<h2 className="mb-2 text-xs font-medium uppercase tracking-[0.08em] text-muted-foreground">Referencia</h2>
					<div>
						<TextoConMates className="[--lh-prose-size:14px]">{intento.reference ?? ""}</TextoConMates>
					</div>
					{(intento.rubric?.length ?? 0) > 0 && (
						<ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-muted-foreground" aria-label="Rúbrica">
							{intento.rubric!.map((r, i) => <li key={i}><TextoConMates className="[--lh-prose-size:14px] [&_p]:inline">{r}</TextoConMates></li>)}
						</ul>
					)}
					{(intento.rubric?.length ?? 0) > 0 && intento.sinDefinir && (
						<p data-aviso="sin-definir" className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
							<span>{AVISO_SIN_DEFINIR}</span>
							<Origen origen="calculado" />
						</p>
					)}
				</section>
			</div>
			{sinContraste && (
				<section className="mt-8" data-aviso="sin-contraste">
					<p className="text-sm text-destructive">{AVISO_SIN_CONTRASTE}</p>
					<Button variant="outline" size="sm" className="mt-2" disabled={ocupado || pidiendoContraste} onClick={acciones.pedirContraste}>
						{pidiendoContraste ? "Pidiendo el contraste…" : "Pedir el contraste"}
					</Button>
				</section>
			)}
			{juicio && (
				<section className="mt-8">
					<div className="mb-2 flex flex-wrap items-center gap-2">
							<h2 className="text-xs font-medium uppercase tracking-[0.08em] text-muted-foreground">Contraste del modelo</h2>
							<Origen origen="lectura-del-modelo" />
						</div>
					<p className="text-sm font-medium">{FIDELIDAD[juicio.fidelity]}{juicio.failureType && ` · fallo de ${FALLO[juicio.failureType].toLowerCase()}`}.</p>
					<TextoConMates className="mt-1 [--lh-prose-size:14px]">{juicio.rationale}</TextoConMates>
				</section>
			)}
			{a.status === "frozen" ? (
				<Valorar key={a.id} intento={intento} ocupado={ocupado} autoevaluar={acciones.autoevaluar} />
			) : valoracion && (
				<>
					<p className="mt-8 flex flex-wrap items-center gap-2 text-sm">
						<span>Tu valoración: {describirValoracion(valoracion)}.</span>
						<Origen origen="tuyo" />
					</p>
					{a.grades.slice(0, -1).reverse().map((anterior, i) => (
						<p key={i} className="mt-1.5 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
							<span>Valoración anterior conservada: {describirValoracion(anterior)}.</span>
							<Origen origen="tuyo" />
						</p>
					))}
					<Corregir key={a.grades.length} intento={intento} actual={describirValoracion(valoracion)} ocupado={ocupado} autoevaluar={acciones.autoevaluar} />
				</>
			)}
			<div className="mt-8 flex flex-wrap gap-2">
				{a.status === "graded" && <Button disabled={ocupado} onClick={acciones.salir}>{textoVolver(volver)}</Button>}
				<Button variant="outline" disabled={ocupado} onClick={acciones.discutir}><MessageSquareIcon className="size-4" />Discutir con el tutor</Button>
			</div>
			{pie}
		</Marco>
	);
}

/** Una valoración en una frase: la fidelidad y, si la declaró, el tipo de fallo. */
const describirValoracion = (g: { fidelity: number; failureType: TipoFallo | null }) =>
	`${FIDELIDAD[g.fidelity]}${g.failureType ? ` · fallo de ${FALLO[g.failureType].toLowerCase()}` : ""}`;

/**
 * La Corrección de la autoevaluación (ticket 30, GLOSSARY «Corrección»): sobre un intento ya valorado, el mismo formulario
 * de valoración se abre en el sitio con la valoración actual como lectura encima. Va por `autoevaluar` y añade una
 * valoración nueva; la anterior se conserva. No lleva motivo: para razonarla, «Discutir con el tutor».
 */
function Corregir({ intento, actual, ocupado, autoevaluar }: { intento: IntentoPublico; actual: string; ocupado: boolean; autoevaluar: AccionesIntento["autoevaluar"] }) {
	const [abierta, setAbierta] = useState(false);
	if (!abierta) {
		return <Button className="mt-3" size="sm" variant="outline" disabled={ocupado} onClick={() => setAbierta(true)}>Corregir mi valoración</Button>;
	}
	return (
		<div className="mt-6">
			<p className="text-sm text-muted-foreground">Valoración actual: {actual}.</p>
			<Valorar intento={intento} ocupado={ocupado} autoevaluar={autoevaluar} />
			<Button className="mt-3" size="sm" variant="ghost" disabled={ocupado} onClick={() => setAbierta(false)}>Cancelar</Button>
		</div>
	);
}

/** El tipo de fallo que quien estudia aún no ha elegido; «ninguno» es elegir expresamente «Sin fallo». Ambos llegan a Estudio como `null`. */
type EleccionFallo = TipoFallo | "ninguno" | "";

/**
 * La valoración: tipo de fallo, uso en los casos aplicados y fidelidad. El selector nunca viene relleno: la lectura del
 * modelo se ve al lado y el tipo llega a Estudio solo si quien estudia lo elige (ADR 0012).
 */
function Valorar({ intento, ocupado, autoevaluar }: { intento: IntentoPublico; ocupado: boolean; autoevaluar: AccionesIntento["autoevaluar"] }) {
	const { attempt: a } = intento;
	const [fallo, setFallo] = useState<EleccionFallo>("");
	const [uso, setUso] = useState<number | null>(null);
	const [falta, setFalta] = useState(false);
	const aplicada = a.taskKind === "aplicada";
	const lectura = a.judgments.at(-1)?.failureType ?? null;
	return (
		<section className="mt-8 space-y-4" aria-label="Valoración">
			<div className="flex flex-wrap items-center gap-2">
				<h2 className="text-xs font-medium uppercase tracking-[0.08em] text-muted-foreground">Tu valoración</h2>
				<Origen origen="tuyo" />
			</div>
			<div className="flex flex-wrap items-end gap-x-4 gap-y-2">
				<label className="grid w-full max-w-xs gap-1 text-xs text-muted-foreground">
					Tipo de fallo
					<Select value={fallo} disabled={ocupado} onValueChange={(v) => setFallo(v as EleccionFallo)}>
						<SelectTrigger aria-label="Tipo de fallo"><SelectValue placeholder="Sin elegir" /></SelectTrigger>
						<SelectContent>
							<SelectItem value="ninguno">Sin fallo</SelectItem>
							{(Object.keys(FALLO) as TipoFallo[]).map(k => <SelectItem key={k} value={k}>{FALLO[k]}</SelectItem>)}
						</SelectContent>
					</Select>
				</label>
				{lectura && <p className="pb-2 text-xs text-muted-foreground">El modelo lee: fallo de {FALLO[lectura].toLowerCase()}</p>}
			</div>
			{aplicada && (
				<div role="group" aria-label="¿Lo aplicaste?" className="flex flex-wrap items-center gap-2 text-sm">
					<span className="mr-1">¿Lo aplicaste?</span>
					{USO.map((u, i) => (
						<Button key={u} size="sm" variant={uso === i ? "secondary" : "outline"} aria-pressed={uso === i} disabled={ocupado}
							onClick={() => { setUso(i); setFalta(false); }}>{u}</Button>
					))}
				</div>
			)}
			<div role="group" aria-label="Fidelidad" className="flex flex-wrap items-center gap-2 text-sm">
				<span className="mr-1">Comparada con la referencia, tu respuesta:</span>
				{FIDELIDAD.map((f, i) => (
					<Button key={f} size="sm" variant="outline" disabled={ocupado} onClick={() => {
						if (aplicada && uso === null) { setFalta(true); return; }
						autoevaluar({ fidelity: i, failureType: fallo === "" || fallo === "ninguno" ? null : fallo, ...(uso === null ? {} : { use: uso }) });
					}}>{f}</Button>
				))}
			</div>
			{falta && <p role="alert" className="text-sm text-destructive">Indica primero si lo aplicaste.</p>}
		</section>
	);
}

/** «Practicar» desde la unidad: con un intento a medias lo retoma; si no, pide la confianza y empieza. Con una
 * pregunta de cuaderno, empieza con ella (`practicar-pregunta`) en vez de con la tarea que prepara el modelo. */
export function PantallaPracticar({ unitId, volver: pedido, pregunta }: { unitId: string; volver?: string; pregunta?: PreguntaCuaderno }) {
	const router = useRouter();
	const destino = destinoDeVuelta(pedido);
	const [unidad, setUnidad] = useState<LecturaUnidad | null>(null);
	const [confianza, setConfianza] = useState(50);
	const [ocupado, setOcupado] = useState(false);
	const [error, setError] = useState<ErrorVisible | null>(null);
	const volver = useCallback(() => router.push(destino ?? `/unidad/${unitId}`), [router, unitId, destino]);

	useEffect(() => {
		let vivo = true;
		llamarEstudio<LecturaUnidad>("unidad", { id: unitId }).then(u => {
			if (!vivo) return;
			const abierto = u.intentos.find(i => i.estado === "open" || i.estado === "frozen");
			if (abierto) router.replace(rutaIntento(abierto.id, { volver: destino ?? undefined }));
			else setUnidad(u);
		}, (e: unknown) => { if (vivo) setError(errorVisible(e, "No se pudo leer la unidad.")); });
		return () => { vivo = false; };
	}, [router, unitId, destino]);
	useEscape(volver, ocupado);

	const empezar = async () => {
		setOcupado(true);
		setError(null);
		try {
			const intento = pregunta
				? await llamarEstudio<IntentoPublico>("practicar-pregunta", { notebookId: pregunta.cuaderno, blockId: pregunta.bloque, confidence: confianza })
				: await llamarEstudio<IntentoPublico>("empezar", { unitId, confidence: confianza });
			router.replace(rutaIntento(intento.attempt.id, { volver: destino ?? undefined }));
		} catch (e) {
			setError(errorVisible(e, "No se pudo preparar la tarea."));
			setOcupado(false);
		}
	};

	if (!unidad) {
		return (
			<Marco titulo="" paso={0} salir={volver} salirTexto={textoVolver(destino)} ocupado={false}>
				<p className={cn("mt-10 text-sm", error ? "text-destructive" : "text-muted-foreground")} role={error ? "alert" : undefined}>{error?.texto ?? "Cargando…"}</p>
			</Marco>
		);
	}
	return (
		<PantallaConfianzaEstudio
			titulo={unidad.titulo}
			confianza={confianza}
			ocupado={ocupado}
			mensaje={ocupado ? "El modelo está preparando la tarea…" : null}
			error={error}
			volver={destino}
			acciones={{ cambiar: setConfianza, empezar: () => void empezar(), salir: volver }}
		/>
	);
}

/** Escape sale de la pantalla, salvo mientras una operación está en curso o
 * con el foco en un campo: escribiendo la respuesta, Escape no la deja. */
function useEscape(salir: () => void, ocupado: boolean) {
	useEffect(() => {
		const tecla = (e: KeyboardEvent) => {
			const campo = e.target instanceof Element && e.target.closest("textarea, input, select, [role='combobox'], [contenteditable='true']");
			if (e.key === "Escape" && !e.defaultPrevented && !ocupado && !campo) salir();
		};
		window.addEventListener("keydown", tecla);
		return () => window.removeEventListener("keydown", tecla);
	}, [salir, ocupado]);
}

/** Un intento por su id: lo retoma si está a medias, lo valora si está congelado y lo muestra si está cerrado. */
export function PantallaIntento({ id, initialConfigured, volver: pedido }: { id: string; initialConfigured: boolean; volver?: string }) {
	const router = useRouter();
	const destino = destinoDeVuelta(pedido);
	const conversacion = useAbrirConversacion(initialConfigured);
	const { confirmar, dialogo } = useConfirmar();
	const [intento, setIntento] = useState<LecturaIntento | null>(null);
	const [borrador, setBorrador] = useState("");
	const [pidiendoContraste, setPidiendoContraste] = useState(false);
	const [ocupado, setOcupado] = useState(false);
	const [mensaje, setMensaje] = useState<string | null>(null);
	const [error, setError] = useState<ErrorVisible | null>(null);
	const abierto = intento?.attempt.status === "open";
	const respuesta = useGuardarRespuesta(id, abierto);
	const { guardar, cargar } = respuesta;

	useEffect(() => {
		let vivo = true;
		llamarEstudio<LecturaIntento>("intento", { attemptId: id }).then(leido => {
			if (!vivo) return;
			setIntento(leido);
			setBorrador(leido.attempt.answer);
			cargar(leido.attempt.answer);
		}, (e: unknown) => { if (vivo) setError(errorVisible(e, "No se pudo leer el intento.")); });
		return () => { vivo = false; };
	}, [id, cargar]);

	const unidad = destino ?? (intento ? `/unidad/${intento.attempt.unitId}` : "/");
	const salir = useCallback(() => {
		void salirGuardando(guardar, (texto) => confirmar({ titulo: "¿Salir sin guardar?", descripcion: texto, confirmar: "Salir sin guardar", destructiva: true }), () => router.push(unidad));
	}, [guardar, router, unidad, confirmar]);
	useEscape(salir, ocupado || conversacion.abriendo);

	/** Pinta el intento que devuelve una operación. */
	const pintar = (publico: IntentoPublico) => {
		setIntento(prev => ({ ...publico, titulo: prev?.titulo ?? "", sinDefinir: prev?.sinDefinir ?? false, registrosSinVigencia: prev?.registrosSinVigencia ?? [] }));
	};
	const operar = async (operacion: string, entrada: Record<string, unknown> = {}, espera: string | null = null) => {
		setOcupado(true);
		setMensaje(espera);
		setError(null);
		try {
			await guardar();
			const r = await llamarEstudio<IntentoPublico>(operacion, { attemptId: id, ...entrada });
			pintar(r);
			return r;
		} catch (e) {
			setError(errorVisible(e, "No se pudo completar la operación."));
			return null;
		} finally {
			setOcupado(false);
			setMensaje(null);
		}
	};

	if (!intento) {
		return (
			<Marco titulo="" paso={1} salir={() => router.push("/")} salirTexto="Ir a Inicio" ocupado={false}>
				<p className={cn("mt-10 text-sm", error ? "text-destructive" : "text-muted-foreground")} role={error ? "alert" : undefined}>{error?.texto ?? "Cargando…"}</p>
			</Marco>
		);
	}
	return (
		<>
			<PantallaIntentoEstudio
				intento={intento}
				borrador={borrador}
				guardado={respuesta.guardado}
				pidiendoContraste={pidiendoContraste}
				ocupado={ocupado || conversacion.abriendo}
				mensaje={mensaje}
				error={error ?? conversacion.error}
				volver={destino}
				acciones={{
					escribir: (texto) => {
						setBorrador(texto);
						respuesta.escribir(texto);
					},
					congelar: () => void operar("congelar", {}, "Respuesta terminada; ya no se puede cambiar. El modelo está preparando el contraste…"),
					pista: () => void operar("pista"),
					pedirContraste: () => {
						setPidiendoContraste(true);
						void operar("pedir-contraste").finally(() => setPidiendoContraste(false));
					},
					verReferencia: () => {
						void confirmar({ titulo: "¿Ver la referencia ahora?", descripcion: "El intento contará como no recuperado.", confirmar: "Ver la referencia" }).then(acepta => {
							if (acepta) void operar("abrir-fuente", {}, "El modelo está preparando el contraste…");
						});
					},
					abandonar: () => {
						void confirmar({ titulo: "¿Abandonar el intento?", descripcion: "No contará como evidencia.", confirmar: "Abandonar el intento", destructiva: true }).then(acepta => {
							if (acepta) void operar("abandonar").then(r => { if (r) router.push(unidad); });
						});
					},
					// La primera valoración vuelve a la unidad; una Corrección se queda en el intento, que se repinta con ella.
					autoevaluar: (valoracion) => void operar("autoevaluar", valoracion).then(r => { if (r && intento.attempt.status !== "graded") router.push(unidad); }),
					discutir: () => void conversacion.abrir(`Intento sobre ${intento.titulo}`, { tipo: "intento", attemptId: intento.attempt.id }),
					salir,
				}}
			/>
			{conversacion.dialogo}
			{dialogo}
		</>
	);
}
