/**
 * Lo que el editor de Markdown necesita y no depende del DOM: las extensiones de TipTap (con las fórmulas a `$…$`) y el
 * catálogo de bloques del menú «/» con su filtro. Se separa de `editor-markdown.tsx` para probar la ida y vuelta
 * Markdown → documento → Markdown en Node, sin navegador (`MarkdownManager` no necesita vista).
 */
import {
	CodeIcon, Heading1Icon, Heading2Icon, Heading3Icon, ListIcon, ListOrderedIcon, MinusIcon, PilcrowIcon, QuoteIcon,
	SigmaIcon, SquareSigmaIcon, type LucideIcon,
} from "lucide-react";
import { InputRule, wrappingInputRule, type Editor, type Extensions, type JSONContent } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { BulletList } from "@tiptap/extension-list";
import { BlockMath, InlineMath } from "@tiptap/extension-mathematics";

/** Pide un texto corto (una URL, una fórmula) en un recuadro junto al cursor; el editor lo pinta. */
export interface OpcionesPedirTexto { etiqueta: string; inicial?: string; boton?: string; ejemplo?: string }
export type PedirTexto = (opciones: OpcionesPedirTexto, alAceptar: (valor: string) => void) => void;

/** Una entrada del menú «/»: lo que se ve y lo que hace sobre el editor. */
export interface ComandoBarra {
	id: string;
	titulo: string;
	descripcion: string;
	icono: LucideIcon;
	/** Otras palabras con las que también se encuentra («h1», «lista»…). */
	alias?: string[];
	ejecutar(editor: Editor, pedir: PedirTexto): void;
}

const sinTildes = (texto: string) => texto.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/**
 * Filtra los comandos por el texto escrito tras «/»: sin tildes ni mayúsculas, por título o alias. Primero los que
 * empiezan por la consulta, después los que la contienen, conservando el orden del catálogo dentro de cada grupo.
 */
export function filtrarComandos<T extends { titulo: string; alias?: string[] }>(comandos: readonly T[], consulta: string): T[] {
	const q = sinTildes(consulta).trim();
	if (!q) return [...comandos];
	const empieza: T[] = [], contiene: T[] = [];
	for (const c of comandos) {
		const nombres = [c.titulo, ...(c.alias ?? [])].map(sinTildes);
		if (nombres.some(n => n.startsWith(q) || n.split(/\s+/).some(p => p.startsWith(q)))) empieza.push(c);
		else if (nombres.some(n => n.includes(q))) contiene.push(c);
	}
	return [...empieza, ...contiene];
}

/** Inserta una fórmula tras pedirla: vacía o cancelada no hace nada. */
const formula = (bloque: boolean) => (editor: Editor, pedir: PedirTexto) => {
	pedir({ etiqueta: bloque ? "Fórmula (LaTeX)" : "Fórmula en línea (LaTeX)", boton: "Insertar", ejemplo: "x^2 + y^2 = z^2" }, (latex) => {
		const l = latex.trim();
		if (!l) return;
		if (bloque) editor.chain().focus().insertBlockMath({ latex: l }).run();
		else editor.chain().focus().insertInlineMath({ latex: l }).run();
	});
};

export const COMANDOS_BASE: readonly ComandoBarra[] = [
	{ id: "texto", titulo: "Texto", descripcion: "Un párrafo normal", icono: PilcrowIcon, alias: ["parrafo", "normal"], ejecutar: (e) => { e.chain().focus().setParagraph().run(); } },
	{ id: "titulo-1", titulo: "Título 1", descripcion: "Encabezado grande", icono: Heading1Icon, alias: ["h1", "titulo", "encabezado"], ejecutar: (e) => { e.chain().focus().setHeading({ level: 1 }).run(); } },
	{ id: "titulo-2", titulo: "Título 2", descripcion: "Encabezado mediano", icono: Heading2Icon, alias: ["h2", "subtitulo", "encabezado"], ejecutar: (e) => { e.chain().focus().setHeading({ level: 2 }).run(); } },
	{ id: "titulo-3", titulo: "Título 3", descripcion: "Encabezado pequeño", icono: Heading3Icon, alias: ["h3", "encabezado"], ejecutar: (e) => { e.chain().focus().setHeading({ level: 3 }).run(); } },
	{ id: "lista", titulo: "Lista con viñetas", descripcion: "Una lista sencilla", icono: ListIcon, alias: ["bullets", "puntos", "ul"], ejecutar: (e) => { e.chain().focus().toggleBulletList().run(); } },
	{ id: "lista-numerada", titulo: "Lista numerada", descripcion: "Una lista con orden", icono: ListOrderedIcon, alias: ["numeros", "ol"], ejecutar: (e) => { e.chain().focus().toggleOrderedList().run(); } },
	{ id: "cita", titulo: "Cita", descripcion: "Destaca un fragmento", icono: QuoteIcon, alias: ["blockquote"], ejecutar: (e) => { e.chain().focus().toggleBlockquote().run(); } },
	{ id: "codigo", titulo: "Código", descripcion: "Un bloque de código", icono: CodeIcon, alias: ["code", "programa"], ejecutar: (e) => { e.chain().focus().toggleCodeBlock().run(); } },
	{ id: "formula", titulo: "Fórmula (bloque $$)", descripcion: "Una fórmula en su propia línea", icono: SquareSigmaIcon, alias: ["matematicas", "latex", "ecuacion", "mates"], ejecutar: formula(true) },
	{ id: "formula-linea", titulo: "Fórmula en línea", descripcion: "Una fórmula dentro del texto", icono: SigmaIcon, alias: ["matematicas", "latex", "ecuacion", "mates"], ejecutar: formula(false) },
	{ id: "separador", titulo: "Separador", descripcion: "Una línea horizontal", icono: MinusIcon, alias: ["linea", "divisor", "hr"], ejecutar: (e) => { e.chain().focus().setHorizontalRule().run(); } },
];

/* ---------- Fórmulas: `$…$` en línea y `$$…$$` en bloque, como el resto de la aplicación ---------- */

/**
 * Una fórmula en línea es `$…$` sin espacio tras el primero ni antes del último, y sin dígito tras el último: así
 * «cuesta $5 y $6» sigue siendo texto (la regla de Pandoc). El tokenizador de la extensión oficial no lo exigía y se
 * comía esos dólares.
 */
const FORMULA_EN_LINEA = /^\$([^\s$](?:[^$\n]*[^\s$])?)\$(?![\d$])/;

const EscapeFormula = {
	/** Tras `\` la marca no abre una fórmula. */
	delimitaEscapado: (src: string, i: number) => i > 0 && src[i - 1] === "\\",
};

export const FormulaEnLinea = InlineMath.extend({
	markdownTokenizer: {
		name: "inlineMath",
		level: "inline" as const,
		start: (src: string) => {
			let i = src.indexOf("$");
			while (i !== -1) {
				if (!EscapeFormula.delimitaEscapado(src, i) && FORMULA_EN_LINEA.test(src.slice(i))) return i;
				i = src.indexOf("$", i + 1);
			}
			return -1;
		},
		tokenize: (src: string) => {
			const m = FORMULA_EN_LINEA.exec(src);
			return m ? { type: "inlineMath", raw: m[0], latex: m[1] } : undefined;
		},
	},
	addInputRules() {
		// Al escribir el `$` que cierra: `$x^2$` se vuelve fórmula. Un `$` precedido de otro `$` es del bloque.
		return [new InputRule({
			find: (texto: string) => {
				const m = /\$([^\s$](?:[^$\n]*[^\s$])?)\$$/.exec(texto);
				if (!m || (m.index > 0 && (texto[m.index - 1] === "$" || texto[m.index - 1] === "\\"))) return null;
				return { index: m.index, text: m[0], data: { latex: m[1] } };
			},
			handler: ({ state, range, match }) => {
				const latex = (match as unknown as { data?: { latex?: string } }).data?.latex;
				if (typeof latex !== "string") return null;
				state.tr.replaceWith(range.from, range.to, this.type.create({ latex }));
			},
		})];
	},
});

export const FormulaEnBloque = BlockMath.extend({
	markdownTokenizer: {
		name: "blockMath",
		level: "block" as const,
		start: (src: string) => src.indexOf("$$"),
		tokenize: (src: string) => {
			// `$$` al comienzo de línea; el contenido puede ocupar varias líneas y no lleva `$` dentro.
			const m = /^\$\$[ \t]*\n?([^$]+?)\n?[ \t]*\$\$[ \t]*(?:\n|$)/.exec(src);
			return m ? { type: "blockMath", raw: m[0], latex: (m[1] ?? "").trim() } : undefined;
		},
	},
	addInputRules() {
		// `$$x^2$$` escrito entero en una línea vacía pasa a bloque.
		return [new InputRule({
			find: /^\$\$([^$]+)\$\$$/,
			handler: ({ state, range, match }) => {
				const latex = (match[1] ?? "").trim();
				if (!latex) return null;
				const $from = state.doc.resolve(range.from);
				const entera = $from.depth > 0 && $from.parent.isTextblock && range.from === $from.start() && range.to === $from.end();
				const r = entera ? { from: $from.before(), to: $from.after() } : range;
				state.tr.replaceWith(r.from, r.to, this.type.create({ latex }));
			},
		})];
	},
});

/**
 * Reglas de Markdown propias de una caja que cambian las de siempre. Ninguna cambia lo que se guarda: solo qué atajos de teclado
 * y qué entradas del menú «/» hay.
 */
export interface ReglasMarkdown {
	/**
	 * Los símbolos de nota «#» (Dato) y «+» (Ventaja) ganan a Markdown: «# » ya no crea un título 1 (quedan «## »…«###### ») ni «+ »
	 * una lista (quedan «- » y «* »). La carga del texto guardado la hace quien lo usa (`aEditor`).
	 */
	simbolosGanan?: boolean;
	/** Ids de `COMANDOS_BASE` que no salen en el menú «/». */
	ocultarComandos?: readonly string[];
}

/** Lista con viñetas sin «+ » como atajo (el atajo de TipTap es `-`, `+` o `*`). */
const ListaSinMas = BulletList.extend({
	addInputRules() {
		return [wrappingInputRule({ find: /^\s*([-*])\s$/, type: this.type })];
	},
});

/** Las extensiones de contenido (sin las de interfaz: placeholder, menú «/»), que son las que fijan qué Markdown se entiende. */
export function extensionesDeContenido(
	alClicFormula?: { enLinea(latex: string, pos: number): void; bloque(latex: string, pos: number): void },
	/** `nodoFinal: false` quita el párrafo vacío que TipTap deja tras un título, una lista o un bloque de código (el cuaderno parte los bloques con Intro). */
	{ nodoFinal = true, reglas }: { nodoFinal?: boolean; reglas?: ReglasMarkdown } = {},
): Extensions {
	const katexOptions = { throwOnError: false, strict: "ignore" as const, output: "htmlAndMathml" as const };
	const simbolos = reglas?.simbolosGanan === true;
	return [
		StarterKit.configure({
			link: { openOnClick: false, autolink: false },
			...(nodoFinal ? {} : { trailingNode: false as const }),
			// Los títulos 2 a 6 se siguen leyendo y guardando (si no, un «#### x» guardado perdería sus almohadillas); solo el 1 cede a «#».
			...(simbolos ? { heading: { levels: [2, 3, 4, 5, 6] as (2 | 3 | 4 | 5 | 6)[] }, bulletList: false as const } : {}),
		}),
		...(simbolos ? [ListaSinMas] : []),
		FormulaEnLinea.configure({ katexOptions, onClick: alClicFormula ? (n, pos) => alClicFormula.enLinea(String(n.attrs.latex ?? ""), pos) : undefined }),
		FormulaEnBloque.configure({ katexOptions, onClick: alClicFormula ? (n, pos) => alClicFormula.bloque(String(n.attrs.latex ?? ""), pos) : undefined }),
	];
}

/**
 * El documento sin los párrafos vacíos del final. TipTap deja siempre uno tras un título o una lista (y Intro en una lista vacía
 * deja otro): el serializador escribe el primero como `&nbsp;` y el último como nada, y eso no es contenido.
 */
export function sinParrafosVaciosFinales(doc: JSONContent): JSONContent {
	const contenido = [...(doc.content ?? [])];
	while (contenido.length > 0) {
		const ultimo = contenido[contenido.length - 1]!;
		if (ultimo.type === "paragraph" && (ultimo.content ?? []).length === 0) contenido.pop(); else break;
	}
	return { ...doc, content: contenido };
}
