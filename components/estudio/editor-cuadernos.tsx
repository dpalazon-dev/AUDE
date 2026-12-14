"use client";

/**
 * Cuadernos (ticket 09, historia 9; página limpia en el 12a de la segunda ronda; Markdown en vivo en la fase 2 del editor): los
 * cuadernos del espacio activo y el editor de uno. El cuaderno es una página: el título y el texto de quien estudia, por párrafos. Cada
 * párrafo (y cada campo de un error o una pregunta) es un `EditorMarkdown`: el Markdown se ve pintado al escribirlo y `/` abre un
 * solo menú con los bloques de formato y, tras ellos, «Error» y «Pregunta de recuperación» (que se practica en la pantalla de
 * intento). Un símbolo de la notación al principio de un párrafo se reconoce y se colorea, con su significado al pasar el ratón. La
 * unidad y la fuente viven en un panel de propiedades; exportar a Markdown y Anki y la papelera, en el menú «⋯». Traslada al armazón
 * la vista de cuadernos de Estudio con las mismas operaciones: `cuadernos`, `crear-cuaderno`, `guardar-cuaderno`,
 * `borrar-cuaderno`, `exportar-markdown`, `exportar-anki` y, al practicar, `practicar-pregunta`.
 *
 * El editor guarda mientras se escribe, sin volver a pintar lo que se teclea. Se guarda en el formato de siempre (`blocks`): cada
 * párrafo es un bloque `nota` con el símbolo deducido de su inicio (`pagina.ts`); lo que cambia es que su texto es Markdown.
 * Las teclas de la página (Intro, Retroceso, flechas, Alt+flechas…) las atiende `teclaCaja` antes que TipTap; los cálculos que no
 * necesitan el navegador están en `editor-cuaderno-nucleo.ts`.
 *
 * `ListaCuadernosEstudio` y `EditorCuadernoEstudio` son puras; `Cuadernos` y `EditorCuaderno` las conectan con Estudio.
 */
import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { Editor } from "@tiptap/core";
import { Selection, TextSelection } from "@tiptap/pm/state";
import { ArrowDownIcon, ArrowUpIcon, GripVerticalIcon, MoreHorizontalIcon, NotebookPenIcon, PlusIcon, SlidersHorizontalIcon, Trash2Icon, XIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SELECT_VACIO, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { BandaSuperior, CabeceraPagina, MARCO_LISTA } from "./marco";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useServerEvent, useServerResync } from "@/components/server-events";
import { EVENTO_ANTES_DE_DECIDIR, EVENTO_DECISION, type DetalleDeAntesDeDecidir, type DetalleDeDecision } from "@/src/core";
import { cn } from "@/lib/utils";
import { llamarEstudio } from "./llamar";
import { camposDe, useRecorridoCampos } from "./recorrido-campos";
import { rutaPracticar } from "./intento";
import { RUTA_CONOCIMIENTO } from "./conocimiento-ruta";
import { rutaLector, type DetalleDocumento, type DocumentoEstudio } from "./documentos";
import { RUTA_CUADERNOS, crearCuaderno, pasajesDe, descargar, nuevoBloque, practicable, recuento, rutaCuaderno, type AnclaComentario, type BloqueCuaderno, type Cuaderno, type EnlaceNota, type EstadoProactivo, type InsertarAlAbrir, type LecturaProactiva, type ModoCuaderno, type Pasaje, type Simbolo, type Tinta, type TipoComentario } from "./cuadernos";
import { ModoProactivo, TopeDiario } from "./modo-proactivo";
import { EstadoNota, type AccionesEstadoNota } from "./estado-nota";
import { AvisoEscuchar, OpcionEscuchar } from "./escuchar-cuaderno";
import { DictadoCuaderno } from "./dictado-cuaderno";
import { useEscuchar, type VozVista } from "./escuchar";
import { PropositoCuaderno, TintaCuaderno, type CambioProposito } from "./proposito-cuaderno";
import { PersonajeCuaderno, type CambioPersonaje } from "./personaje-cuaderno";
import { firmaDe, personajeDeCuaderno, tintaDeComentario, todos, type ListaPersonajes, type Personaje } from "./personajes";
import { colorDeTinta } from "./tintas";
import { CONFIG_PROACTIVA, abiertosSinAtender, comentadosPorElTutor, decidirLectura, estadoInicialLectura, parrafosParaLeer } from "./proactivo";
import { SIN_HILOS, anclaDeSeleccion, colocar, conRespuestaNueva, segmentos, sinRespuestaNueva, visibles, type EstadoHilos } from "./margen";
import type { AccionesPropuestas } from "./ofertas-margen";
import { BarraSeleccion, COLUMNAS_PAGINA, COLUMNA_TEXTO, Margen, claseMarca, type AccionesDibujos, type AccionesHilo, type ItemMargen, type PeticionMargen } from "./margen-cuaderno";
import { DibujoDelTutorEnElMargen } from "./dibujos-margen";
import {
	SIMBOLOS_DE_MENU, anadirAlFinal, bloquesParaGuardar, bloqueVacio, conEstadoDelServidor, conTexto, deducirNota, dividirEn, focoAlFinal, focoAlInicio, insertarEspecial, moverBloque, partirTexto, quitarBloque, retrocederNota, significado,
	sinEstadoDeNotas, textoDeNota, tintaDe, vecinoDeCampo, type Cambio, type Foco, type Insertable, type Nota,
} from "./pagina";
import { EditorMarkdown } from "./editor-markdown";
import type { ComandoBarra } from "./editor-markdown-nucleo";
import { useConfirmar } from "@/components/use-confirmar";
import {
	aEditor, comandosDeInsertables, dentroDeEnvoltorio, deEditor, hayTextoAntes, hayTextoDespues, offsetDePos, parrafosSueltos, partirEn, posDeOffset, REGLAS_CUADERNO, serializarMd, tramosDeNota,
} from "./editor-cuaderno-nucleo";

/** Una unidad o un documento con el que se puede vincular un cuaderno. */
export interface Vinculable { id: string; titulo: string }

const campo = "lh-input rounded-md border border-border bg-background px-2.5 text-sm text-foreground";
const etiqueta = "text-xs font-medium uppercase tracking-[0.08em] text-muted-foreground";

export interface AccionesLista {
	nuevo(): void;
	abrir(id: string): void;
	exportarAnki(): void;
}

export function ListaCuadernosEstudio({ cuadernos, unidades, documentos, ocupado, error, acciones }: {
	/** null mientras carga; del editado más recientemente al más antiguo. */
	cuadernos: Cuaderno[] | null;
	unidades: Vinculable[];
	documentos: Vinculable[];
	ocupado: boolean;
	error: string | null;
	acciones: AccionesLista;
}) {
	const unidad = new Map(unidades.map(u => [u.id, u.titulo]));
	const documento = new Map(documentos.map(d => [d.id, d.titulo]));
	const conPreguntas = cuadernos?.some(c => c.blocks.some(b => b.kind === "recuperacion")) ?? false;
	return (
		<div className={MARCO_LISTA}>
			<CabeceraPagina
				titulo="Cuadernos"
				descripcion="Tus notas, en tus palabras y con tu notación. Las preguntas de recuperación que escribas se practican como cualquier tarea y cuentan como evidencia."
				acciones={<>
					{conPreguntas && <Button variant="ghost" disabled={ocupado} onClick={acciones.exportarAnki}>Exportar preguntas a Anki</Button>}
					<Button data-tutorial="nueva-nota" disabled={ocupado} onClick={acciones.nuevo}><PlusIcon />Nuevo cuaderno</Button>
				</>}
			/>
			{error && <p role="alert" className="mt-4 text-sm text-destructive">{error}</p>}

			<section className="mt-10" aria-label="Cuadernos del espacio">
				{cuadernos === null ? (
					<p className="text-sm text-muted-foreground">Cargando…</p>
				) : cuadernos.length === 0 ? (
					<p className="text-sm text-muted-foreground">
						Todavía no hay cuadernos en este espacio. Crea uno o, desde el lector, selecciona un pasaje y pulsa «Añadir a mis notas».
					</p>
				) : (
					<ul className="divide-y divide-border">
						{cuadernos.map(c => {
							const donde = [
								c.unitId ? `Unidad: ${unidad.get(c.unitId) ?? "otra unidad"}` : "",
								c.documentId ? `Fuente: ${documento.get(c.documentId) ?? "documento no disponible"}` : "",
							].filter(Boolean);
							return (
								<li key={c.id} data-notebook-id={c.id}>
									<a
										href={rutaCuaderno(c.id)}
										onClick={(e) => { e.preventDefault(); acciones.abrir(c.id); }}
										className="anillo-foco flex items-start gap-3 rounded-lg px-2 py-3 hover:bg-accent/60"
									>
										<NotebookPenIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
										<span className="min-w-0 flex-1">
											<span className="block truncate">{c.title}</span>
											<span className="block text-sm text-muted-foreground">{[recuento(c), ...donde].join(" · ")}</span>
										</span>
									</a>
								</li>
							);
						})}
					</ul>
				)}
			</section>
		</div>
	);
}

/** Lo que dice el indicador de guardado. */
export type EstadoGuardado = { tipo: "guardado" } | { tipo: "sin-guardar" } | { tipo: "guardando" } | { tipo: "error"; motivo: string } | { tipo: "aviso"; texto: string };

const TEXTO_GUARDADO = { guardado: "Guardado", "sin-guardar": "Sin guardar", guardando: "Guardando…" } as const;

export interface AccionesEditor {
	/** El cuaderno con el cambio hecho; se guarda solo, poco después. */
	cambiar(cuaderno: Cuaderno): void;
	exportarMarkdown(): void;
	exportarAnki(): void;
	borrar(): void;
	/** Practica una pregunta de recuperación en la pantalla de intento. */
	practicar(bloqueId: string): void;
	navegar(ruta: string): void;
	/** Pide al tutor un comentario sobre un fragmento (ticket 12b). Sin esta acción no se ofrece. */
	/** Sin `persona`, comenta el del cuaderno; con ella, el personaje a quien se pregunta (ticket 12g). */
	comentar?(ancla: AnclaComentario, tipo: TipoComentario, persona?: string): void;
	/** Descarta un comentario del margen; se queda descartado. */
	descartar?(comentarioId: string): void;
	/** Cierra una petición fallida del margen. */
	cerrarPeticion?(peticionId: string): void;
	/** Hilos de los comentarios (ticket 12c). Sin `responder` el margen no ofrece abrirlos. */
	abrirHilo?(comentarioId: string): void;
	cerrarHilo?(comentarioId: string): void;
	borradorHilo?(comentarioId: string, texto: string): void;
	/** Quien estudia escribe en el hilo y el tutor contesta. */
	responder?(comentarioId: string, texto: string): void;
	reintentarHilo?(comentarioId: string): void;
	/** Marca el comentario como atendido; false si no se pudo y el hilo debe seguir abierto. */
	atender?(comentarioId: string): Promise<boolean>;
	/** El estado de las notas `?` y `⚠` (ticket 03 de marcas propias). Sin las tres, el estado se ve pero no se puede cambiar. `true`: se hizo. */
	resolverNota?(bloqueId: string, resolucion: string): Promise<boolean>;
	reabrirNota?(bloqueId: string): Promise<boolean>;
	enlazarNota?(bloqueId: string, destino: EnlaceNota | null): Promise<boolean>;
	/** El modo del tutor en este cuaderno (ticket 12e). Sin esta acción la cabecera no muestra el interruptor. */
	cambiarModo?(modo: ModoCuaderno): void;
	/** El tope diario de lecturas del tutor por su cuenta. */
	fijarTope?(tope: number): void;
	/** El propósito y la tinta del cuaderno (ticket 12f). Sin esta acción la cabecera no ofrece el campo. */
	fijarProposito?(cambio: CambioProposito): void;
	/** Los personajes (ticket 12g): el que comenta solo en el cuaderno, y crear, editar y borrar los de quien estudia. */
	elegirPersona?(id: string): void;
	guardarPersonaje?(cambio: CambioPersonaje): Promise<void>;
	borrarPersonaje?(id: string): Promise<void>;
}

/** Lo que la cabecera cuenta del modo proactivo: el gasto de hoy, si el tutor está leyendo y por qué falló un cambio de modo. */
export interface ProactivoVista { estado: EstadoProactivo | null; leyendo: boolean; error: string | null }

/** El color CSS de la tinta de un personaje; `undefined` deja la del cuaderno (ticket 12g). */
const tintaCss = (t: Tinta | undefined) => (t ? colorDeTinta(t) : undefined);

/** La tinta de la marca de una frase comentada: la del primer comentario que la subraya que lleve una. */
function tintaDeMarca(marcas: readonly { id: string; tinta?: string }[], ids: readonly string[]): React.CSSProperties | undefined {
	const tinta = ids.map(id => marcas.find(m => m.id === id)?.tinta).find(Boolean);
	return tinta ? ({ "--tinta-margen": tinta } as React.CSSProperties) : undefined;
}

/** El tamaño y la interlínea de un párrafo del cuaderno (con la fuente de prosa): la caja del editor los toma de aquí. */
const VARS_PARRAFO = "[--lh-prose-size:1.0625rem] [--lh-prose-leading:2rem]";

/** Un campo de texto de la página se identifica por su bloque y su nombre. */
const claveDeCampo = (id: string, campo: string) => `${id}::${campo}`;

/** Avisa a la página de que el editor de un campo está montado (`null`: ya no), para poder llevar el cursor a él desde fuera. */
type Registrar = (clave: string, editor: Editor | null) => void;
const useRegistro = (registrar: Registrar, clave: string) => useCallback((e: Editor | null) => registrar(clave, e), [registrar, clave]);

const entre = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n));

/** Pone el cursor en un campo y le da el foco, sin esperar un fotograma (lo que hace `commands.focus` de TipTap). */
function enfocarEditor(ed: Editor, pos: Foco["pos"]) {
	const doc = ed.state.doc;
	const sel = pos === "fin" ? Selection.atEnd(doc) : pos === 0 ? Selection.atStart(doc)
		: TextSelection.near(doc.resolve(entre(posDeOffset(doc, pos, serializarMd), 0, doc.content.size)));
	ed.view.dispatch(ed.state.tr.setSelection(sel));
	ed.view.focus();
	// En desarrollo (Strict Mode) React monta dos veces y el editor cambia de sitio en el DOM justo después de montarse: el foco se
	// pierde y se recupera aquí, cuando ya terminó el montaje. Si el foco está en otro campo, no se toca.
	queueMicrotask(() => {
		try { if (!ed.isDestroyed && !ed.view.hasFocus() && (!document.activeElement || document.activeElement === document.body)) ed.view.focus(); } catch { /* sin vista */ }
	});
}

/** ¿El cursor está en la primera (o última) línea del campo y no hay más texto en esa dirección? */
function enBorde(ed: Editor, abajo: boolean): boolean {
	const { doc, selection: sel } = ed.state;
	if (!sel.empty || sel.$from.depth < 1) return false;
	if (abajo ? hayTextoDespues(doc, sel.$from.after()) : hayTextoAntes(doc, sel.$from.before())) return false;
	if (abajo ? sel.from === Selection.atEnd(doc).to : sel.from === Selection.atStart(doc).from) return true;
	try { return ed.view.endOfTextblock(abajo ? "down" : "up"); } catch { return false; }
}

/** Unidad y fuente: lo que ya no está a la vista en la página. */
export function PropiedadesCuaderno({ cuaderno: c, unidades, documentos, ocupado, cambiar, navegar }: {
	cuaderno: Cuaderno;
	/** Las unidades activas del espacio; la vinculada se añade aunque no lo esté. */
	unidades: Vinculable[];
	/** Los documentos listos del espacio. */
	documentos: Vinculable[];
	ocupado: boolean;
	cambiar(parcial: Partial<Cuaderno>): void;
	navegar(ruta: string): void;
}) {
	const unidadVinculada = c.unitId ? unidades.find(u => u.id === c.unitId) ?? null : null;
	const fuenteVinculada = c.documentId ? documentos.find(d => d.id === c.documentId) ?? null : null;
	const ir = (ruta: string) => (e: React.MouseEvent) => { e.preventDefault(); navegar(ruta); };
	const rutaUnidad = unidadVinculada && `/unidad/${encodeURIComponent(unidadVinculada.id)}`;
	const rutaFuente = fuenteVinculada && rutaLector(fuenteVinculada.id, c.unitId ? { unidad: c.unitId } : {});
	const opcionesUnidad = c.unitId && !unidades.some(u => u.id === c.unitId) ? [...unidades, { id: c.unitId, titulo: "Unidad no activa" }] : unidades;
	const opcionesFuente = c.documentId && !documentos.some(d => d.id === c.documentId) ? [...documentos, { id: c.documentId, titulo: "Documento no disponible" }] : documentos;
	return (
		<div className="grid gap-6">
			<label className="grid gap-1.5">
				<span className={etiqueta}>Unidad</span>
				<Select name="unitId" value={c.unitId ?? SELECT_VACIO} disabled={ocupado} onValueChange={(v) => cambiar({ unitId: v === SELECT_VACIO ? null : v })}>
					<SelectTrigger><SelectValue /></SelectTrigger>
					<SelectContent>
						<SelectItem value={SELECT_VACIO}>Sin unidad</SelectItem>
						{opcionesUnidad.map(u => <SelectItem key={u.id} value={u.id}>{u.titulo}</SelectItem>)}
					</SelectContent>
				</Select>
				<span className="text-sm text-muted-foreground">Con una unidad vinculada, las preguntas de recuperación de este cuaderno se pueden practicar.</span>
				{rutaUnidad && <a href={rutaUnidad} onClick={ir(rutaUnidad)} className="anillo-foco rounded-sm text-sm underline-offset-2 hover:underline">Abrir la unidad</a>}
			</label>
			<label className="grid gap-1.5">
				<span className={etiqueta}>Fuente</span>
				<Select name="documentId" value={c.documentId ?? SELECT_VACIO} disabled={ocupado} onValueChange={(v) => cambiar({ documentId: v === SELECT_VACIO ? null : v })}>
					<SelectTrigger><SelectValue /></SelectTrigger>
					<SelectContent>
						<SelectItem value={SELECT_VACIO}>Sin fuente</SelectItem>
						{opcionesFuente.map(d => <SelectItem key={d.id} value={d.id}>{d.titulo}</SelectItem>)}
					</SelectContent>
				</Select>
				<span className="text-sm text-muted-foreground">El documento de la biblioteca del que salen tus notas.</span>
				{rutaFuente && <a href={rutaFuente} onClick={ir(rutaFuente)} className="anillo-foco rounded-sm text-sm underline-offset-2 hover:underline">Abrir la fuente</a>}
			</label>
			<Button variant="outline" size="sm" className="justify-self-start" onClick={() => navegar(`${RUTA_CONOCIMIENTO}?cuaderno=${encodeURIComponent(c.id)}`)}>Ver en Conocimiento</Button>
		</div>
	);
}

export function EditorCuadernoEstudio({ cuaderno: c, unidades, documentos, guardado, ocupado, enfocarTitulo = false, insertar, truncado, nota, peticiones = [], hilos = SIN_HILOS, proactivo, personajes, voz, dictar = false, pasajes = null, acciones }: {
	cuaderno: Cuaderno;
	/** Las unidades activas del espacio; la vinculada se añade aunque no lo esté. */
	unidades: Vinculable[];
	/** Los documentos listos del espacio. */
	documentos: Vinculable[];
	guardado: EstadoGuardado;
	ocupado: boolean;
	/** Recién creado: el título se enfoca y se selecciona para nombrarlo. */
	enfocarTitulo?: boolean;
	/** Al abrir, deja una nota o una pregunta de recuperación nueva al final y el cursor en ella (`?insertar=`). */
	insertar?: InsertarAlAbrir;
	/** Preguntas generadas de un documento más largo de lo que se leyó: cuántos caracteres leyó el modelo (`?truncado=`). */
	truncado?: number;
	/** Al abrir, desplaza la página hasta el bloque con este id (`?nota=`), sin tocar el foco ni resaltarlo. */
	nota?: string;
	/** Lo que se ha pedido al tutor y aún no es un comentario: pensando o fallido (ticket 12b). */
	peticiones?: PeticionMargen[];
	/** Qué hilo está abierto, lo escrito sin enviar y lo que se espera de cada uno (ticket 12c). */
	hilos?: EstadoHilos;
	/** El modo del tutor y su gasto (ticket 12e); sin esto no se pinta el interruptor. */
	proactivo?: ProactivoVista;
	/** Los personajes del tutor (ticket 12g); sin ellos no hay selector ni «Preguntar a…» y los comentarios usan la tinta del cuaderno. */
	personajes?: ListaPersonajes | null;
	/** Escuchar al tutor (ticket 12j): el interruptor de la cabecera y el botón de cada comentario; sin esto no se pintan. */
	voz?: VozVista;
	/** Los pasajes de las notas de fuente del espacio, para «Contrasta con…»; null mientras cargan. */
	pasajes?: readonly Pasaje[] | null;
	/** Dictar con la voz (ticket 12i): el micrófono de la cabecera y el atajo con el cursor en la página; sin esto no se pinta. */
	dictar?: boolean;
	acciones: AccionesEditor;
}) {
	const lista = useRef<HTMLOListElement>(null);
	const [resaltado, setResaltado] = useState<string | null>(null);
	const titulo = useRef<HTMLInputElement>(null);
	const raiz = useRef<HTMLDivElement>(null);
	// El núcleo reserva Tab para recorrer los campos de texto de la superficie activa: aquí, título y bloques en orden
	// (Mayús+Tab, hacia atrás).
	// También el margen: «Responder», las marcas de los atendidos y el hilo abierto, para llegar a ellos sin ratón.
	useRecorridoCampos(useCallback(() => camposDe(raiz.current, 'input[name="titulo"], textarea, .ProseMirror[contenteditable="true"], [data-recorrido]'), []));
	const [tituloVisto, setTituloVisto] = useState(c.title);
	const [propiedades, setPropiedades] = useState(false);
	useEffect(() => { if (enfocarTitulo) { titulo.current?.focus(); titulo.current?.select(); } }, [enfocarTitulo]);

	// Un hueco al final para seguir escribiendo: la página vacía, o tras un bloque de error o de pregunta. Se convierte
	// en bloque al teclear en él y su id es el del bloque, así el campo no se rehace ni pierde el cursor.
	const hueco = useRef<Nota>(nuevoBloque("nota") as Nota);
	if (c.blocks.some(b => b.id === hueco.current.id)) hueco.current = nuevoBloque("nota") as Nota;
	const ultimo = c.blocks[c.blocks.length - 1];
	const vista: BloqueCuaderno[] = !ultimo || ultimo.kind !== "nota" ? [...c.blocks, hueco.current] : c.blocks;

	/** Los bloques y su hueco tal como están ahora mismo. Las teclas y el menú «/» corren dentro de un editor, a veces dos pasos en el
	 * mismo instante (quitar la barra del texto y luego insertar el bloque): leen de aquí, no de lo que se pintó la última vez. */
	const vistaDe = (blocks: BloqueCuaderno[]): BloqueCuaderno[] => { const u = blocks[blocks.length - 1]; return !u || u.kind !== "nota" ? [...blocks, hueco.current] : blocks; };
	const vivo = useRef({ c, vista });
	vivo.current = { c, vista };

	/** Los editores montados, por campo, y dónde dejar el cursor cuando el campo esté listo (el de un bloque nuevo tarda un repintado). */
	const editores = useRef(new Map<string, Editor>());
	const foco = useRef<Foco | null>(null);
	const aplicarFoco = useCallback((f: Foco): boolean => {
		const ed = editores.current.get(claveDeCampo(f.id, f.campo));
		if (!ed || ed.isDestroyed) return false;
		enfocarEditor(ed, f.pos);
		return true;
	}, []);
	const registrar = useCallback<Registrar>((clave, ed) => {
		if (!ed) { editores.current.delete(clave); return; }
		editores.current.set(clave, ed);
		const f = foco.current;
		if (f && claveDeCampo(f.id, f.campo) === clave && aplicarFoco(f)) foco.current = null;
	}, [aplicarFoco]);
	useEffect(() => { const f = foco.current; if (f && aplicarFoco(f)) foco.current = null; });

	// `?insertar=`: una vez, al abrir. Si el campo aún no está montado, el cursor espera a que lo esté.
	const insertado = useRef(false);
	useEffect(() => {
		if (!insertar || insertado.current) return;
		insertado.current = true;
		const r = anadirAlFinal(c.blocks, insertar === "pregunta" ? "recuperacion" : "nota", nuevoBloque("nota").id);
		if (r.foco && !aplicarFoco(r.foco)) foco.current = r.foco;
		if (r.blocks !== c.blocks) cambiar({ blocks: r.blocks });
	});

	// `?nota=`: al abrir, la página se desplaza hasta ese bloque. Mientras los campos de texto se montan la página cambia de
	// altura y su posición se pierde, así que se repite cada 100 ms hasta que quien estudia la toque o pasen dos segundos.
	useEffect(() => {
		const el = raiz.current;
		if (!nota || !el) return;
		const ir = () => [...el.querySelectorAll<HTMLElement>("li[data-block-id]")].find(li => li.dataset.blockId === nota)?.scrollIntoView({ block: "center" });
		ir();
		const repetir = setInterval(ir, 100);
		const eventos = ["wheel", "touchstart", "pointerdown", "keydown"] as const;
		const parar = () => { clearInterval(repetir); clearTimeout(tope); for (const e of eventos) window.removeEventListener(e, parar); };
		const tope = setTimeout(parar, 2000);
		for (const e of eventos) window.addEventListener(e, parar, { passive: true });
		return parar;
	}, [nota]);

	const cambiar = (parcial: Partial<Cuaderno>) => {
		const nuevo = { ...vivo.current.c, ...parcial };
		vivo.current = { c: nuevo, vista: vistaDe(nuevo.blocks) };
		acciones.cambiar(nuevo);
	};
	const aplicar = (r: Cambio) => { foco.current = r.foco; cambiar({ blocks: r.blocks }); };
	const bloque = (i: number, b: BloqueCuaderno) => cambiar({ blocks: vivo.current.c.blocks.map((x, j) => (j === i ? b : x)) });

	/** Quien estudia escribió en un párrafo. Un pegado de varios párrafos (sin listas ni títulos) se reparte en un bloque por párrafo. */
	const escribirNota = (id: string, md: string, ed: Editor) => {
		const { c: cu, vista: v } = vivo.current;
		const i = v.findIndex(x => x.id === id), b = v[i];
		if (!b || b.kind !== "nota") return;
		const partes = parrafosSueltos(ed.state.doc, serializarMd);
		if (partes) {
			const crudo = partes.join("\n");
			aplicar(partirTexto(cu.blocks, i, b, crudo, crudo.length, () => nuevoBloque("nota").id));
		} else if (i < cu.blocks.length) bloque(i, conTexto(b, md));
		else if (md) cambiar({ blocks: [...cu.blocks, conTexto(b, md)] });
	};
	/** Quien estudia escribió en un campo de un bloque de error o de pregunta. */
	const escribirCampo = (id: string, campo: string, md: string) => {
		const { c: cu } = vivo.current;
		const i = cu.blocks.findIndex(x => x.id === id), b = cu.blocks[i];
		if (b && b.kind !== "nota") bloque(i, { ...b, [campo]: md });
	};

	/**
	 * Las teclas de un campo (párrafo o campo de error o de pregunta), antes que las de TipTap. Intro parte el párrafo (en una lista,
	 * una cita o un bloque de código es de TipTap), Retroceso al principio lo une al anterior o lo quita si está vacío, las flechas
	 * salen del campo desde su primera o última línea, Alt con ↑ ↓ mueve el bloque y Ctrl+Mayús+Retroceso lo quita.
	 */
	const teclaCaja = (id: string, campo: string, ed: Editor, e: KeyboardEvent): boolean => {
		if (e.isComposing) return false;
		const { c: cu, vista: v } = vivo.current;
		const i = v.findIndex(x => x.id === id), b = v[i];
		if (!b) return false;
		const real = i < cu.blocks.length, esNota = b.kind === "nota", mod = e.ctrlKey || e.metaKey;
		const { doc, selection: sel } = ed.state;
		if (e.key === "Backspace" && e.shiftKey && mod && real) { aplicar(quitarBloque(cu.blocks, i)); return true; }
		if (e.altKey && (e.key === "ArrowUp" || e.key === "ArrowDown") && real) {
			foco.current = { id, campo, pos: offsetDePos(doc, sel.from, serializarMd) };
			cambiar({ blocks: moverBloque(cu.blocks, i, e.key === "ArrowUp" ? -1 : 1) });
			return true;
		}
		if (esNota && e.key === "Enter" && !mod && !e.altKey) {
			if (dentroDeEnvoltorio(doc, sel.from)) return false;
			if (!real) return true;
			const { antes, despues } = partirEn(doc, sel.from, sel.to, serializarMd);
			aplicar(dividirEn(cu.blocks, i, antes, despues, nuevoBloque("nota").id));
			return true;
		}
		if (e.key === "Backspace" && !mod && !e.altKey) {
			if (!esNota) {
				if (!bloqueVacio(b)) return false;
				aplicar(quitarBloque(cu.blocks, i));
				return true;
			}
			if (!sel.empty || sel.from !== Selection.atStart(doc).from) return false;
			// Un título, una lista o una cita al principio pasan primero a párrafo; el siguiente Retroceso une o quita.
			if (doc.firstChild && doc.firstChild.type.name !== "paragraph") return ed.commands.clearNodes();
			const r = real ? retrocederNota(cu.blocks, i) : null;
			if (r) { aplicar(r); return true; }
			if (!real && !b.text && i > 0) { aplicarFoco(focoAlFinal(v[i - 1]!)); return true; }
			return false;
		}
		if ((e.key === "ArrowUp" || e.key === "ArrowDown") && !e.altKey && !e.shiftKey && !mod && enBorde(ed, e.key === "ArrowDown")) {
			const f = vecinoDeCampo(v, i, campo, e.key === "ArrowDown" ? 1 : -1);
			if (!f) return false;
			aplicarFoco(f);
			return true;
		}
		return false;
	};

	/** Elegir «Error» o «Pregunta de recuperación» en el menú «/» (la barra ya se quitó del texto). */
	const insertarBloque = (id: string, kind: Insertable["kind"]) => {
		const { c: cu, vista: v } = vivo.current;
		const i = v.findIndex(x => x.id === id);
		if (i >= 0) aplicar(insertarEspecial(cu.blocks, i, kind, nuevoBloque("nota").id));
	};

	const quitar = (i: number) => aplicar(quitarBloque(c.blocks, i));
	const textoGuardado = guardado.tipo === "error" ? `No se pudo guardar: ${guardado.motivo}` : guardado.tipo === "aviso" ? guardado.texto : TEXTO_GUARDADO[guardado.tipo];
	const vacia = c.blocks.length === 0;

	// El margen: cada comentario y cada petición en curso con su sitio en la página. Sin ninguno, la página es la limpia.
	const items: ItemMargen[] = [
		...visibles(c.comments).map(x => ({ id: x.id, anchor: x.anchor, comentario: x, tinta: tintaCss(tintaDeComentario(x, personajes)), firma: firmaDe(x, personajes) })),
		...peticiones.map(x => ({ id: x.id, anchor: x.anchor, peticion: x })),
	];
	// Colocar recorre la página por cada comentario: solo se rehace cuando cambian la página o el margen, no al teclear en otro sitio.
	const puestos = useMemo(() => colocar(c.blocks, items), [c.blocks, c.comments, peticiones, personajes]);
	const conMargen = puestos.length > 0;
	// Un comentario atendido no subraya su frase: queda su marca pequeña en el margen.
	const marcasDe = (bloqueId: string) => puestos.flatMap(p => (p.sitio?.blockId === bloqueId && p.item.comentario?.state !== "atendido" ? [{ id: p.item.id, start: p.sitio.start, end: p.sitio.end, tinta: p.item.tinta }] : []));

	// Al cerrar un hilo con Escape el foco vuelve a su tarjeta, donde se abrió; al volver a la nota, al párrafo.
	const devolverFoco = useRef<string | null>(null);
	useEffect(() => {
		const id = devolverFoco.current;
		if (!id || hilos.abierto === id) return;
		devolverFoco.current = null;
		[...(raiz.current?.querySelectorAll<HTMLElement>("[data-margen-id]") ?? [])].find(x => x.dataset.margenId === id)?.querySelector<HTMLElement>("[data-abrir-hilo]")?.focus();
	});
	// «Volver a la nota» espera al servidor: lo que decide dónde dejar el cursor se lee al terminar, no al pulsar.
	const vigente = useRef({ puestos, c, vista });
	vigente.current = { puestos, c, vista };
	const accionesHilo: AccionesHilo | undefined = acciones.responder ? {
		abrir: (id) => acciones.abrirHilo?.(id),
		cerrar: (id) => { devolverFoco.current = id; acciones.cerrarHilo?.(id); },
		borrador: (id, texto) => acciones.borradorHilo?.(id, texto),
		enviar: (id, texto) => acciones.responder?.(id, texto),
		reintentar: (id) => acciones.reintentarHilo?.(id),
		volver: (id) => {
			// El párrafo anclado, o el que lo conserve; sin su frase, el del ancla si sigue o, si no, el último.
			void (async () => {
				if (acciones.atender && !(await acciones.atender(id))) return;
				const { puestos: ps, c: cuaderno, vista: v } = vigente.current;
				const puesto = ps.find(p => p.item.id === id);
				const bloqueId = puesto?.sitio?.blockId ?? (puesto && cuaderno.blocks.some(b => b.id === puesto.item.anchor.blockId) ? puesto.item.anchor.blockId : null);
				acciones.cerrarHilo?.(id);
				aplicarFoco(bloqueId ? { id: bloqueId, campo: "texto", pos: "fin" } : focoAlFinal(v[v.length - 1]!));
			})();
		},
	} : undefined;
	// Lo que el tutor ofrece en el margen son superficies `OfertaDelMargen` (ticket 24): se leen del registro y deciden solas.
	const accionesPropuestas: AccionesPropuestas = { cuadernoId: c.id, abrir: acciones.navegar };
	/* Los dibujos del tutor (ticket 12h) cuelgan de su párrafo, en la columna del texto, y no son texto de quien estudia: cada uno es de un
	 * comentario que no esté descartado y se pinta con la tinta del personaje que lo dibujó, o la del cuaderno. */
	const accionesDibujos: AccionesDibujos = { cuadernoId: c.id, clave: c.tinta ?? "" };
	const dibujosDe = (bloqueId: string) => puestos.flatMap(p => (p.sitio?.blockId === bloqueId && p.item.comentario?.dibujos
		? p.item.comentario.dibujos.map(d => ({ d, comentario: p.item.comentario!, item: p.item }))
		: []));
	const accionesNota: AccionesEstadoNota | undefined = acciones.resolverNota && acciones.reabrirNota && acciones.enlazarNota
		? { resolver: acciones.resolverNota, reabrir: acciones.reabrirNota, enlazar: acciones.enlazarNota, abrir: acciones.navegar } : undefined;
	const quitarDelMargen = (item: ItemMargen) => (item.peticion ? acciones.cerrarPeticion?.(item.id) : acciones.descartar?.(item.id));

	return (
		<div ref={raiz} className="@container/pagina mx-auto w-full max-w-[64rem] px-12 pb-24 pt-14" data-notebook-id={c.id} style={{ "--tinta-margen": colorDeTinta(c.tinta) } as React.CSSProperties}>
			<div className={COLUMNAS_PAGINA}>
			<div className={COLUMNA_TEXTO}>
			{/* La cabecera solo enseña lo esencial (revisión del 23-nov-2026): volver, el guardado, el modo del tutor y quién comenta, y
			 * «⋯». Lo demás (unidad, fuente, propósito, tinta y tope) está en Propiedades, y la voz es una casilla de «⋯». */}
			<div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
				<a href={RUTA_CUADERNOS} onClick={(e) => { e.preventDefault(); acciones.navegar(RUTA_CUADERNOS); }} className="anillo-foco rounded-sm text-muted-foreground hover:text-foreground">Cuadernos</a>
				<span
					role="status"
					data-estado={guardado.tipo}
					className={cn("ml-auto text-xs", guardado.tipo === "error" ? "text-destructive" : "text-muted-foreground")}
				>{textoGuardado}</span>
				{proactivo && acciones.cambiarModo && acciones.fijarTope && (
					<ModoProactivo
						modo={c.modo ?? "proactivo"} aviso={c.aviso} estado={proactivo.estado} leyendo={proactivo.leyendo} error={proactivo.error}
						cambiarModo={acciones.cambiarModo} fijarTope={acciones.fijarTope}
					>
						{personajes && acciones.elegirPersona && acciones.guardarPersonaje && acciones.borrarPersonaje && (
							<PersonajeCuaderno lista={personajes} actual={personajeDeCuaderno(c, personajes)} elegir={acciones.elegirPersona} guardar={acciones.guardarPersonaje} borrar={acciones.borrarPersonaje} />
						)}
					</ModoProactivo>
				)}
				{voz && <AvisoEscuchar voz={voz} />}
				{dictar && <DictadoCuaderno raiz={raiz} />}
				<DropdownMenu>
					<DropdownMenuTrigger asChild>
						<Button size="icon-sm" variant="ghost" aria-label="Más acciones" title="Más acciones" data-mas-acciones className="text-muted-foreground"><MoreHorizontalIcon /></Button>
					</DropdownMenuTrigger>
					<DropdownMenuContent align="end" className="w-72 font-sans">
						<DropdownMenuItem data-abrir-propiedades onSelect={() => setPropiedades(true)}><SlidersHorizontalIcon />Propiedades…</DropdownMenuItem>
						{voz && <OpcionEscuchar voz={voz} />}
						<DropdownMenuSeparator />
						<DropdownMenuItem disabled={ocupado} onSelect={acciones.exportarMarkdown}>Exportar a Markdown</DropdownMenuItem>
						<DropdownMenuItem disabled={ocupado} onSelect={acciones.exportarAnki}>Exportar preguntas a Anki</DropdownMenuItem>
						<DropdownMenuSeparator />
						<DropdownMenuItem variant="destructive" disabled={ocupado} onSelect={acciones.borrar}><Trash2Icon />Mover a la papelera</DropdownMenuItem>
					</DropdownMenuContent>
				</DropdownMenu>
			</div>

			<input
				ref={titulo}
				name="titulo"
				aria-label="Título"
				value={tituloVisto}
				onChange={(e) => { setTituloVisto(e.target.value); if (e.target.value.trim()) cambiar({ title: e.target.value }); }}
				onKeyDown={(e) => { if (e.key === "Enter" && !e.nativeEvent.isComposing) { e.preventDefault(); aplicarFoco(focoAlInicio(vista[0]!)); } }}
				className="mt-12 w-full text-ellipsis bg-transparent font-title titulo-pagina font-semibold tracking-tight outline-none placeholder:text-muted-foreground"
				placeholder="Título del cuaderno"
			/>

			{truncado ? <p role="status" className="mt-4 text-sm text-muted-foreground">Solo se leyeron los primeros {truncado.toLocaleString("es-ES")} caracteres del documento.</p> : null}

			<ol ref={lista} className="mt-10 space-y-1" aria-label="Página">
				{vista.map((b, i) => (
					<li key={b.id} data-kind={b.kind} data-block-id={b.id} data-hueco={i >= c.blocks.length ? "" : undefined} className="group relative">
						{i < c.blocks.length && (
							<DropdownMenu>
								<DropdownMenuTrigger asChild>
									<button
										type="button" aria-label="Acciones del bloque" title="Acciones del bloque. Alt con ↑ ↓ lo mueve; Ctrl+Mayús+Retroceso lo quita"
										className="absolute -left-9 top-1 flex size-7 items-center justify-center rounded-md text-muted-foreground opacity-0 outline-none hover:bg-accent focus-visible:opacity-100 group-focus-within:opacity-60 group-hover:opacity-60 data-[state=open]:opacity-100"
									><GripVerticalIcon className="size-4" /></button>
								</DropdownMenuTrigger>
								<DropdownMenuContent align="start" className="font-sans">
									<DropdownMenuItem disabled={i === 0} onSelect={() => cambiar({ blocks: moverBloque(c.blocks, i, -1) })}><ArrowUpIcon />Subir</DropdownMenuItem>
									<DropdownMenuItem disabled={i === c.blocks.length - 1} onSelect={() => cambiar({ blocks: moverBloque(c.blocks, i, 1) })}><ArrowDownIcon />Bajar</DropdownMenuItem>
									<DropdownMenuItem variant="destructive" onSelect={() => quitar(i)}><XIcon />Quitar</DropdownMenuItem>
								</DropdownMenuContent>
							</DropdownMenu>
						)}
						<Bloque
							bloque={b} cuaderno={c} ocupado={ocupado} primera={vacia && i === 0}
							marcas={marcasDe(b.id)} resaltado={resaltado} pedir={acciones.comentar && !ocupado ? acciones.comentar : undefined} personajes={personajes ? todos(personajes) : undefined}
							practicar={() => acciones.practicar(b.id)}
							registrar={registrar}
							escribir={(campo, md, ed) => (b.kind === "nota" ? escribirNota(b.id, md, ed) : escribirCampo(b.id, campo, md))}
							tecla={(campo, ed, e) => teclaCaja(b.id, campo, ed, e)}
							comandos={b.kind === "nota" ? comandosDeInsertables((kind) => insertarBloque(b.id, kind)) : undefined}
						/>
						{b.kind === "nota" && i < c.blocks.length && <EstadoNota key={`estado-${b.id}`} cuadernoId={c.id} nota={b} pasajes={pasajes} acciones={accionesNota} />}
						{dibujosDe(b.id).map(({ d, comentario, item }) => (
							<DibujoDelTutorEnElMargen key={d.id} cuadernoId={c.id} comentarioId={comentario.id} dibujoId={d.id} firma={item.firma ?? firmaDe(comentario)} tinta={item.tinta} clave={accionesDibujos.clave} enPagina />
						))}
					</li>
				))}
			</ol>
			<div aria-hidden="true" className="h-40 cursor-text" onClick={() => aplicarFoco(focoAlFinal(vista[vista.length - 1]!))} />
			</div>
			{conMargen && <Margen puestos={puestos} lista={lista} resaltado={resaltado} resaltar={setResaltado} quitar={quitarDelMargen} hilos={hilos} acciones={accionesHilo} propuestas={accionesPropuestas} dibujos={accionesDibujos} voz={voz} />}
			</div>

			<Sheet open={propiedades} onOpenChange={setPropiedades}>
				<SheetContent side="right" className="gap-0 font-prose sm:max-w-sm" data-testid="propiedades-cuaderno">
					<SheetHeader>
						<SheetTitle>Propiedades</SheetTitle>
						<SheetDescription>Con qué se relaciona este cuaderno y cómo te acompaña el tutor.</SheetDescription>
					</SheetHeader>
					<div className="grid gap-8 overflow-y-auto px-4 pb-6">
						<PropiedadesCuaderno cuaderno={c} unidades={unidades} documentos={documentos} ocupado={ocupado} cambiar={cambiar} navegar={acciones.navegar} />
						{(acciones.fijarProposito || (proactivo?.estado && acciones.fijarTope)) && (
							<section aria-labelledby="propiedades-tutor" data-propiedades-tutor className="grid gap-6 border-t border-border pt-6">
								<h3 id="propiedades-tutor" className="font-sans text-sm font-medium text-foreground">Tutor</h3>
								{acciones.fijarProposito && <PropositoCuaderno proposito={c.proposito} fijar={acciones.fijarProposito} />}
								{proactivo?.estado && acciones.fijarTope && (
									<div className="grid gap-1.5">
										<span className={etiqueta}>Lecturas por su cuenta</span>
										<TopeDiario estado={proactivo.estado} fijarTope={acciones.fijarTope} />
										<span className="text-sm text-muted-foreground">Cuántas veces al día puede leer y comentar sin que se lo pidas, contando todos tus cuadernos.</span>
									</div>
								)}
								{acciones.fijarProposito && <TintaCuaderno tinta={c.tinta} fijar={acciones.fijarProposito} />}
							</section>
						)}
					</div>
				</SheetContent>
			</Sheet>
		</div>
	);
}

/** Un campo de los bloques de error y de pregunta: un editor de Markdown que crece con su texto. */
function Campo({ id, name, etiqueta: pie, texto, valor, escribir, tecla, registrar }: {
	id: string; name: string; etiqueta: string; texto: string; valor: string;
	escribir(campo: string, md: string, ed: Editor): void; tecla(campo: string, ed: Editor, e: KeyboardEvent): boolean; registrar: Registrar;
}) {
	const ref = useRegistro(registrar, claveDeCampo(id, name));
	return (
		<div className="grid gap-0.5" data-campo={name}>
			<span className="text-xs text-muted-foreground">{pie}</span>
			<EditorMarkdown
				valor={valor} alCambiar={(md, ed) => escribir(name, md, ed)} etiqueta={texto} placeholder="…" ayudaSiempre sinNodoFinal
				editorRef={ref} alTecla={(ed, e) => tecla(name, ed, e)}
				claseContenido={cn("p-0 text-foreground", VARS_PARRAFO)}
			/>
		</div>
	);
}

/** Un bloque discreto dentro de la página: sin marco, una raya de color a la izquierda y su nombre en pequeño. */
function Tarjeta({ nombre, tinta, children }: { nombre: string; tinta: string; children: React.ReactNode }) {
	return (
		<div className="my-4 rounded-lg border-l-2 bg-muted/40 py-3 pl-4 pr-4" style={{ borderLeftColor: tinta }}>
			<p className={etiqueta}>{nombre}</p>
			<div className="mt-2 grid gap-3">{children}</div>
		</div>
	);
}

/** El párrafo antes de que monte el editor (servidor y primer pintado): el símbolo coloreado, con su significado al pasar el ratón, y
 * cada frase comentada subrayada en tinta. Cuando el editor monta, lo mismo lo pintan las marcas del propio editor. */
function ParrafoPrevio({ valor, guardado, marcas, resaltado }: { valor: string; guardado: Simbolo | null; marcas: readonly { id: string; start: number; end: number; tinta?: string }[]; resaltado: string | null }) {
	// «I» y «X» solo cuentan si la nota ya los guarda (los puso el menú «/») y el párrafo sigue empezando por ellos.
	const symbol = guardado && SIMBOLOS_DE_MENU.includes(guardado) && valor.startsWith(`${guardado} `) ? guardado : deducirNota(valor).symbol;
	const largo = symbol?.length ?? 0;
	return (
		<>
			{segmentos(valor, marcas, symbol ? [largo, largo + 1] : []).map(s => {
				const base = symbol && s.inicio < largo
					? <span data-simbolo={symbol} title={significado(symbol)} className={cn("cursor-help", tintaDe(symbol))}>{s.texto}</span>
					: s.texto;
				if (s.ids.length === 0) return <Fragment key={s.inicio}>{base}</Fragment>;
				return (
					<span key={s.inicio} data-comentario={s.ids.join(" ")} style={tintaDeMarca(marcas, s.ids)} className={claseMarca(s.ids.includes(resaltado ?? ""))}>{base}</span>
				);
			})}
		</>
	);
}

/**
 * El párrafo: un editor de Markdown (se ve ya pintado: títulos, listas, negritas, fórmulas) cuyo texto guardado es ese Markdown.
 * El símbolo de la notación al principio se colorea con una marca sobre el propio texto (con su significado al pasar el ratón),
 * y lo mismo las frases comentadas por el tutor; las dos se miden en el Markdown guardado, que es donde viven las anclas.
 */
function Parrafo({ nota: b, primera, escribir, tecla, marcas, resaltado, pedir, personajes, comandos, registrar }: {
	nota: Nota; primera: boolean; escribir(campo: string, md: string, ed: Editor): void; tecla(campo: string, ed: Editor, e: KeyboardEvent): boolean; registrar: Registrar;
	/** Las frases comentadas de este párrafo, con sus límites en el Markdown guardado. */
	marcas: readonly { id: string; start: number; end: number; tinta?: string }[];
	resaltado: string | null;
	/** Pedir al tutor un comentario del texto seleccionado; sin ella no se ofrece. */
	pedir?(ancla: AnclaComentario, tipo: TipoComentario, persona?: string): void;
	/** A quién se puede preguntar (ticket 12g). */
	personajes?: readonly Personaje[];
	/** Lo que «/» ofrece además del formato: insertar un error o una pregunta de recuperación. */
	comandos?: ComandoBarra[];
}) {
	const caja = useRef<HTMLDivElement>(null);
	const editor = useRef<Editor | null>(null);
	const registro = useRegistro(registrar, claveDeCampo(b.id, "texto"));
	const ref = useCallback((e: Editor | null) => { editor.current = e; registro(e); }, [registro]);
	// Lo que quien estudia tiene seleccionado en este párrafo (en el documento y en el Markdown), para ofrecerle la barra junto a la selección.
	const [seleccion, setSeleccion] = useState<{ inicio: number; fin: number; from: number; to: number } | null>(null);
	const [barra, setBarra] = useState<{ top: number; left: number } | null>(null);
	useLayoutEffect(() => {
		const ed = editor.current, dentro = caja.current;
		if (!seleccion || !ed || !dentro) { setBarra(null); return; }
		try {
			const r = ed.view.coordsAtPos(seleccion.from), o = dentro.getBoundingClientRect();
			setBarra({ top: r.top - o.top - 38, left: Math.max(0, Math.min(r.left - o.left, o.width - 340)) });
		} catch { setBarra(null); }
	}, [seleccion]);
	const alSeleccionar = (ed: Editor) => {
		const { from, to, empty } = ed.state.selection;
		if (!pedir || empty || !ed.state.doc.textBetween(from, to, " ").trim()) { setSeleccion(null); return; }
		setSeleccion({ inicio: offsetDePos(ed.state.doc, from, serializarMd), fin: offsetDePos(ed.state.doc, to, serializarMd), from, to });
	};
	const pedirAlTutor = (tipo: TipoComentario, persona?: string) => {
		const ancla = seleccion && anclaDeSeleccion(b, seleccion.inicio, seleccion.fin);
		// El foco vuelve al párrafo (con el teclado estaba en la barra) y el cursor, al final de lo seleccionado.
		const ed = editor.current;
		if (ed && seleccion) { ed.view.dispatch(ed.state.tr.setSelection(TextSelection.create(ed.state.doc, Math.min(seleccion.to, ed.state.doc.content.size)))); ed.view.focus(); }
		setSeleccion(null);
		if (ancla && pedir) pedir(ancla, tipo, persona);
	};
	const claveDecoracion = `${b.symbol ?? ""}|${resaltado ?? ""}|${marcas.map(m => `${m.id}:${m.start}-${m.end}:${m.tinta ?? ""}`).join(",")}`;
	return (
		<div className="relative">
			{b.quote && (
				<blockquote className="mb-2 rounded-md bg-muted px-4 py-2 text-(length:--lh-prose-size) italic leading-(--lh-prose-leading) text-muted-foreground">
					{b.quote}
					{b.locator && <cite className="ml-2 text-xs not-italic">{b.locator}</cite>}
				</blockquote>
			)}
			{!b.quote && b.locator && <p className="mb-1 text-xs text-muted-foreground">{b.locator}</p>}
			<div ref={caja} className="relative" data-campo="texto">
				<EditorMarkdown
					valor={textoDeNota(b)} alCambiar={(md, ed) => escribir("texto", md, ed)}
					etiqueta={b.symbol ? `Párrafo (${significado(b.symbol)})` : "Párrafo"}
					placeholder={primera ? "Escribe aquí. «/» abre los bloques (formato, error, pregunta). Selecciona texto para pedirle algo al tutor." : undefined}
					ayudaSiempre={primera} sinNodoFinal className={primera ? undefined : "editor-md-ayuda-foco"}
					comandosExtra={comandos} editorRef={ref} alTecla={(ed, e) => tecla("texto", ed, e)}
					aEditor={aEditor} deEditor={deEditor} reglasMarkdown={REGLAS_CUADERNO} previo={(v) => <ParrafoPrevio valor={v} guardado={b.symbol} marcas={marcas} resaltado={resaltado} />}
					decorar={(doc) => tramosDeNota(doc, serializarMd, { guardado: b.symbol, tinta: tintaDe, marcas, claseMarca, resaltado })} claveDecoracion={claveDecoracion}
					alSeleccionar={alSeleccionar}
					alEnfocar={(dentro, relacionado) => {
						// Con Tab el foco pasa a la barra de este párrafo: la selección y la barra se quedan.
						if (!dentro && !caja.current?.contains(relacionado as Node | null)) setSeleccion(null);
					}}
					claseContenido={cn("p-0 text-foreground", VARS_PARRAFO)}
				/>
				{seleccion && pedir && <BarraSeleccion top={barra?.top} left={barra?.left} pedir={pedirAlTutor} personajes={personajes} alSalir={(volver) => { setSeleccion(null); if (volver) editor.current?.view.focus(); }} />}
			</div>
		</div>
	);
}

function Bloque({ bloque: b, cuaderno, ocupado, primera, practicar, registrar, escribir, tecla, comandos, marcas, resaltado, pedir, personajes }: {
	bloque: BloqueCuaderno; cuaderno: Cuaderno; ocupado: boolean; primera: boolean; practicar(): void; registrar: Registrar;
	/** Lo escrito en un campo del bloque, y las teclas de ese campo (antes que las del editor; `true` las da por atendidas). */
	escribir(campo: string, md: string, ed: Editor): void; tecla(campo: string, ed: Editor, e: KeyboardEvent): boolean;
	comandos?: ComandoBarra[];
	marcas: readonly { id: string; start: number; end: number; tinta?: string }[]; resaltado: string | null; pedir?(ancla: AnclaComentario, tipo: TipoComentario, persona?: string): void; personajes?: readonly Personaje[];
}) {
	if (b.kind === "nota") return <Parrafo nota={b} primera={primera} escribir={escribir} tecla={tecla} registrar={registrar} marcas={marcas} resaltado={resaltado} pedir={pedir} personajes={personajes} comandos={comandos} />;
	const campo = { id: b.id, escribir, tecla, registrar };
	if (b.kind === "error") {
		return (
			<Tarjeta nombre="Error" tinta="var(--lh-error)">
				<Campo {...campo} name="wrong" etiqueta="Lo que creías" texto="Lo que creía (la representación incorrecta)" valor={b.wrong} />
				<Campo {...campo} name="cause" etiqueta="Por qué lo creías" texto="Por qué lo creía (causa probable)" valor={b.cause} />
				<Campo {...campo} name="fix" etiqueta="Corrección" texto="Corrección" valor={b.fix} />
			</Tarjeta>
		);
	}
	const motivo = !cuaderno.unitId ? "Vincula el cuaderno a una unidad (en Propiedades) para practicar esta pregunta."
		: !b.question.trim() || !b.answer.trim() ? "Escribe la pregunta y tu respuesta para practicarla." : null;
	return (
		<Tarjeta nombre="Pregunta de recuperación" tinta="var(--lh-accent)">
			<Campo {...campo} name="question" etiqueta="Pregunta" texto="Pregunta que te harás sin mirar" valor={b.question} />
			<Campo {...campo} name="answer" etiqueta="Tu respuesta" texto="Tu respuesta esperada, completa y con sus condiciones" valor={b.answer} />
			<div className="flex items-center gap-3">
				<Button size="sm" variant="secondary" data-recorrido disabled={ocupado || !practicable(cuaderno, b)} onClick={practicar}>Practicar</Button>
				{motivo && <span className="text-sm text-muted-foreground">{motivo}</span>}
			</div>
		</Tarjeta>
	);
}

/** Las unidades activas y los documentos listos del espacio, para vincular. Un documento al que ya apunta un
 * cuaderno pero que no es del espacio (los incorporados antes de los espacios no tienen) se añade con su título. */
async function leerVinculables(cuadernos: Cuaderno[]): Promise<{ unidades: Vinculable[]; documentos: Vinculable[] }> {
	const [estado, docs] = await Promise.all([
		llamarEstudio<{ units: { id: string; title: string; status: string }[] }>("estado"),
		llamarEstudio<DocumentoEstudio[]>("documentos"),
	]);
	const documentos = docs.filter(d => d.status === "listo").map(d => ({ id: d.id, titulo: d.title }));
	const fuera = [...new Set(cuadernos.map(c => c.documentId).filter((id): id is string => !!id && !documentos.some(d => d.id === id)))];
	const ajenos = await Promise.all(fuera.map(id => llamarEstudio<DetalleDocumento>("documento", { id }).then(d => ({ id, titulo: d.document.title }), () => null)));
	return {
		unidades: estado.units.filter(u => u.status === "activa").map(u => ({ id: u.id, titulo: u.title })),
		documentos: [...documentos, ...ajenos.filter((d): d is Vinculable => d !== null)],
	};
}

/** Lo que el servidor guarda de la página: todo menos los comentarios y la revisión. */
const huellaDePagina = (c: Cuaderno) => JSON.stringify([c.title, c.unitId, c.documentId, c.blocks]);
/** Lo mismo sin el estado, la resolución y el enlace de las notas: lo que quien estudia escribe. */
const huellaDeLoEscrito = (c: Cuaderno) => huellaDePagina({ ...c, blocks: sinEstadoDeNotas(c.blocks) });

const mensaje = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** La lista conectada: los cuadernos del espacio activo; se refresca con los avisos de Estudio. */
export function Cuadernos() {
	const router = useRouter();
	const [cuadernos, setCuadernos] = useState<Cuaderno[] | null>(null);
	const [vinculables, setVinculables] = useState<{ unidades: Vinculable[]; documentos: Vinculable[] }>({ unidades: [], documentos: [] });
	const [ocupado, setOcupado] = useState(false);
	const [error, setError] = useState<string | null>(null);

	const ultima = useRef(0);
	const leer = useCallback(async () => {
		const esta = ++ultima.current;
		try {
			const lista = await llamarEstudio<Cuaderno[]>("cuadernos");
			const v = await leerVinculables(lista);
			if (esta !== ultima.current) return;
			setCuadernos(lista);
			setVinculables(v);
		} catch (e) {
			if (esta === ultima.current) setError(mensaje(e));
		}
	}, []);
	useEffect(() => { void leer(); }, [leer]);
	useServerEvent("estudio-changed", () => { void leer(); });
	useServerResync(() => void leer());

	const operar = async (accion: () => Promise<void>) => {
		setOcupado(true);
		setError(null);
		try { await accion(); } catch (e) { setError(mensaje(e)); }
		setOcupado(false);
	};

	return (
		<div className="relative h-dvh overflow-y-auto font-prose">
			<BandaSuperior />
			<ListaCuadernosEstudio
				cuadernos={cuadernos}
				unidades={vinculables.unidades}
				documentos={vinculables.documentos}
				ocupado={ocupado}
				error={error}
				acciones={{
					nuevo: () => void operar(async () => { const c = await crearCuaderno(); router.push(rutaCuaderno(c.id, { nuevo: true })); }),
					abrir: (id) => router.push(rutaCuaderno(id)),
					exportarAnki: () => void operar(async () => {
						const out = await llamarEstudio<{ filename: string; text: string; count: number }>("exportar-anki", {});
						if (out.count) descargar(out.filename, out.text); else setError("No hay preguntas completas que exportar.");
					}),
				}}
			/>
		</div>
	);
}

const RETARDO_GUARDADO = 700;

/** El editor conectado: guarda poco después de cada cambio, en orden, con la revisión que devolvió el último guardado. */
export function EditorCuaderno({ id, nuevo = false, insertar, truncado, nota }: { id: string; nuevo?: boolean; insertar?: InsertarAlAbrir; truncado?: number; nota?: string }) {
	const router = useRouter();
	const { confirmar, dialogo } = useConfirmar();
	const [cuaderno, setCuaderno] = useState<Cuaderno | null>(null);
	/** Escuchar al tutor (ticket 12j): cada comentario o respuesta nueva se lee si quien estudia lo encendió; escribir y Escape la cortan. */
	const voz = useEscuchar(cuaderno);
	const [vinculables, setVinculables] = useState<{ unidades: Vinculable[]; documentos: Vinculable[] }>({ unidades: [], documentos: [] });
	const [guardado, setGuardado] = useState<EstadoGuardado>({ tipo: "guardado" });
	const [ocupado, setOcupado] = useState(false);
	const [falta, setFalta] = useState<string | null>(null);
	/** Lo que se ha pedido al tutor y aún no es un comentario guardado. */
	const [peticiones, setPeticiones] = useState<PeticionMargen[]>([]);
	/** Los hilos del margen: cuál está abierto, lo escrito sin enviar y lo que se espera de cada uno. */
	const [hilos, setHilos] = useState<EstadoHilos>(SIN_HILOS);
	/** El modo proactivo (ticket 12e): el gasto de hoy, si el tutor está leyendo, si la última lectura falló y por qué no cambió el modo. */
	const [estadoProactivo, setEstadoProactivo] = useState<EstadoProactivo | null>(null);
	const [leyendo, setLeyendo] = useState(false);
	const [falloProactivo, setFalloProactivo] = useState(false);
	const [errorModo, setErrorModo] = useState<string | null>(null);
	/** Los personajes del tutor (ticket 12g); null hasta que llegan. */
	const [personajes, setPersonajes] = useState<ListaPersonajes | null>(null);
	/** Sube al vencer la pausa, para volver a preguntar a la regla. */
	const [reloj, setReloj] = useState(0);

	/** Lo último escrito, la revisión guardada y si queda algo por guardar. */
	const actual = useRef<Cuaderno | null>(null);
	const revision = useRef(0);
	const pendiente = useRef(false);
	const temporizador = useRef<ReturnType<typeof setTimeout> | null>(null);
	const cola = useRef<Promise<void>>(Promise.resolve());
	/** Lo que el servidor tiene de la página, tal como lo vimos por última vez: para saber si un conflicto fue solo del margen o del
	 * estado de las notas, y de dónde sale el estado, la resolución y el enlace de cada nota (los escribe el servidor, no quien estudia). */
	const base = useRef<Cuaderno | null>(null);
	const [pasajes, setPasajes] = useState<Pasaje[] | null>(null);
	/** Lo que el tutor ya vio de cada párrafo, cuándo se tocó la página por última vez y cuándo acabó la última lectura. */
	const leidos = useRef<Record<string, string>>({});
	const ultimaEdicion = useRef<number | null>(null);
	const ultimaLectura = useRef<number | null>(null);
	/** Una sola lectura en vuelo, decidida en el mismo instante en que empieza y no cuando React repinta. */
	const leyendoRef = useRef(false);

	useEffect(() => {
		let vivo = true;
		llamarEstudio<Cuaderno[]>("cuadernos").then(async lista => {
			const c = lista.find(x => x.id === id);
			const v = await leerVinculables(c ? [c] : []);
			if (!vivo) return;
			setVinculables(v);
			if (!c) { setFalta("Este cuaderno no está en el espacio activo o se movió a la papelera."); return; }
			actual.current = c;
			revision.current = c.revision;
			base.current = c;
			setPasajes(pasajesDe(lista));
			// Lo que ya estaba al abrir cuenta como visto: el tutor solo lee lo que quien estudia escriba o cambie desde ahora.
			leidos.current = estadoInicialLectura(parrafosParaLeer(c.blocks));
			setCuaderno(c);
		}, (e: unknown) => { if (vivo) setFalta(mensaje(e)); });
		return () => { vivo = false; };
	}, [id]);

	/** Los comentarios los escribe el servidor: lo que devuelve (al comentar, descartar o guardar) trae la revisión nueva y
	 * sus comentarios, y nunca toca lo que quien estudia tiene en la página. Una respuesta más vieja que la que ya se conoce se ignora. */
	const adoptar = useCallback((nuevo: Cuaderno) => {
		if (nuevo.revision < revision.current) return;
		revision.current = nuevo.revision;
		const servidor = { comments: nuevo.comments, modo: nuevo.modo, aviso: nuevo.aviso, proposito: nuevo.proposito, tinta: nuevo.tinta, persona: nuevo.persona };
		if (actual.current) actual.current = { ...actual.current, ...servidor };
		setCuaderno(c => (c ? { ...c, ...servidor } : c));
	}, []);

	/** El servidor es quien escribe el estado, la resolución y el enlace de una nota: se ponen en la página que quien estudia tiene delante, sin
	 * tocar su texto, y quedan en `base`. Así ningún guardado con bloques viejos los quita (el guardado envía lo que hay en `actual`). */
	const adoptarEstadoDeNotas = useCallback((servidor: Cuaderno) => {
		base.current = servidor;
		if (actual.current) actual.current = { ...actual.current, blocks: conEstadoDelServidor(actual.current.blocks, servidor.blocks) };
		setCuaderno(c => (c ? { ...c, blocks: conEstadoDelServidor(c.blocks, servidor.blocks) } : c));
		adoptar(servidor);
	}, [adoptar]);

	/** Comentar, o resolver una nota, desde otra operación sube la revisión mientras un guardado va en camino: si lo único que cambió en
	 * el servidor es el margen o el estado de las notas, se adopta su revisión y el guardado se repite sobre lo que quien estudia tiene escrito,
	 * con el estado del servidor. Si cambió otra cosa de la página, no se repite y el conflicto se enseña. */
	const alinear = useCallback(async (): Promise<boolean> => {
		const lista = await llamarEstudio<Cuaderno[]>("cuadernos");
		const servidor = lista.find(x => x.id === id);
		if (!servidor || !base.current || huellaDeLoEscrito(servidor) !== huellaDeLoEscrito(base.current)) return false;
		adoptarEstadoDeNotas(servidor);
		return true;
	}, [id, adoptarEstadoDeNotas]);

	/** Repite un trabajo de escritura mientras el único motivo del conflicto sea ese: un comentario o el estado de una nota que acaba justo antes. */
	const reintentando = useCallback(async <T,>(trabajo: () => Promise<T>): Promise<T> => {
		for (let intento = 0; ; intento++) {
			try { return await trabajo(); } catch (e) {
				if (intento >= 3 || !/cambió mientras tanto/.test(mensaje(e)) || !(await alinear())) throw e;
			}
		}
	}, [alinear]);

	const guardar = useCallback((): Promise<void> => {
		if (temporizador.current) { clearTimeout(temporizador.current); temporizador.current = null; }
		cola.current = cola.current.catch(() => {}).then(async () => {
			if (!actual.current || !pendiente.current) return;
			pendiente.current = false;
			setGuardado({ tipo: "guardando" });
			try {
				// Lo que se envía se lee en cada intento: tras un conflicto, la página lleva ya el estado que escribió el servidor.
				const out = await reintentando(() => {
					const c = actual.current!;
					return llamarEstudio<Cuaderno>("guardar-cuaderno", {
						id: c.id, expectedRevision: revision.current, title: c.title, kind: c.kind, unitId: c.unitId, documentId: c.documentId, blocks: bloquesParaGuardar(c.blocks),
					});
				});
				base.current = out;
				adoptar(out);
				setGuardado(pendiente.current ? { tipo: "sin-guardar" } : { tipo: "guardado" });
			} catch (e) {
				pendiente.current = true;
				setGuardado({ tipo: "error", motivo: mensaje(e) });
				throw e;
			}
		});
		return cola.current;
	}, [reintentando, adoptar]);

	// Salir del editor (la barra, ⌘K, un enlace) guarda lo pendiente.
	useEffect(() => () => { if (pendiente.current) void guardar().catch(() => {}); }, [guardar]);

	const cambiar = (nuevo: Cuaderno) => {
		// Entre que llega el estado de una nota y el repintado, el editor puede mandar su copia anterior: el servidor manda sobre el estado.
		const c = base.current ? { ...nuevo, blocks: conEstadoDelServidor(nuevo.blocks, base.current.blocks) } : nuevo;
		actual.current = c;
		pendiente.current = true;
		ultimaEdicion.current = Date.now();
		voz.parar();
		setFalloProactivo(false);
		setCuaderno(c);
		setGuardado({ tipo: "sin-guardar" });
		if (temporizador.current) clearTimeout(temporizador.current);
		temporizador.current = setTimeout(() => { void guardar().catch(() => {}); }, RETARDO_GUARDADO);
	};

	/** Guarda antes de actuar; si guardar falla, el indicador lo dice y no se actúa. */
	const trasGuardar = async (accion: () => Promise<void>) => {
		setOcupado(true);
		try {
			await guardar();
			await accion();
		} catch (e) {
			setGuardado({ tipo: "error", motivo: mensaje(e) });
		}
		setOcupado(false);
	};

	/** Pide al tutor un comentario: guarda la página, para que lo que lee sea lo que quien estudia ve, y espera su respuesta. */
	const comentar = (ancla: AnclaComentario, tipo: TipoComentario, persona?: string) => {
		// La tarjeta que espera ya lleva la firma y la tinta de a quien se preguntó.
		const quien = personajes && actual.current ? (persona ? todos(personajes).find(p => p.id === persona) : personajeDeCuaderno(actual.current, personajes)) : undefined;
		const peticion: PeticionMargen = {
			id: `peticion-${Date.now()}-${Math.random().toString(36).slice(2)}`, anchor: ancla, kind: tipo, estado: "pensando",
			...(quien ? { firma: quien.nombre, ...(quien.tinta !== "acento" ? { tinta: colorDeTinta(quien.tinta) } : {}) } : {}),
		};
		setPeticiones(p => [...p, peticion]);
		void (async () => {
			try {
				await guardar();
				const out = await llamarEstudio<Cuaderno>("comentar-cuaderno", { id, anchor: ancla, kind: tipo, ...(persona ? { persona } : {}) });
				adoptar(out);
				setPeticiones(p => p.filter(x => x.id !== peticion.id));
			} catch (e) {
				setPeticiones(p => p.map(x => (x.id === peticion.id ? { ...x, estado: "error" as const, error: mensaje(e) } : x)));
			}
		})();
	};

	/** Una escritura breve va en la misma cola que los guardados, para que no se crucen; devuelve su resultado. */
	const enCola = <T,>(trabajo: () => Promise<T>): Promise<T> => {
		const hecho = cola.current.catch(() => {}).then(trabajo);
		cola.current = hecho.then(() => {}, () => {});
		return hecho;
	};

	const descartar = (comentarioId: string) => {
		void enCola(async () => adoptar(await llamarEstudio<Cuaderno>("descartar-comentario", { id, commentId: comentarioId })))
			.catch((e: unknown) => setGuardado({ tipo: "error", motivo: mensaje(e) }));
		setHilos(h => {
			const { [comentarioId]: _espera, ...espera } = h.espera;
			const { [comentarioId]: _borrador, ...borradores } = h.borradores;
			return { abierto: h.abierto === comentarioId ? null : h.abierto, borradores, espera };
		});
	};

	/* Propuestas del tutor (ticket 12d, ticket 24). La oferta es una superficie `OfertaDelMargen` que decide por su cuenta contra
	 * Estudio, sin turno; aquí solo se cuida la página de quien estudia. Aceptar una pregunta es lo único que escribe en ella, y solo porque
	 * él pulsó: antes se guarda lo suyo; el servidor inserta el bloque tras su párrafo y, con la respuesta, se mete el mismo bloque en la
	 * página que quien estudia tiene delante, sin tocar lo que haya escrito entre medias (que se guarda después, ya con el bloque). */
	const metiendoBloque = (out: Cuaderno, bloqueId: string) => {
		const i = out.blocks.findIndex(b => b.id === bloqueId);
		const nuevo = out.blocks[i];
		if (!nuevo || i === 0 || out.revision < revision.current) { adoptar(out); return; }
		const detras = out.blocks[i - 1]!.id;
		const insertar = (bloques: BloqueCuaderno[]) => {
			if (bloques.some(b => b.id === bloqueId)) return bloques;
			const j = bloques.findIndex(b => b.id === detras);
			return j === -1 ? [...bloques, nuevo] : [...bloques.slice(0, j + 1), nuevo, ...bloques.slice(j + 1)];
		};
		if (actual.current) actual.current = { ...actual.current, blocks: insertar(actual.current.blocks) };
		setCuaderno(c => (c ? { ...c, blocks: insertar(c.blocks) } : c));
		base.current = out;
		adoptar(out);
	};
	const deEstaPagina = (ofertaId: string) => ofertaId.startsWith(`${id}:`);
	const decisionesRef = useRef({ guardar, enCola, metiendoBloque, adoptar });
	decisionesRef.current = { guardar, enCola, metiendoBloque, adoptar };
	useEffect(() => {
		const antes = (e: Event) => {
			const d = (e as CustomEvent<DetalleDeAntesDeDecidir>).detail;
			if ((d.operacion !== "aceptar-propuesta" && d.operacion !== "quitar-dibujo") || !deEstaPagina(d.id)) return;
			// Guardar lo suyo (solo al aceptar, que mete un bloque en la página) y, en la misma cola, la decisión: ningún autoguardado
			// se cuela entre medias con la página sin el bloque. Quitar un dibujo no toca la página: solo espera su turno en la cola.
			if (d.operacion === "aceptar-propuesta") d.esperar.push(decisionesRef.current.guardar());
			d.enCola = decisionesRef.current.enCola;
		};
		const despues = (e: Event) => {
			const d = (e as CustomEvent<DetalleDeDecision>).detail;
			if ((d.operacion !== "aceptar-propuesta" && d.operacion !== "descartar-propuesta" && d.operacion !== "quitar-dibujo") || !deEstaPagina(d.id)) return;
			const out = d.resultado as Cuaderno | undefined;
			if (!out?.blocks) return;
			const [, comentarioId, propuestaId] = d.id.split(":");
			const p = out.comments?.find(c => c.id === comentarioId)?.propuestas?.find(x => x.id === propuestaId);
			if (d.operacion === "aceptar-propuesta" && p?.tipo === "recuperacion" && p.bloqueId) decisionesRef.current.metiendoBloque(out, p.bloqueId);
			else decisionesRef.current.adoptar(out);
		};
		window.addEventListener(EVENTO_ANTES_DE_DECIDIR, antes);
		window.addEventListener(EVENTO_DECISION, despues);
		return () => { window.removeEventListener(EVENTO_ANTES_DE_DECIDIR, antes); window.removeEventListener(EVENTO_DECISION, despues); };
	}, [id]);

	/** «Resolver», «Reabrir» y «Contrasta con…» (ticket 03 de marcas propias). Lo escrito se guarda antes, para que la nota exista en el
	 * servidor con su símbolo, y la operación va en la misma cola que los guardados, con la revisión que haya cuando le toque. Lo que
	 * devuelve el servidor se pone en la página sin tocar el texto; si falla, el indicador de guardado lo dice. */
	const operarNota = async (operacion: string, bloqueId: string, resto: Record<string, unknown> = {}): Promise<boolean> => {
		try {
			await guardar();
			const out = await enCola(() => reintentando(() => llamarEstudio<Cuaderno>(operacion, { notebookId: id, blockId: bloqueId, expectedRevision: revision.current, ...resto })));
			adoptarEstadoDeNotas(out);
			return true;
		} catch (e) {
			setGuardado({ tipo: "error", motivo: mensaje(e) });
			return false;
		}
	};

	/* Hilos (ticket 12c). Escribir y contestar son dos llamadas: lo de quien estudia queda guardado aunque el tutor falle, y
	 * «Reintentar» solo repite la respuesta. La respuesta llega al cuaderno tal y como esté entonces: editar la página
	 * mientras el tutor piensa no la pierde. */
	const esperar = (comentarioId: string, espera: EstadoHilos["espera"][string] | null) =>
		setHilos(h => {
			const { [comentarioId]: _quitada, ...resto } = h.espera;
			return { ...h, espera: espera ? { ...resto, [comentarioId]: espera } : resto };
		});

	/** Hilos con una llamada en curso: un doble clic en «Reintentar» no manda dos veces lo mismo. */
	const enVuelo = useRef(new Set<string>());
	/** Un comentario que ya no está (descartado) no deja error en su hilo. */
	const sigueVivo = (comentarioId: string) => actual.current?.comments?.some(x => x.id === comentarioId && x.state !== "descartado") ?? false;

	const contestar = async (comentarioId: string) => {
		esperar(comentarioId, { estado: "pensando" });
		try {
			await guardar();
			adoptar(await llamarEstudio<Cuaderno>("contestar-comentario", { id, commentId: comentarioId }));
			// Si quien estudia ya volvió a la nota, la respuesta llegó dentro de una marca cerrada: se avisa con un punto hasta que la abra.
			setHilos(h => conRespuestaNueva(h, comentarioId));
			esperar(comentarioId, null);
		} catch (e) {
			esperar(comentarioId, sigueVivo(comentarioId) ? { estado: "error", error: mensaje(e) } : null);
		}
	};

	const responder = async (comentarioId: string, texto: string) => {
		if (enVuelo.current.has(comentarioId)) return;
		enVuelo.current.add(comentarioId);
		try { await responderYContestar(comentarioId, texto); } finally { enVuelo.current.delete(comentarioId); }
	};

	const responderYContestar = async (comentarioId: string, texto: string) => {
		setHilos(h => ({ ...h, borradores: { ...h.borradores, [comentarioId]: "" } }));
		esperar(comentarioId, { estado: "pensando", pendiente: texto });
		try {
			adoptar(await enCola(() => llamarEstudio<Cuaderno>("responder-comentario", { id, commentId: comentarioId, text: texto })));
		} catch (e) {
			esperar(comentarioId, { estado: "error", error: mensaje(e), pendiente: texto });
			return;
		}
		await contestar(comentarioId);
	};

	const atender = (comentarioId: string): Promise<boolean> =>
		enCola(async () => { adoptar(await llamarEstudio<Cuaderno>("atender-comentario", { id, commentId: comentarioId })); return true; })
			.catch((e: unknown) => { setGuardado({ tipo: "error", motivo: mensaje(e) }); return false; });

	/* El modo proactivo (ticket 12e). La regla (`decidirLectura`) dice cuándo; Estudio impone los límites que protegen el
	 * gasto. Una lectura nunca mueve el foco ni abre un hilo: el comentario llega cerrado al margen. */
	useEffect(() => {
		let vivo = true;
		llamarEstudio<EstadoProactivo>("estado-proactivo").then(e => { if (vivo) setEstadoProactivo(e); }, () => { if (vivo) setErrorModo("No se pudo leer el estado del tutor: no comentará solo hasta que se recargue el cuaderno."); });
		return () => { vivo = false; };
	}, [id]);

	const leerParrafo = async (blockId: string) => {
		const c = actual.current;
		if (!c || leyendoRef.current) return;
		if (parrafosParaLeer(c.blocks).every(p => p.id !== blockId)) return;
		leyendoRef.current = true;
		setLeyendo(true);
		try {
			// El Estudio lee el cuaderno guardado: lo que el tutor lee es lo que quien estudia ve.
			await guardar();
			// Si quien estudia volvió a escribir mientras se guardaba, no es momento: la regla esperará a la siguiente pausa.
			if (Date.now() - (ultimaEdicion.current ?? 0) < CONFIG_PROACTIVA.pausaMs) return;
			const enviado = parrafosParaLeer(actual.current?.blocks ?? []).find(p => p.id === blockId)?.texto;
			if (enviado === undefined) return;
			const out = await llamarEstudio<LecturaProactiva>("lectura-proactiva", { id, blockId });
			adoptar(out.cuaderno);
			setEstadoProactivo(out.estado);
			// Sin comentario u omitida cuenta como leída: no se vuelve a pedir lo mismo. Solo un fallo espera a la siguiente pausa.
			if (out.resultado === "fallo") setFalloProactivo(true);
			else if (out.motivo !== "en-vuelo") leidos.current = { ...leidos.current, [blockId]: enviado };
		} catch {
			setFalloProactivo(true);
		} finally {
			ultimaLectura.current = Date.now();
			leyendoRef.current = false;
			setLeyendo(false);
		}
	};

	useEffect(() => {
		if (!cuaderno || !estadoProactivo) return;
		const decision = decidirLectura({
			ahora: Date.now(), ultimaEdicion: ultimaEdicion.current, ultimaLlamadaFin: ultimaLectura.current,
			parrafos: parrafosParaLeer(cuaderno.blocks), leidos: leidos.current, comentados: comentadosPorElTutor(cuaderno.comments),
			abiertos: abiertosSinAtender(cuaderno.comments), enVuelo: leyendo, fallo: falloProactivo,
			// El tope no entra aquí: lo comprueba Estudio, que además pasa el cuaderno a «Cuando se lo pido» con su aviso. Si lo bajara
			// el cliente solo, el cuaderno seguiría en «Lee y comenta solo» sin comentar y sin decir por qué.
			activo: (cuaderno.modo ?? "proactivo") === "proactivo" && estadoProactivo.modeloEconomico,
		});
		if (decision.accion === "leer") { void leerParrafo(decision.blockId); return; }
		if (decision.accion === "esperar") {
			const t = setTimeout(() => setReloj(n => n + 1), decision.enMs + 20);
			return () => clearTimeout(t);
		}
	}, [cuaderno, estadoProactivo, leyendo, falloProactivo, reloj]);

	const refrescarEstado = () => llamarEstudio<EstadoProactivo>("estado-proactivo").then(setEstadoProactivo, () => {});

	const cambiarModo = (modo: ModoCuaderno) => {
		setErrorModo(null);
		void enCola(async () => adoptar(await llamarEstudio<Cuaderno>("modo-cuaderno", { id, modo })))
			.then(() => {
				// Al volver a activarlo, lo escrito mientras estaba apagado no se lee de golpe: cuenta como visto.
				if (modo === "proactivo" && actual.current) leidos.current = estadoInicialLectura(parrafosParaLeer(actual.current.blocks));
				setFalloProactivo(false);
			})
			.catch((e: unknown) => setErrorModo(mensaje(e)))
			.finally(() => void refrescarEstado());
	};

	/** El propósito y la tinta. «Solo escucha» y salir de él cambian también el modo: lo que dice el servidor manda. */
	const fijarProposito = (cambio: CambioProposito) => {
		setErrorModo(null);
		voz.parar();
		const modoAntes = actual.current?.modo ?? "proactivo";
		void enCola(async () => adoptar(await llamarEstudio<Cuaderno>("proposito-cuaderno", { id, ...cambio })))
			.then(() => {
				// Si el tutor vuelve a leer, lo escrito mientras estaba apagado no se lee de golpe: cuenta como visto.
				if (modoAntes === "a-peticion" && (actual.current?.modo ?? "proactivo") === "proactivo" && actual.current) leidos.current = estadoInicialLectura(parrafosParaLeer(actual.current.blocks));
				setFalloProactivo(false);
			})
			.catch((e: unknown) => setErrorModo(mensaje(e)))
			.finally(() => void refrescarEstado());
	};

	/** Los personajes: se leen al abrir y tras cada cambio. Elegir el del cuaderno va por la cola, como el propósito. */
	const cargarPersonajes = useCallback(() => llamarEstudio<ListaPersonajes>("personajes").then(setPersonajes, () => {}), []);
	useEffect(() => { void cargarPersonajes(); }, [cargarPersonajes]);
	const elegirPersona = (personaId: string) => {
		void enCola(async () => adoptar(await llamarEstudio<Cuaderno>("persona-cuaderno", { id, persona: personaId })))
			.catch((e: unknown) => setErrorModo(mensaje(e)));
	};
	const guardarPersonaje = async (cambio: CambioPersonaje) => { await llamarEstudio("guardar-personaje", cambio); await cargarPersonajes(); };
	const borrarPersonaje = async (personaId: string) => { await llamarEstudio("borrar-personaje", { id: personaId }); await cargarPersonajes(); };

	const fijarTope = (tope: number) => {
		setErrorModo(null);
		llamarEstudio<EstadoProactivo>("tope-proactivo", { tope }).then(setEstadoProactivo, (e: unknown) => setErrorModo(mensaje(e)));
	};

	if (!cuaderno) {
		return (
			<div className="relative h-dvh overflow-y-auto font-prose">
				<BandaSuperior />
				<div className="mx-auto w-full max-w-2xl px-6 pt-14">
					<p className={cn("text-sm", falta ? "text-destructive" : "text-muted-foreground")} role={falta ? "alert" : undefined}>{falta ?? "Cargando…"}</p>
					{falta && <Button className="mt-4" size="sm" variant="outline" onClick={() => router.push(RUTA_CUADERNOS)}>Ir a Cuadernos</Button>}
				</div>
			</div>
		);
	}
	return (
		<div className="relative h-dvh overflow-y-auto font-prose">
			<div className="lh-drag absolute inset-x-0 top-0 h-13" aria-hidden="true" />
			<EditorCuadernoEstudio
				cuaderno={cuaderno}
				unidades={vinculables.unidades}
				documentos={vinculables.documentos}
				guardado={guardado}
				ocupado={ocupado}
				enfocarTitulo={nuevo}
				insertar={insertar}
				truncado={truncado}
				nota={nota}
				peticiones={peticiones}
				hilos={hilos}
				proactivo={{ estado: estadoProactivo, leyendo, error: errorModo }}
				personajes={personajes}
				voz={voz}
				pasajes={pasajes}
				dictar
				acciones={{
					resolverNota: (bloqueId, resolucion) => operarNota("resolver-nota", bloqueId, { resolucion }),
					reabrirNota: (bloqueId) => operarNota("reabrir-nota", bloqueId),
					enlazarNota: (bloqueId, destino) => operarNota("enlazar-nota", bloqueId, { contrasta: destino }),
					cambiar, comentar, descartar, atender, cambiarModo, fijarTope, fijarProposito, elegirPersona, guardarPersonaje, borrarPersonaje,
						abrirHilo: (comentarioId) => setHilos(h => ({ ...sinRespuestaNueva(h, comentarioId), abierto: comentarioId })),
						cerrarHilo: (comentarioId) => setHilos(h => (h.abierto === comentarioId ? { ...h, abierto: null } : h)),
						borradorHilo: (comentarioId, texto) => { voz.parar(); setHilos(h => ({ ...h, borradores: { ...h.borradores, [comentarioId]: texto } })); },
						responder: (comentarioId, texto) => void responder(comentarioId, texto),
						reintentarHilo: (comentarioId) => {
							const pendiente = hilos.espera[comentarioId]?.pendiente;
							if (pendiente) void responder(comentarioId, pendiente);
							else if (!enVuelo.current.has(comentarioId)) {
								enVuelo.current.add(comentarioId);
								void contestar(comentarioId).finally(() => enVuelo.current.delete(comentarioId));
							}
						},
					cerrarPeticion: (peticionId) => setPeticiones(p => p.filter(x => x.id !== peticionId)),
					navegar: (ruta) => router.push(ruta),
					exportarMarkdown: () => void trasGuardar(async () => {
						const out = await llamarEstudio<{ filename: string; text: string }>("exportar-markdown", { id });
						descargar(out.filename, out.text, "text/markdown");
					}),
					exportarAnki: () => void trasGuardar(async () => {
						const out = await llamarEstudio<{ filename: string; text: string; count: number }>("exportar-anki", { id });
						if (out.count) descargar(out.filename, out.text); else setGuardado({ tipo: "aviso", texto: "No hay preguntas completas que exportar." });
					}),
					borrar: () => {
						void confirmar({
							titulo: `¿Mover «${cuaderno.title}» a la papelera?`,
							descripcion: "Sale de Cuadernos y de su unidad; el archivo queda en la papelera de los datos de Estudio.",
							confirmar: "Mover a la papelera",
							destructiva: true,
						}).then(acepta => {
							if (!acepta) return;
							void trasGuardar(async () => {
								await llamarEstudio("borrar-cuaderno", { id, expectedRevision: revision.current });
								router.push(RUTA_CUADERNOS);
							});
						});
					},
					practicar: (bloqueId) => {
						const unitId = actual.current?.unitId;
						if (!unitId) return;
						void trasGuardar(async () => {
							router.push(rutaPracticar(unitId, { pregunta: { cuaderno: id, bloque: bloqueId }, volver: rutaCuaderno(id) }));
						});
					},
				}}
			/>
			{dialogo}
		</div>
	);
}
