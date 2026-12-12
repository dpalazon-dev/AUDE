"use client";

/**
 * El lector (ticket 05, historias 28 a 30 y 34): una página de un documento
 * con su índice. Se abre desde Biblioteca o desde una fuente de la unidad y
 * vuelve a la última página leída. Al seleccionar un pasaje se puede
 * preguntar al tutor con una de tres intenciones (conversación nueva con el pasaje y su página, ADR 0003),
 * guardarlo como hecho, añadirlo a las notas o copiarlo con su referencia.
 *
 * Los pasajes que ya tienen nota en la nota de fuente de esta lectura se resaltan en la página con su símbolo; pulsar uno abre
 * el panel con su nota en lugar de los botones de anotar (ticket 04 de «marcas propias»). El lector recuerda sobre qué nota
 * está (`notebookId` y `blockId`), que es lo que las intenciones pasan al tutor como contexto.
 *
 * Abierto desde una unidad, las notas van a la nota de fuente de esa unidad y,
 * al cerrar el lector con capturas nuevas, la unidad registra la fuente
 * trabajada (ADR 0004), que queda pendiente de reconstruir.
 *
 * Un PDF se lee por páginas; un texto, un Markdown o un programa se lee entero, con las líneas numeradas (ticket 42): el índice sale de
 * los títulos si los hay, un pasaje se cita por sus líneas («l. 12–18») y se salta a un rango como a una página. Una cita verificada
 * contra una conversión a texto lo dice junto a «Cita verificada» (`lineaDeCita`).
 *
 * `LectorEstudio` es pura; `Lector` la conecta con Estudio. Sustituye al
 * lector de la vista antigua de Estudio, retirada en el ticket 11.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { llamarEstudio } from "./llamar";
import { useAbrirConversacion, type IntencionLector } from "./abrir-conversacion";
import { rutaCuaderno, type Cuaderno, type Simbolo } from "./cuadernos";
import { significado, tintaDe } from "./pagina";
import { SIMBOLOS_DEL_LECTOR, clasesDePasaje, notaDeFuente, subrayada, pasajesDeLineas, pasajesDePagina, trocear, type PasajeAnotado } from "./pasajes-lector";
import { VistaDeLineas, rangoDeSeleccion } from "./vista-de-lineas";
import {
	RUTA_BIBLIOTECA, entidadesDe, entradaDeUbicacion, lineaDeCita, lineasDeLocalizador, localizadorDe,
	paginaRecordada, recordarPagina, rotuloSeccion, rutaLector,
	type ComprobacionCita, type DetalleDocumento, type LineasDocumento, type PaginaDocumento, type RangoDeLineas, type Ubicacion,
} from "./documentos";

export interface DatosHecho { afirmacion: string; titulo: string; fecha: string; entidades: string }

/** Las acciones del lector. Donde está un pasaje (`Ubicacion`) es una página, si el documento es un PDF, o un rango de líneas, si es un texto. */
export interface AccionesLector {
	cerrar(): void;
	/** Va a una página (PDF) o a un rango de líneas (texto). */
	ir(ubicacion: Ubicacion): void;
	/** Abre una conversación con el tutor sobre el pasaje, con lo que quien estudia quiere de él y, si preguntó desde una nota, la referencia a ella. */
	preguntar(ubicacion: Ubicacion, cita: string, intencion: IntencionLector, nota?: { notebookId: string; blockId: string }): void;
	verificar(ubicacion: Ubicacion, cita: string): Promise<ComprobacionCita>;
	/** Guarda la cita verificada como hecho de la base de conocimiento; cuenta como captura. */
	capturarHecho(ubicacion: Ubicacion, cita: string, datos: DatosHecho): Promise<void>;
	/** Añade el pasaje a la nota de fuente (de la unidad, si se abrió desde una), con su símbolo si se eligió uno; cuenta como captura. */
	anotar(ubicacion: Ubicacion, cita: string, simbolo?: Simbolo): Promise<{ id: string; title: string; blockId: string }>;
	/** Abre el cuaderno donde quedó la nota (ticket 09). */
	abrirCuaderno(id: string): void;
	copiar(texto: string): void;
}

function parrafos(texto: string): string[] {
	return texto.split(/\n\s*\n/).map(p => p.trim()).filter(Boolean);
}

export function LectorEstudio({ pagina: paginaVista, lineas, destacado = null, detalle, unidad, capturas, ocupado, error, seleccionInicial = "", pasajes = [], acciones }: {
	/** Una página de un PDF. Exactamente una de `pagina` y `lineas`. */
	pagina?: PaginaDocumento;
	/** Un texto, un Markdown o un programa, completo y numerado por líneas. */
	lineas?: LineasDocumento;
	/** El rango de líneas al que se saltó, resaltado y a la vista. */
	destacado?: RangoDeLineas | null;
	detalle: DetalleDocumento | null;
	/** La unidad desde la que se abrió, si se abrió desde una. */
	unidad: { id: string; titulo: string } | null;
	/** Capturas de esta lectura, aún sin registrar en la unidad. */
	capturas: number;
	ocupado: boolean;
	error: string | null;
	seleccionInicial?: string;
	/** Los pasajes con nota de esta página o, en un texto, de todo el texto (con su rango de líneas), en la nota de fuente de esta lectura. */
	pasajes?: readonly PasajeAnotado[];
	acciones: AccionesLector;
}) {
	const [cita, setCita] = useState(seleccionInicial);
	/** Las líneas de la selección, si el documento se lee por líneas; en un PDF el pasaje está en la página que se lee. */
	const [rango, setRango] = useState<RangoDeLineas | null>(null);
	/** La nota sobre la que está el lector, si se pulsó un pasaje resaltado: las intenciones la pasan al tutor como contexto. */
	const [notaActiva, setNotaActiva] = useState<{ notebookId: string; blockId: string } | null>(null);
	const [resultado, setResultado] = useState<{ texto: string; estado?: string; cuadernoId?: string } | null>(null);
	const [verificada, setVerificada] = useState(false);
	const pagina = useRef<HTMLElement>(null);
	const lectura = paginaVista ?? lineas;
	if (!lectura) throw new Error("El lector necesita una página o un texto por líneas");
	/** Dónde está el pasaje seleccionado: la página que se lee o el rango de líneas seleccionado. */
	const lugar: Ubicacion | null = lineas ? rango : paginaVista!.page;
	// Cambiar de página descarta la selección: su cita es de la página anterior.
	const claveDeLectura = paginaVista ? paginaVista.page : lineas!.documentId;
	useEffect(() => { setCita(seleccionInicial); setRango(null); setNotaActiva(null); setResultado(null); setVerificada(false); }, [claveDeLectura, seleccionInicial]);

	const elegir = () => {
		const s = typeof document !== "undefined" ? document.getSelection() : null;
		const texto = s && !s.isCollapsed && s.anchorNode && pagina.current?.contains(s.anchorNode) ? s.toString().replace(/\s+\n/g, "\n").trim() : "";
		if (texto.length < 3) return;
		const nuevo = lineas && s ? rangoDeSeleccion(s.getRangeAt(0)) : null;
		// En un texto, una selección que no cae sobre líneas no se puede citar.
		if (lineas && !nuevo) return;
		if (texto === cita && (!nuevo || (rango?.inicio === nuevo.inicio && rango.fin === nuevo.fin))) return;
		setCita(texto);
		setRango(nuevo);
		setNotaActiva(null);
		setResultado(null);
		setVerificada(false);
	};
	const informar = (p: Promise<unknown>, alTerminar: (v: unknown) => { texto: string; estado?: string; cuadernoId?: string } | null) => {
		p.then(v => setResultado(alTerminar(v))).catch(e => setResultado({ texto: e instanceof Error ? e.message : String(e), estado: "error" }));
	};

	const anotar = (simbolo?: Simbolo) => {
		setResultado({ texto: "Añadiendo…" });
		informar(acciones.anotar(lugar!, cita, simbolo), v => {
			const nb = v as { id: string; title: string; blockId: string };
			// La nota recién creada pasa a ser la activa: el panel la muestra y ya no ofrece anotar otra vez la misma cita.
			// Sin aviso: la nota ya aparece en el panel con «Abrir en el cuaderno».
			setNotaActiva({ notebookId: nb.id, blockId: nb.blockId });
			return null;
		});
	};
	// Pulsar un pasaje resaltado lo selecciona como nota; arrastrar sobre él para seleccionar texto no.
	const abrirNota = (p: PasajeAnotado) => {
		const s = typeof document !== "undefined" ? document.getSelection() : null;
		if (s && !s.isCollapsed) return;
		setCita(p.cita);
		// En un texto el panel necesita el lugar de la nota: sus líneas.
		setRango(p.rango ?? null);
		setNotaActiva({ notebookId: p.notebookId, blockId: p.blockId });
		setResultado(null);
		setVerificada(false);
	};
	const nota = notaActiva ? pasajes.find(p => p.notebookId === notaActiva.notebookId && p.blockId === notaActiva.blockId) ?? null : null;

	// Lo que sigue es de un PDF, que se lee por páginas; un texto se lee entero y numerado por líneas.
	const vista = paginaVista;
	const vistas = new Set<string>();
	const indice = (detalle?.secciones ?? []).flatMap(s => {
		const rotulo = rotuloSeccion(s.numero, s.titulo);
		if (!vista || !rotulo || vistas.has(rotulo)) return [];
		vistas.add(rotulo);
		return [{ clave: s.clave, rotulo, primera: Math.min(...s.paginas), actual: s.paginas.includes(vista.page) }];
	});

	// Una sección partida entre páginas repite su título arriba de cada una, como cabecera.
	let ultimoTitulo = "";
	const bloquesDePagina = vista?.blocks ?? [];
	// El texto extraído empieza por el título de la sección; ya lo muestra la cabecera.
	const cuerpos = bloquesDePagina.map(b => (b.kind !== "seccion" ? [] : parrafos(b.heading && b.text.startsWith(b.heading) ? b.text.slice(b.heading.length) : b.text)));
	const trozos = trocear(cuerpos.flat(), pasajes);
	let siguiente = 0;
	const bloques = bloquesDePagina.map((b, k) => {
		if (b.kind !== "seccion") {
			return (
				<figure key={b.clave} data-kind={b.kind} className="my-4 rounded-lg border border-border px-4 py-3">
					<figcaption className="text-xs text-muted-foreground">{b.kind === "tabla" ? "Tabla" : "Figura"}{b.heading ? `: ${b.heading}` : ""}</figcaption>
					{b.text.trim() && <pre className="mt-2 overflow-x-auto whitespace-pre-wrap font-mono text-xs">{b.text}</pre>}
				</figure>
			);
		}
		const titulo = b.heading && b.heading !== ultimoTitulo ? b.heading : null;
		if (b.heading) ultimoTitulo = b.heading;
		return (
			<div key={b.clave}>
				{titulo && <h3 className="mb-2 mt-6 font-title text-xl">{titulo}</h3>}
				{cuerpos[k]!.map((p, i) => {
					const partes = trozos[siguiente++]!;
					return (
						<p key={i} className="mb-3 leading-relaxed">
							{partes.map((t, j) => t.pasaje ? (
								<span
									key={j} role="button" tabIndex={0} data-pasaje={t.pasaje.blockId} data-notebook-id={t.pasaje.notebookId}
									data-estado={t.pasaje.estado ?? undefined} data-simbolo={t.primero && !subrayada(t.pasaje) ? t.pasaje.simbolo ?? undefined : undefined}
									onClick={() => abrirNota(t.pasaje!)}
									onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); abrirNota(t.pasaje!); } }}
									className={cn("anillo-foco cursor-pointer", clasesDePasaje(t.pasaje, t.primero))}
								>{t.texto}</span>
							) : t.texto)}
						</p>
					);
				})}
			</div>
		);
	});

	return (
		<section
			className="mx-auto w-full max-w-5xl px-6 pb-24 pt-14 outline-none"
			data-document-id={lectura.documentId}
			data-page={vista?.page}
			data-lineas={lineas?.total}
			tabIndex={-1}
			onKeyDown={(e) => {
				const t = e.target as HTMLElement;
				if (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || !vista) return;
				if (e.key === "ArrowRight" && vista.page < vista.total) acciones.ir(vista.page + 1);
				if (e.key === "ArrowLeft" && vista.page > 1) acciones.ir(vista.page - 1);
			}}
		>
			<div className="flex flex-wrap items-center gap-2">
				<Button variant="ghost" size="sm" className="-ml-2" disabled={ocupado} onClick={acciones.cerrar}>
					<ChevronLeftIcon className="size-4" />{unidad ? "Volver a la unidad" : "Volver a la Biblioteca"}
				</Button>
				{vista && (
					<div className="ml-auto flex items-center gap-1 text-sm" role="group" aria-label="Páginas">
						<Button variant="ghost" size="icon" aria-label="Página anterior" disabled={vista.page <= 1} onClick={() => acciones.ir(vista.page - 1)}>
							<ChevronLeftIcon className="size-4" />
						</Button>
						<input
							key={vista.page}
							type="number" name="pagina" aria-label="Página" min={1} max={vista.total} defaultValue={vista.page}
							onKeyDown={(e) => { if (e.key === "Enter") { const n = Number(e.currentTarget.value); if (n >= 1 && n <= vista.total) acciones.ir(n); } }}
							onBlur={(e) => { const n = Number(e.currentTarget.value); if (n >= 1 && n <= vista.total && n !== vista.page) acciones.ir(n); }}
							className="lh-input h-8 w-16 rounded-md border border-border bg-background px-2 text-center tabular-nums text-foreground"
						/>
						<span className="text-muted-foreground">de {vista.total}</span>
						<Button variant="ghost" size="icon" aria-label="Página siguiente" disabled={vista.page >= vista.total} onClick={() => acciones.ir(vista.page + 1)}>
							<ChevronRightIcon className="size-4" />
						</Button>
					</div>
				)}
				{lineas && <SaltoALineas total={lineas.total} ir={acciones.ir} />}
			</div>
			<h1 className="mt-4 font-title titulo-pagina tracking-tight">{lectura.title}</h1>
			{unidad && (
				<p className="mt-1 text-sm text-muted-foreground">
					Leyendo para «{unidad.titulo}». Lo que anotes queda en la unidad
					{capturas > 0 ? `; llevas ${capturas === 1 ? "1 captura nueva" : `${capturas} capturas nuevas`} en esta lectura.` : "."}
				</p>
			)}
			{error && <p role="alert" className="mt-3 text-sm text-destructive">{error}</p>}

			<div className={cn("mt-8 grid gap-10", !lineas || lineas.indice.length > 0 ? "md:grid-cols-[13rem_minmax(0,1fr)]" : "")}>
				{/* Un texto tiene índice solo si tiene títulos (un Markdown); un programa o un texto llano no lo tienen. */}
				{lineas ? lineas.indice.length > 0 && (
					<nav aria-label="Índice" className="hidden text-sm md:block">
						<h2 className="mb-2 text-xs font-medium uppercase tracking-[0.08em] text-muted-foreground">Índice</h2>
						<ol className="sticky top-4 max-h-[70vh] space-y-0.5 overflow-y-auto">
							{lineas.indice.map(h => (
								<li key={h.linea}>
									<button
										type="button"
										aria-current={destacado?.inicio === h.linea ? "true" : undefined}
										onClick={() => acciones.ir({ inicio: h.linea, fin: h.linea })}
										style={{ paddingLeft: `${Math.max(0, h.nivel - 1) * 0.75 + 0.375}rem` }}
										className="anillo-foco flex w-full gap-2 rounded py-0.5 pr-1.5 text-left text-muted-foreground hover:bg-accent"
									>
										<span className="flex-1">{h.titulo}</span><span className="tabular-nums">{h.linea}</span>
									</button>
								</li>
							))}
						</ol>
					</nav>
				) : (
					<nav aria-label="Índice" className="hidden text-sm md:block">
						<h2 className="mb-2 text-xs font-medium uppercase tracking-[0.08em] text-muted-foreground">Índice</h2>
						{indice.length === 0 ? <p className="text-xs text-muted-foreground">{detalle ? "La extracción no encontró secciones con título." : "Cargando…"}</p> : (
							<ol className="sticky top-4 max-h-[70vh] space-y-0.5 overflow-y-auto">
								{indice.map(s => (
									<li key={s.clave}>
										<button
											type="button"
											aria-current={s.actual ? "true" : undefined}
											onClick={() => acciones.ir(s.primera)}
											className={cn("anillo-foco flex w-full gap-2 rounded px-1.5 py-0.5 text-left hover:bg-accent", s.actual ? "text-foreground" : "text-muted-foreground")}
										>
											<span className="flex-1">{s.rotulo}</span><span className="tabular-nums">{s.primera}</span>
										</button>
									</li>
								))}
							</ol>
						)}
					</nav>
				)}

				<div>
					<article ref={pagina} onMouseUp={elegir} onKeyUp={elegir} className="font-prose text-base">
						{lineas ? <VistaDeLineas lineas={lineas} destacado={destacado} pasajes={pasajes} abrirNota={abrirNota} /> : bloquesDePagina.length === 0 ? <p className="text-muted-foreground">Esta página no tiene texto extraído (puede ser una imagen).</p> : bloques}
					</article>

					{cita && lugar !== null && (
						<div role="region" aria-label="Pasaje seleccionado" data-notebook-id={nota?.notebookId} data-block-id={nota?.blockId} className="sticky bottom-4 mt-6 max-h-[60vh] overflow-y-auto rounded-xl border border-border bg-background px-4 py-3 shadow-sm">
							{lineas && <p data-lugar className="mb-1 text-xs tabular-nums text-muted-foreground">{localizadorDe(lugar)}</p>}
							<blockquote className="rounded-md bg-muted px-3 py-2 text-sm italic">{cita.length > 400 ? `${cita.slice(0, 400)}…` : cita}</blockquote>
							{nota && <NotaDelPasaje nota={nota} />}
							<div className="mt-3 flex flex-wrap gap-1">
								<Button size="sm" disabled={ocupado} onClick={() => acciones.preguntar(lugar, cita, "entender", notaActiva ?? undefined)}>Entender</Button>
								<Button size="sm" variant="outline" disabled={ocupado} onClick={() => acciones.preguntar(lugar, cita, "contrastar", notaActiva ?? undefined)}>Contrastar mi explicación</Button>
								{notaActiva && (
									<Button size="sm" variant="outline" disabled={ocupado} onClick={() => acciones.preguntar(lugar, cita, "contradiccion", notaActiva)}>Investigar la contradicción</Button>
								)}
								<Button size="sm" variant="outline" disabled={ocupado} onClick={() => {
									setResultado({ texto: "Comprobando la cita…" });
									informar(acciones.verificar(lugar, cita), v => {
										const c = v as ComprobacionCita;
										setVerificada(c.estado === "resuelta");
										// Una cita verificada contra una conversión a texto lo dice junto a «Cita verificada».
										return { texto: lineaDeCita(c), estado: c.estado };
									});
								}}>Guardar como hecho</Button>
								{nota ? (
									<Button size="sm" variant="outline" data-abrir-cuaderno disabled={ocupado} onClick={() => acciones.abrirCuaderno(nota.notebookId)}>Abrir en el cuaderno</Button>
								) : (
									<>
										<Button size="sm" variant="outline" disabled={ocupado} onClick={() => anotar()}>Añadir a mis notas</Button>
										<span role="group" aria-label="Añadir con un símbolo" className="inline-flex items-center gap-1 self-center">
											{SIMBOLOS_DEL_LECTOR.map(({ simbolo, etiqueta }) => (
												<Button
													key={simbolo} size="icon-xs" variant="outline" title={etiqueta} aria-label={etiqueta} data-anotar-simbolo={simbolo}
													disabled={ocupado} onClick={() => anotar(simbolo)} className={cn("font-sans", tintaDe(simbolo))}
												>{simbolo}</Button>
											))}
										</span>
									</>
								)}
								<Button size="sm" variant="ghost" onClick={() => {
									acciones.copiar(`«${cita}» (${lectura.title}, ${localizadorDe(lugar)})`);
									setResultado({ texto: "Copiado con su referencia." });
								}}>Copiar con referencia</Button>
								<Button size="sm" variant="ghost" onClick={() => { setCita(""); setResultado(null); setVerificada(false); }}>Descartar</Button>
							</div>
							{resultado && (
								<p role="status" data-estado={resultado.estado} className={cn("mt-2 text-sm", resultado.estado === "error" || resultado.estado === "rota" ? "text-destructive" : "text-muted-foreground")}>
									{resultado.texto}
									{resultado.cuadernoId && (
										<>{" "}<Button variant="link" className="h-auto p-0 text-sm" onClick={() => acciones.abrirCuaderno(resultado.cuadernoId!)}>Abrir el cuaderno</Button></>
									)}
								</p>
							)}
							{verificada && (
								<CapturaHecho ocupado={ocupado} capturar={(datos) => {
									const hecho = acciones.capturarHecho(lugar, cita, datos);
									informar(hecho, () => { setVerificada(false); return { texto: "Capturado como borrador en tu base de conocimiento." }; });
									return hecho;
								}} />
							)}
						</div>
					)}
				</div>
			</div>
		</section>
	);
}

/** Saltar a un rango de líneas escribiéndolo como se lee: «l. 12–18», «l. 12» o «12-18». */
function SaltoALineas({ total, ir }: { total: number; ir(rango: RangoDeLineas): void }) {
	const [aviso, setAviso] = useState<string | null>(null);
	const saltar = (valor: string) => {
		const escrito = valor.trim();
		const rango = lineasDeLocalizador(/^\d/.test(escrito) ? `l. ${escrito}` : escrito);
		if (!rango) return setAviso("Escribe un rango como «l. 12–18».");
		if (rango.fin > total) return setAviso(`El texto tiene ${total} líneas.`);
		setAviso(null);
		ir(rango);
	};
	return (
		<div className="ml-auto flex items-center gap-2 text-sm" role="group" aria-label="Líneas">
			<input
				type="text" name="lineas" aria-label="Ir a las líneas" placeholder="l. 12–18"
				onKeyDown={(e) => { if (e.key === "Enter") saltar(e.currentTarget.value); }}
				className="lh-input h-8 w-28 rounded-md border border-border bg-background px-2 text-center tabular-nums text-foreground"
			/>
			<span className="text-muted-foreground">{total} {total === 1 ? "línea" : "líneas"}</span>
			{aviso && <span role="alert" className="text-xs text-destructive">{aviso}</span>}
		</div>
	);
}

/** La nota de un pasaje resaltado: su símbolo, lo que quien estudia escribió y, si la resolvió, cómo. */
function NotaDelPasaje({ nota }: { nota: PasajeAnotado }) {
	return (
		<div data-nota-pasaje data-estado={nota.estado ?? undefined} className="mt-3 grid gap-1.5 text-sm">
			<p className="flex items-baseline gap-2">
				{nota.simbolo && <span data-simbolo={nota.simbolo} title={significado(nota.simbolo)} className={cn("cursor-help font-sans", tintaDe(nota.simbolo))}>{nota.simbolo}</span>}
				{nota.texto ? <span>{nota.texto}</span> : <span className="text-muted-foreground">Todavía no has escrito nada.</span>}
			</p>
			{nota.estado === "resuelta" && (nota.resolucion
				? <p data-resolucion className="border-l-2 border-success! pl-3">{nota.resolucion}</p>
				: <span data-estado-etiqueta className="text-xs text-muted-foreground">Resuelta</span>)}
		</div>
	);
}

/** La afirmación de la fuente en tus palabras, para la base de conocimiento (`renderCapture` de Estudio). */
function CapturaHecho({ ocupado, capturar }: { ocupado: boolean; capturar(datos: DatosHecho): Promise<void> }) {
	const [datos, setDatos] = useState<DatosHecho>({ afirmacion: "", titulo: "", fecha: "", entidades: "" });
	const campo = "lh-input rounded-md border border-border bg-background px-3 py-1.5 text-sm text-foreground";
	const cambiar = (k: keyof DatosHecho) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setDatos({ ...datos, [k]: e.target.value });
	return (
		<form className="mt-3 grid gap-2" onSubmit={(e) => { e.preventDefault(); void capturar(datos).catch(() => {}); }}>
			<h4 className="text-sm font-medium">Capturar como hecho</h4>
			<textarea name="afirmacion" aria-label="Afirmación" rows={3} value={datos.afirmacion} onChange={cambiar("afirmacion")} placeholder="Qué afirma la fuente, con sus condiciones, en tus palabras" className={campo} />
			<input name="titulo" aria-label="Título breve" value={datos.titulo} onChange={cambiar("titulo")} placeholder="Título breve (opcional)" className={campo} />
			<input name="fecha" aria-label="Fecha de la fuente" value={datos.fecha} onChange={cambiar("fecha")} placeholder="Fecha de la fuente: AAAA, AAAA-MM o AAAA-MM-DD (opcional)" className={campo} />
			<textarea name="entidades" aria-label="Entidades" rows={2} value={datos.entidades} onChange={cambiar("entidades")} placeholder="Entidades, una por línea: dataset: AlphaSet · metodo: ModeloA · metrica: F1" className={campo} />
			<div><Button size="sm" type="submit" disabled={ocupado || !datos.afirmacion.trim()}>Capturar afirmación</Button></div>
		</form>
	);
}

/** Registra en la unidad la fuente trabajada; `keepalive` deja que salga aunque se cierre la ventana. */
function registrarFuenteTrabajada(unitId: string, documentId: string, capturas: number): Promise<unknown> {
	return fetch("/api/estudio", {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ operation: "registrar-fuente-trabajada", input: { unitId, documentId, capturas } }),
		keepalive: true,
	}).then(async res => {
		if (!res.ok) {
			const body = await res.json().catch(() => null) as { error?: unknown } | null;
			throw new Error(typeof body?.error === "string" ? body.error : `Estudio no respondió (${res.status})`);
		}
	});
}

/** El lector conectado: lee la página, recuerda la última leída y registra la fuente trabajada al cerrarse. */
export function Lector({ documentId, unidadId, paginaPedida, lineasPedidas = null, initialConfigured }: {
	documentId: string;
	unidadId: string | null;
	paginaPedida: number | null;
	/** El rango de líneas con que se abrió un texto («Abrir en el lector» desde una cita por líneas). */
	lineasPedidas?: RangoDeLineas | null;
	initialConfigured: boolean;
}) {
	const router = useRouter();
	const conversacion = useAbrirConversacion(initialConfigured);
	const [numero, setNumero] = useState<number | null>(paginaPedida);
	const [vista, setVista] = useState<PaginaDocumento | null>(null);
	const [lineas, setLineas] = useState<LineasDocumento | null>(null);
	const [destacado, setDestacado] = useState<RangoDeLineas | null>(lineasPedidas);
	const [detalle, setDetalle] = useState<DetalleDocumento | null>(null);
	/** Cómo se lee el documento, que no se sabe hasta cargarlo: un PDF por páginas, un texto por líneas. */
	const porLineas = detalle ? Boolean(detalle.document.texto) : null;
	const [unidad, setUnidad] = useState<{ id: string; titulo: string } | null>(null);
	const [capturas, setCapturas] = useState(0);
	const [error, setError] = useState<string | null>(null);
	const [falta, setFalta] = useState<string | null>(null);
	const [ocupado, setOcupado] = useState(false);
	const [cuadernos, setCuadernos] = useState<Cuaderno[]>([]);

	// Los pasajes anotados salen de la lectura de cuadernos de Estudio; si no se puede leer, la página se ve sin resaltar.
	const cargarNotas = useCallback(() => llamarEstudio<Cuaderno[]>("cuadernos").then(setCuadernos).catch(() => {}), []);
	useEffect(() => { void cargarNotas(); }, [cargarNotas, documentId, unidadId]);
	// Los de un texto son todos los de la nota de fuente con líneas; se calculan una vez por cambio de notas, no en cada desplazamiento.
	const pasajesDelTexto = useMemo(() => pasajesDeLineas(notaDeFuente(cuadernos, documentId, unidadId)), [cuadernos, documentId, unidadId]);

	// Las capturas de esta lectura viven también en una referencia para registrarlas al desmontar o cerrar la ventana.
	const pendientes = useRef(0);
	const contar = () => { pendientes.current += 1; setCapturas(pendientes.current); };
	const registrar = useCallback(async () => {
		const n = pendientes.current;
		if (!unidadId || n === 0) return;
		pendientes.current = 0;
		setCapturas(0);
		try { await registrarFuenteTrabajada(unidadId, documentId, n); }
		catch (e) { pendientes.current += n; setCapturas(pendientes.current); throw e; }
	}, [unidadId, documentId]);
	useEffect(() => {
		const alSalir = () => { void registrar().catch(() => {}); };
		window.addEventListener("pagehide", alSalir);
		return () => { window.removeEventListener("pagehide", alSalir); alSalir(); };
	}, [registrar]);

	useEffect(() => { if (numero === null) setNumero(paginaRecordada(documentId) ?? 1); }, [numero, documentId]);
	useEffect(() => {
		let vigente = true;
		llamarEstudio<DetalleDocumento>("documento", { id: documentId })
			.then(d => { if (vigente) setDetalle(d); })
			.catch(e => { if (vigente) setFalta(e instanceof Error ? e.message : String(e)); });
		if (unidadId) {
			llamarEstudio<{ id: string; titulo: string }>("unidad", { id: unidadId })
				.then(u => { if (vigente) setUnidad({ id: u.id, titulo: u.titulo }); })
				.catch(() => { if (vigente) setUnidad(null); });
		}
		return () => { vigente = false; };
	}, [documentId, unidadId]);
	useEffect(() => {
		if (numero === null || porLineas !== false) return;
		let vigente = true;
		llamarEstudio<PaginaDocumento>("pagina", { id: documentId, page: numero })
			.then(v => {
				if (!vigente) return;
				setVista(v);
				recordarPagina(documentId, v.page);
				window.history.replaceState(window.history.state, "", rutaLector(documentId, { unidad: unidadId ?? undefined, pagina: v.page }));
			})
			.catch(e => { if (vigente) setFalta(e instanceof Error ? e.message : String(e)); });
		return () => { vigente = false; };
	}, [numero, porLineas, documentId, unidadId]);
	useEffect(() => {
		if (porLineas !== true) return;
		let vigente = true;
		llamarEstudio<LineasDocumento>("lineas", { id: documentId })
			.then(v => { if (vigente) setLineas(v); })
			.catch(e => { if (vigente) setFalta(e instanceof Error ? e.message : String(e)); });
		return () => { vigente = false; };
	}, [porLineas, documentId]);

	const cerrar = async () => {
		setOcupado(true);
		setError(null);
		try {
			await registrar();
			router.push(unidadId ? `/unidad/${encodeURIComponent(unidadId)}` : RUTA_BIBLIOTECA);
		} catch (e) {
			setError(`No se pudo registrar la fuente trabajada: ${e instanceof Error ? e.message : String(e)}`);
			setOcupado(false);
		}
	};

	if (falta) {
		return (
			<div className="mx-auto max-w-2xl px-6 pt-14 font-prose">
				<p className="text-muted-foreground">No se puede abrir este documento: {falta}</p>
				<Button variant="link" className="h-auto p-0" onClick={() => router.push(RUTA_BIBLIOTECA)}>Ir a la Biblioteca</Button>
			</div>
		);
	}
	const titulo = (vista ?? lineas)?.title ?? "";
	const acciones: AccionesLector = {
		cerrar: () => void cerrar(),
		ir: (ubicacion) => {
			if (typeof ubicacion === "number") return setNumero(ubicacion);
			setDestacado(ubicacion);
			window.history.replaceState(window.history.state, "", rutaLector(documentId, { unidad: unidadId ?? undefined, lineas: ubicacion }));
		},
		preguntar: (ubicacion, quote, intencion, nota) => {
			// Preguntar también cierra la lectura: lo capturado hasta aquí queda registrado.
			void registrar().catch(() => {}).then(() => conversacion.abrir(`Pasaje de ${titulo}`, {
				tipo: "pasaje", documentId, ...entradaDeUbicacion(ubicacion), quote, intencion, ...(nota ? { nota } : {}), ...(unidadId ? { unitId: unidadId } : {}),
			}));
		},
		verificar: (ubicacion, quote) => llamarEstudio<ComprobacionCita>("verificar-cita", { documentId, ...entradaDeUbicacion(ubicacion), quote }),
		capturarHecho: async (ubicacion, quote, d) => {
			await llamarEstudio("kb-capturar-hecho", {
				documentId, ...entradaDeUbicacion(ubicacion), quote, afirmacion: d.afirmacion,
				...(d.titulo.trim() ? { titulo: d.titulo.trim() } : {}),
				...(d.fecha.trim() ? { fecha: d.fecha.trim() } : {}),
				entidades: entidadesDe(d.entidades),
				...(unidadId ? { contexto: { unidadId } } : {}),
			});
			contar();
		},
		anotar: async (ubicacion, quote, symbol) => {
			const nb = await llamarEstudio<{ id: string; title: string; blockId: string }>("anotar-pasaje", { documentId, ...entradaDeUbicacion(ubicacion), quote, ...(symbol ? { symbol } : {}), ...(unidadId ? { unitId: unidadId } : {}) });
			contar();
			// Se espera a la recarga para que la nota esté ya entre los pasajes cuando el panel pase a ella.
			await cargarNotas();
			return nb;
		},
		copiar: (texto) => { void navigator.clipboard?.writeText(texto); },
		abrirCuaderno: (id) => router.push(rutaCuaderno(id)),
	};
	const comun = { detalle, unidad, capturas, ocupado: ocupado || conversacion.abriendo, error: error ?? conversacion.error, acciones };
	return (
		<div className="relative h-dvh overflow-y-auto font-prose">
			<div className="lh-drag absolute inset-x-0 top-0 h-13" aria-hidden="true" />
			{vista ? (
				<LectorEstudio {...comun} pagina={vista} pasajes={pasajesDePagina(notaDeFuente(cuadernos, documentId, unidadId), vista.page)} />
			) : lineas ? (
				<LectorEstudio {...comun} lineas={lineas} destacado={destacado} pasajes={pasajesDelTexto} />
			) : (
				<p className="mx-auto max-w-2xl px-6 pt-14 text-sm text-muted-foreground">Cargando…</p>
			)}
			{conversacion.dialogo}
		</div>
	);
}
