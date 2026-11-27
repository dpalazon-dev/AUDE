"use client";

/**
 * Caja de texto de estudio «a lo Notion»: el Markdown se pinta al escribirlo (`# `, `- `, `**x**`, `$x^2$`…) y `/` abre un
 * menú con los bloques. Lo que entra y lo que sale es Markdown en texto: los datos y las operaciones no cambian.
 *
 * Por dentro es TipTap v3 (ProseMirror) con `@tiptap/markdown`. El contenido que entiende lo fija
 * `editor-markdown-nucleo.ts` (StarterKit + fórmulas KaTeX como `$…$` / `$$…$$`); aquí está la interfaz: el menú «/», el
 * recuadro para pedir una URL o una fórmula (sin `window.prompt`, que Electron no tiene), el límite de caracteres y el
 * pintado en servidor.
 *
 * Qué Markdown no hace ida y vuelta: lo que StarterKit no conoce (tablas, imágenes, listas de tareas) se pierde o se
 * degrada al abrirlo en el editor. Las cajas que lo usan (volcado, respuesta de práctica) no lo producen.
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Extension, type Editor } from "@tiptap/core";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import type { Node as NodoPM } from "@tiptap/pm/model";
import { EditorContent, useEditor } from "@tiptap/react";
import { Markdown } from "@tiptap/markdown";
import { Placeholder } from "@tiptap/extensions";
import Suggestion from "@tiptap/suggestion";
import { cn } from "@/lib/utils";
import {
	COMANDOS_BASE, extensionesDeContenido, filtrarComandos, sinParrafosVaciosFinales,
	type ComandoBarra, type OpcionesPedirTexto, type PedirTexto, type ReglasMarkdown,
} from "./editor-markdown-nucleo";

export { filtrarComandos, COMANDOS_BASE };
export type { ComandoBarra, OpcionesPedirTexto, PedirTexto, ReglasMarkdown };

export interface EditorMarkdownProps {
	/** El Markdown de la caja. Si cambia desde fuera (p. ej. al recuperar un borrador) el editor se actualiza sin bucles. */
	valor: string;
	/** Se llama con el Markdown tras cada cambio hecho en el editor (y con el editor, por si hace falta mirar el documento). */
	alCambiar(md: string, editor: Editor): void;
	id?: string;
	/** El nombre accesible de la caja. */
	etiqueta: string;
	/** Se ve con la caja vacía, en varias líneas si las lleva. */
	placeholder?: string;
	deshabilitado?: boolean;
	autoFocus?: boolean;
	/** El contenedor (el que desplaza si el texto crece). */
	className?: string;
	/** El área editable: relleno, tamaño y alto mínimo del texto. */
	claseContenido?: string;
	/** Bloques propios para el menú «/», tras los básicos. */
	comandosExtra?: ComandoBarra[];
	/** Entrega el editor de TipTap (y `null` al desmontar), p. ej. para una barra de formato. */
	editorRef?: (editor: Editor | null) => void;
	/** Tope de caracteres de Markdown: lo que lo superaría se rechaza y se avisa con `alSuperarLimite`. */
	maxCaracteres?: number;
	alSuperarLimite?(): void;
	/**
	 * Una tecla antes que las del editor (Intro, Retroceso, flechas…). Si devuelve `true` la tecla está atendida y TipTap no la ve.
	 * No se llama mientras el menú «/» está abierto con opciones: ese menú se queda las flechas, Intro, Tab y Escape.
	 */
	alTecla?(editor: Editor, evento: KeyboardEvent): boolean;
	/** Trozos del documento que pintar encima (clase, estilo, tooltip…); se recalculan al cambiar el documento o `claveDecoracion`. */
	decorar?(doc: NodoPM): { from: number; to: number; attrs: Record<string, string> }[];
	claveDecoracion?: string;
	/** La selección cambió (se movió el cursor o se seleccionó texto). */
	alSeleccionar?(editor: Editor): void;
	/** El editor ganó o perdió el foco; `relacionado` es adonde va (o de donde viene) el foco. */
	alEnfocar?(dentro: boolean, relacionado: EventTarget | null): void;
	/** Para guardar un Markdown que el editor no entiende igual: lo que se le da a leer, y lo que sale de él. */
	aEditor?(md: string): string;
	deEditor?(md: string): string;
	/** El contenido de la caja en servidor y en el primer pintado, antes de que monte el editor (por defecto, el texto). */
	previo?(valor: string): ReactNode;
	/** La ayuda de la caja vacía se ve siempre, no solo con el cursor dentro. */
	ayudaSiempre?: boolean;
	/** Sin el párrafo vacío que TipTap deja al final tras un título o una lista (la caja del cuaderno, donde Intro parte el bloque). */
	sinNodoFinal?: boolean;
	/** Reglas de Markdown propias de la caja (atajos y entradas del menú «/»); se leen al montar. Sin ellas, el Markdown de siempre. */
	reglasMarkdown?: ReglasMarkdown;
}

/** El Markdown del editor sin los saltos de línea finales (el párrafo vacío tras un bloque no es contenido). */
const aMarkdown = (e: Editor) => (e.markdown?.serialize(sinParrafosVaciosFinales(e.getJSON())) ?? e.getMarkdown()).replace(/\n+$/, "");

const CLAVE_DECORACION = new PluginKey<DecorationSet>("decoracionesExternas");

const AYUDA_BLOQUES = "Escribe «/» para ver los bloques";

/** El editor guarda aquí cómo pedir un texto, para que la barra de formato y los comandos usen el mismo recuadro. */
interface AlmacenEntrada { pedir: PedirTexto | null }
const EntradaTexto = Extension.create<Record<string, never>, AlmacenEntrada>({
	name: "entradaTexto",
	addStorage() { return { pedir: null }; },
});

/** Pide un texto corto junto al cursor (una URL, una fórmula). Sin recuadro montado (SSR, pruebas) no hace nada. */
export function pedirTextoEn(editor: Editor, opciones: OpcionesPedirTexto, alAceptar: (valor: string) => void) {
	(editor.storage as unknown as { entradaTexto?: AlmacenEntrada }).entradaTexto?.pedir?.(opciones, alAceptar);
}

/** Pone, cambia o quita (con la dirección vacía) el enlace de la selección; sin selección inserta la dirección como texto. */
export function editarEnlace(editor: Editor) {
	const previo = editor.getAttributes("link").href as string | undefined;
	pedirTextoEn(editor, { etiqueta: "Dirección del enlace", inicial: previo ?? "", boton: "Aplicar", ejemplo: "https://…" }, (dato) => {
		const d = dato.trim();
		const cadena = editor.chain().focus();
		if (!d) { cadena.extendMarkRange("link").unsetLink().run(); return; }
		const href = /^[a-z][a-z0-9+.-]*:/i.test(d) || d.startsWith("/") || d.startsWith("#") ? d : `https://${d}`;
		if (editor.state.selection.empty && !editor.isActive("link")) {
			cadena.insertContent({ type: "text", text: d, marks: [{ type: "link", attrs: { href } }] }).run();
		} else cadena.extendMarkRange("link").setLink({ href }).run();
	});
}

interface EstadoMenu { items: ComandoBarra[]; indice: number; elegir(c: ComandoBarra): void; rect(): DOMRect | null }
interface EstadoEntrada { opciones: OpcionesPedirTexto; alAceptar(valor: string): void; left: number; top: number }

export function EditorMarkdown({
	valor, alCambiar, id, etiqueta, placeholder, deshabilitado = false, autoFocus = false, className, claseContenido,
	comandosExtra, editorRef, maxCaracteres, alSuperarLimite, alTecla, decorar, claveDecoracion, alSeleccionar, alEnfocar, aEditor, deEditor, previo, ayudaSiempre, sinNodoFinal, reglasMarkdown,
}: EditorMarkdownProps) {
	const idMenu = `${id ?? "editor-markdown"}-menu`;
	const caja = cn("editor-md lh-prose outline-none", claseContenido);
	const [menu, setMenu] = useState<EstadoMenu | null>(null);
	const [entrada, setEntrada] = useState<EstadoEntrada | null>(null);

	// Lo que cambia entre renders y las extensiones (que se crean una sola vez) deben leer al día.
	const vivo = useRef({ alCambiar, comandosExtra, maxCaracteres, alSuperarLimite, placeholder, alTecla, decorar, alSeleccionar, alEnfocar, aEditor, deEditor, menu: null as EstadoMenu | null });
	vivo.current = { ...vivo.current, alCambiar, comandosExtra, maxCaracteres, alSuperarLimite, placeholder, alTecla, decorar, alSeleccionar, alEnfocar, aEditor, deEditor };
	const entrante = (md: string) => (vivo.current.aEditor ? vivo.current.aEditor(md) : md);
	const saliente = (md: string) => (vivo.current.deEditor ? vivo.current.deEditor(md) : md);
	const ultimo = useRef(valor);
	const longitud = useRef(valor.length);
	const instancia = useRef<Editor | null>(null);

	const pedir: PedirTexto = (opciones, alAceptar) => {
		const ed = instancia.current;
		if (!ed) return;
		let left = 16, top = 16;
		try {
			const c = ed.view.coordsAtPos(ed.state.selection.from);
			left = Math.max(8, Math.min(c.left, window.innerWidth - 340));
			top = Math.min(c.bottom + 6, window.innerHeight - 150);
		} catch { /* sin geometría, arriba a la izquierda */ }
		setEntrada({ opciones, alAceptar, left, top });
	};
	const pedirRef = useRef(pedir);
	pedirRef.current = pedir;

	const [extensiones] = useState(() => [
		...extensionesDeContenido({
			enLinea: (latex, pos) => pedirRef.current({ etiqueta: "Fórmula en línea (LaTeX)", inicial: latex, boton: "Aplicar" }, (nuevo) => {
				const n = nuevo.trim();
				if (n) instancia.current?.commands.updateInlineMath({ latex: n, pos });
				else instancia.current?.commands.deleteInlineMath({ pos });
			}),
			bloque: (latex, pos) => pedirRef.current({ etiqueta: "Fórmula (LaTeX)", inicial: latex, boton: "Aplicar" }, (nuevo) => {
				const n = nuevo.trim();
				if (n) instancia.current?.commands.updateBlockMath({ latex: n, pos });
				else instancia.current?.commands.deleteBlockMath({ pos });
			}),
		}, { nodoFinal: !sinNodoFinal, reglas: reglasMarkdown }),
		Markdown,
		EntradaTexto,
		Placeholder.configure({
			// Caja vacía: el texto de ayuda de quien la usa. En una línea vacía de un texto ya escrito: cómo abrir el menú.
			placeholder: ({ editor }) => (editor.isEmpty ? vivo.current.placeholder ?? AYUDA_BLOQUES : ayudaSiempre ? "" : AYUDA_BLOQUES),
			showOnlyCurrent: !ayudaSiempre,
		}),
		Extension.create({
			name: "decoracionesExternas",
			addProseMirrorPlugins() {
				const construir = (doc: NodoPM) => {
					const tramos = vivo.current.decorar?.(doc) ?? [];
					return tramos.length ? DecorationSet.create(doc, tramos.map(t => Decoration.inline(t.from, t.to, t.attrs))) : DecorationSet.empty;
				};
				return [new Plugin<DecorationSet>({
					key: CLAVE_DECORACION,
					state: {
						init: (_, estado) => construir(estado.doc),
						apply: (tr, previo, _antes, estado) => (tr.docChanged || tr.getMeta(CLAVE_DECORACION) ? construir(estado.doc) : previo),
					},
					props: { decorations: (estado) => CLAVE_DECORACION.getState(estado) },
				})];
			},
		}),
		Extension.create({
			name: "limiteMarkdown",
			addProseMirrorPlugins() {
				return [new Plugin({
					key: new PluginKey("limiteMarkdown"),
					filterTransaction: (tr) => {
						const max = vivo.current.maxCaracteres;
						const ed = instancia.current;
						if (!max || !ed || !tr.docChanged || tr.getMeta("preventUpdate")) return true;
						const md = (ed.markdown?.serialize(tr.doc.toJSON()) ?? "").replace(/\n+$/, "");
						if (md.length <= max || md.length <= longitud.current) return true;
						vivo.current.alSuperarLimite?.();
						return false;
					},
				})];
			},
		}),
		Extension.create({
			name: "menuBloques",
			addProseMirrorPlugins() {
				return [Suggestion<ComandoBarra, ComandoBarra>({
					editor: this.editor,
					pluginKey: new PluginKey("menuBloques"),
					char: "/",
					allowSpaces: true,
					// En un bloque de código la barra es texto.
					allow: ({ state, range }) => !state.doc.resolve(range.from).parent.type.spec.code,
					items: ({ query }) => filtrarComandos([...COMANDOS_BASE.filter(c => !reglasMarkdown?.ocultarComandos?.includes(c.id)), ...(vivo.current.comandosExtra ?? [])], query),
					command: ({ editor, range, props: comando }) => {
						editor.chain().focus().deleteRange(range).run();
						comando.ejecutar(editor, pedirRef.current);
					},
					render: () => {
						const ver = (props: { items: ComandoBarra[]; command(c: ComandoBarra): void; clientRect?: (() => DOMRect | null) | null }, indice: number) => {
							const nuevo = { items: props.items, indice, elegir: props.command, rect: () => props.clientRect?.() ?? null };
							vivo.current.menu = nuevo;
							setMenu(nuevo);
						};
						return {
							onStart: (props) => ver(props, 0),
							// Al escribir más tras «/» la lista cambia: la selección vuelve al primero.
							onUpdate: (props) => ver(props, props.items.length === vivo.current.menu?.items.length && props.items.every((c, i) => c.id === vivo.current.menu?.items[i]?.id) ? vivo.current.menu.indice : 0),
							onExit: () => { vivo.current.menu = null; setMenu(null); },
							onKeyDown: ({ event }) => {
								const m = vivo.current.menu;
								if (!m || m.items.length === 0) return false;
								const mover = (d: number) => {
									const nuevo = { ...m, indice: (m.indice + d + m.items.length) % m.items.length };
									vivo.current.menu = nuevo;
									setMenu(nuevo);
									return true;
								};
								if (event.key === "ArrowDown") return mover(1);
								if (event.key === "ArrowUp") return mover(-1);
								if (event.key === "Enter" || event.key === "Tab") { const c = m.items[m.indice]; if (c) m.elegir(c); return true; }
								return false;
							},
						};
					},
				})];
			},
		}),
	]);

	// Una tecla del que usa el editor va antes que las de TipTap, salvo con el menú «/» abierto: ese se queda las suyas.
	const alTeclaPropia = (view: { dom: HTMLElement }, evento: KeyboardEvent) => {
		const ed = (view.dom as HTMLElement & { editor?: Editor }).editor;
		if (!ed || !vivo.current.alTecla || (vivo.current.menu && vivo.current.menu.items.length > 0)) return false;
		return vivo.current.alTecla(ed, evento);
	};
	const editor = useEditor({
		immediatelyRender: false,
		shouldRerenderOnTransaction: false,
		extensions: extensiones,
		content: entrante(valor),
		contentType: "markdown",
		editable: !deshabilitado,
		autofocus: autoFocus ? "end" : false,
		editorProps: {
			attributes: {
				...(id ? { id } : {}),
				class: caja,
				role: "textbox",
				"aria-multiline": "true",
				"aria-label": etiqueta,
				"aria-controls": idMenu,
				"aria-haspopup": "listbox",
				spellcheck: "true",
			},
			handleKeyDown: alTeclaPropia,
		},
		onUpdate: ({ editor: e }) => {
			const md = saliente(aMarkdown(e));
			// Cambios del documento que no cambian el texto (el párrafo vacío que TipTap deja tras un título o una lista) no avisan.
			if (md === ultimo.current) return;
			ultimo.current = md;
			longitud.current = md.length;
			vivo.current.alCambiar(md, e);
		},
		onSelectionUpdate: ({ editor: e }) => vivo.current.alSeleccionar?.(e),
		onFocus: ({ event }) => vivo.current.alEnfocar?.(true, (event as FocusEvent).relatedTarget),
		onBlur: ({ event }) => vivo.current.alEnfocar?.(false, (event as FocusEvent).relatedTarget),
	});
	instancia.current = editor;

	useEffect(() => {
		if (!editor) return;
		editorRef?.(editor);
		(editor.storage as unknown as { entradaTexto: AlmacenEntrada }).entradaTexto.pedir = (o, a) => pedirRef.current(o, a);
		return () => editorRef?.(null);
	}, [editor, editorRef]);

	useEffect(() => { editor?.setEditable(!deshabilitado, false); }, [editor, deshabilitado]);

	useEffect(() => {
		editor?.setOptions({ editorProps: { attributes: { ...(id ? { id } : {}), class: caja, role: "textbox", "aria-multiline": "true", "aria-label": etiqueta, "aria-controls": idMenu, "aria-haspopup": "listbox", "aria-disabled": deshabilitado ? "true" : "false" }, handleKeyDown: alTeclaPropia } });
	}, [editor, id, etiqueta, idMenu, deshabilitado, caja]);

	// Un valor de fuera (borrador recuperado, vaciado tras confirmar) sustituye el contenido sin emitir cambios.
	useEffect(() => {
		if (!editor || valor === ultimo.current) return;
		ultimo.current = valor;
		longitud.current = valor.length;
		editor.commands.setContent(entrante(valor), { contentType: "markdown", emitUpdate: false });
	}, [editor, valor]);

	// Cambia lo que hay que pintar encima sin cambiar el documento (una frase comentada, la tinta…): se vuelve a calcular.
	useEffect(() => {
		if (!editor || editor.isDestroyed) return;
		editor.view.dispatch(editor.state.tr.setMeta(CLAVE_DECORACION, true));
	}, [editor, claveDecoracion]);

	// La opción activa del menú, para lectores de pantalla.
	const activa = menu && menu.items.length > 0 ? `${idMenu}-${menu.items[menu.indice]?.id}` : null;
	useEffect(() => {
		const dom = editor?.view.dom;
		if (!dom) return;
		if (activa) { dom.setAttribute("aria-activedescendant", activa); dom.setAttribute("aria-expanded", "true"); }
		else { dom.removeAttribute("aria-activedescendant"); dom.setAttribute("aria-expanded", "false"); }
	}, [editor, activa]);

	return (
		<div
			className={cn("relative cursor-text focus-within:[&_.ProseMirror]:outline-none", className)}
			onMouseDown={(e) => {
				// Pulsar en el hueco de la caja (fuera del texto) pone el cursor al final.
				if (editor && !deshabilitado && e.target === e.currentTarget) { e.preventDefault(); editor.commands.focus("end"); }
			}}
		>
			{editor ? (
				<EditorContent editor={editor} className="contents" />
			) : (
				// Servidor y primer pintado: el mismo recuadro, con su nombre accesible y la ayuda, hasta que el editor monta.
				<div id={id} role="textbox" aria-multiline="true" aria-label={etiqueta} aria-disabled={deshabilitado || undefined} data-editor-markdown="ssr" className={cn(caja, "whitespace-pre-wrap")}>
					{valor ? <p>{previo ? previo(valor) : valor}</p> : placeholder ? <p className="text-muted-foreground">{placeholder}</p> : <p className="text-muted-foreground">{AYUDA_BLOQUES}</p>}
				</div>
			)}
			{menu && menu.items.length > 0 && <MenuBloques idMenu={idMenu} menu={menu} alMover={(indice) => { const n = { ...menu, indice }; vivo.current.menu = n; setMenu(n); }} />}
			{entrada && <RecuadroTexto entrada={entrada} alCerrar={() => { setEntrada(null); editor?.commands.focus(); }} />}
		</div>
	);
}

function MenuBloques({ idMenu, menu, alMover }: { idMenu: string; menu: EstadoMenu; alMover(indice: number): void }) {
	const lista = useRef<HTMLUListElement>(null);
	useEffect(() => {
		lista.current?.querySelector<HTMLElement>('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" });
	}, [menu.indice]);
	// La posición se recalcula al desplazar la página o cambiar el tamaño: el menú sigue al cursor.
	const [, repintar] = useState(0);
	useEffect(() => {
		const f = () => repintar(n => n + 1);
		window.addEventListener("scroll", f, true);
		window.addEventListener("resize", f);
		return () => { window.removeEventListener("scroll", f, true); window.removeEventListener("resize", f); };
	}, []);
	const r = menu.rect();
	const abajo = r ? r.bottom + 6 : 0;
	// Sin sitio debajo, el menú se abre hacia arriba.
	const arriba = r && abajo + 300 > window.innerHeight && r.top > 300;
	const estilo = r ? {
		left: Math.max(8, Math.min(r.left, window.innerWidth - 296)),
		...(arriba ? { bottom: window.innerHeight - r.top + 6 } : { top: abajo }),
	} : { left: 8, top: 8 };
	return createPortal(
		<ul
			ref={lista} id={idMenu} role="listbox" aria-label="Bloques disponibles" style={estilo}
			// El menú no roba el foco al editor.
			onMouseDown={(e) => e.preventDefault()}
			className="fixed z-50 max-h-72 w-72 overflow-y-auto rounded-xl border border-border bg-popover p-1 text-popover-foreground shadow-lg"
		>
			{menu.items.map((c, i) => {
				const Icono = c.icono;
				const activo = i === menu.indice;
				return (
					<li
						key={c.id} id={`${idMenu}-${c.id}`} role="option" aria-selected={activo}
						onMouseMove={() => { if (!activo) alMover(i); }}
						onClick={() => menu.elegir(c)}
						className={cn("flex cursor-pointer items-center gap-3 rounded-lg px-2.5 py-1.5", activo && "bg-accent text-accent-foreground")}
					>
						<span aria-hidden="true" className="flex size-8 shrink-0 items-center justify-center rounded-md border border-border bg-background"><Icono className="size-4" /></span>
						<span className="min-w-0">
							<span className="block truncate text-sm font-medium">{c.titulo}</span>
							<span className="block truncate text-xs text-muted-foreground">{c.descripcion}</span>
						</span>
					</li>
				);
			})}
		</ul>,
		document.body,
	);
}

/** El recuadro que pide una URL o una fórmula: Intro acepta, Escape cancela. */
function RecuadroTexto({ entrada, alCerrar }: { entrada: EstadoEntrada; alCerrar(): void }) {
	const { opciones, alAceptar, left, top } = entrada;
	const [texto, setTexto] = useState(opciones.inicial ?? "");
	const campo = useRef<HTMLInputElement>(null);
	useEffect(() => { campo.current?.focus(); campo.current?.select(); }, []);
	const aceptar = () => { alCerrar(); alAceptar(texto); };
	const idCampo = "editor-markdown-entrada";
	return createPortal(
		<div
			role="dialog" aria-label={opciones.etiqueta} style={{ left, top }}
			onKeyDown={(e) => {
				e.stopPropagation();
				if (e.key === "Enter") { e.preventDefault(); aceptar(); }
				else if (e.key === "Escape") { e.preventDefault(); alCerrar(); }
			}}
			className="fixed z-50 w-80 rounded-xl border border-border bg-popover p-3 text-popover-foreground shadow-lg"
		>
			<>
					<label htmlFor={idCampo} className="mb-1.5 block text-xs font-medium text-muted-foreground">{opciones.etiqueta}</label>
					<input
						id={idCampo} ref={campo} value={texto} onChange={(e) => setTexto(e.target.value)} placeholder={opciones.ejemplo}
						spellCheck={false} autoComplete="off"
						className="h-9 w-full rounded-md border border-border bg-background px-2.5 font-mono text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
					/>
					<div className="mt-2.5 flex justify-end gap-2">
						<button type="button" onClick={alCerrar} className="h-8 rounded-md px-3 text-sm text-muted-foreground hover:bg-accent">Cancelar</button>
						<button type="button" onClick={aceptar} className="h-8 rounded-md bg-primary px-3 text-sm font-medium text-primary-foreground">{opciones.boton ?? "Aceptar"}</button>
					</div>
			</>
		</div>,
		document.body,
	);
}
