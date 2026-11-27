/**
 * Lo que el editor del cuaderno necesita de ProseMirror y no depende del navegador: pasar de una posición del documento
 * a un desplazamiento en el Markdown guardado (y al revés), partir un párrafo en el cursor, decidir qué pinta el símbolo
 * y las frases comentadas, y las entradas que `/` añade a los bloques de formato. Se separa de `editor-cuadernos.tsx` para
 * probarlo en Node con `MarkdownManager`, sin vista.
 *
 * El texto de un párrafo guardado (`symbol` + `text`) es Markdown. Todo lo que el cuaderno guarda con desplazamientos (las
 * anclas de los comentarios, el cursor tras unir o mover un párrafo) se mide en ese Markdown, no en el texto visible.
 */
import { CircleXIcon, LightbulbIcon, MessageCircleQuestionIcon, type LucideIcon } from "lucide-react";
import type { Node as NodoPM } from "@tiptap/pm/model";
import type { Extensions, JSONContent } from "@tiptap/core";
import { MarkdownManager } from "@tiptap/markdown";
import { extensionesDeContenido, sinParrafosVaciosFinales, type ComandoBarra, type ReglasMarkdown } from "./editor-markdown-nucleo";
import { SIMBOLOS, type Simbolo } from "./cuadernos";
import { INSERTABLES, SIMBOLOS_DE_MENU, deducirNota, significado, type Insertable } from "./pagina";

/** Serializa un documento (o un trozo) de ProseMirror a Markdown, sin saltos de línea finales. */
export type Serializar = (json: JSONContent) => string;

/* ---------- Texto guardado ↔ texto del editor ---------- */

/**
 * Las reglas de Markdown del cuaderno: los símbolos «#» (Dato) y «+» (Ventaja) ganan a Markdown. Sin ellas «# » sería un título 1 y
 * «+ » una lista, y no se podrían teclear. Quedan «## » y «### » como títulos, y «- », «* » y «1. » como listas; «Título 1» sale del
 * menú «/» (no existe: guardado sería «# …», que es el símbolo). El texto guardado no cambia.
 */
export const REGLAS_CUADERNO: ReglasMarkdown = { simbolosGanan: true, ocultarComandos: ["titulo-1"] };

/** Los extensiones del cuaderno: las de contenido con sus reglas. */
export const extensionesDeCuaderno = (): Extensions => extensionesDeContenido(undefined, { reglas: REGLAS_CUADERNO });

/**
 * El Markdown que se le da al editor. Una nota que empieza por el símbolo «#» (dato) o «+» (ventaja) más un espacio sería, para
 * Markdown, un título o una lista: se escribe como entidad para que se abra como el párrafo que es, con su símbolo. De los 18
 * símbolos solo estos dos chocan con Markdown (el «~» es otro caso, ver `deEditor`). El resto de lo guardado se da tal cual.
 */
export const aEditor = (md: string): string => md.replace(/^([#+]) /, (_, s: string) => `&#${s.charCodeAt(0)}; `);

/**
 * El Markdown que sale del editor, ya como texto guardado. El serializador escapa la tilde inicial (`\~ `), que es el símbolo «~»
 * (aproximación): sin esto el símbolo no se reconocería. «#» y «+» al principio no se escapan: ya son párrafo y salen tal cual.
 */
export const deEditor = (md: string): string => md.replace(/^\\~ /, "~ ");

let gestor: MarkdownManager | null = null;
/** El serializador de siempre (el de las extensiones del editor, sin vista): lo usan las marcas y el cursor, que se miden en el texto guardado. */
export const serializarMd: Serializar = (json) => {
	gestor ??= new MarkdownManager({ extensions: extensionesDeCuaderno() });
	return deEditor(gestor.serialize(sinParrafosVaciosFinales(json)).replace(/\n+$/, ""));
};

/* ---------- Posiciones del documento ↔ desplazamientos en el Markdown ---------- */

/** Un único párrafo de texto sin formato ni fórmulas: ahí el desplazamiento en el Markdown es la posición menos uno. */
function sencillo(doc: NodoPM, ser: Serializar): boolean {
	if (doc.childCount !== 1) return false;
	const p = doc.firstChild!;
	if (p.type.name !== "paragraph" || !p.children.every(n => n.isText && n.marks.length === 0)) return false;
	return ser(doc.toJSON()) === doc.textContent;
}

const entre = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n));

/** Cuántos caracteres de Markdown hay antes de la posición `pos` del documento. */
export function offsetDePos(doc: NodoPM, pos: number, ser: Serializar): number {
	const p = entre(pos, 0, doc.content.size);
	if (sencillo(doc, ser)) return entre(p - 1, 0, doc.textContent.length);
	return ser(doc.cut(0, p).toJSON()).length;
}

/** La posición del documento donde llevan `offset` caracteres de Markdown (la primera que los alcanza). */
export function posDeOffset(doc: NodoPM, offset: number, ser: Serializar): number {
	if (sencillo(doc, ser)) return 1 + entre(offset, 0, doc.textContent.length);
	if (offset <= 0) return 1;
	let lo = 0, hi = doc.content.size;
	while (lo < hi) {
		const medio = (lo + hi) >> 1;
		if (ser(doc.cut(0, medio).toJSON()).length >= offset) hi = medio; else lo = medio + 1;
	}
	return lo;
}

/* ---------- Partir el párrafo en el cursor (Intro) ---------- */

/** Dentro de estos bloques Intro es de TipTap (otro elemento de la lista, otra línea de código…), no del cuaderno. */
const ENVOLTORIOS = new Set(["bulletList", "orderedList", "blockquote", "codeBlock"]);

/** ¿La selección está dentro de una lista, una cita o un bloque de código? */
export function dentroDeEnvoltorio(doc: NodoPM, desde: number): boolean {
	const $d = doc.resolve(desde);
	for (let d = $d.depth; d >= 1; d--) if (ENVOLTORIOS.has($d.node(d).type.name)) return true;
	return false;
}

/** Lo que queda antes y después de la selección, como Markdown. Un título cortado deja el resto como párrafo, no como otro título. */
export function partirEn(doc: NodoPM, desde: number, hasta: number, ser: Serializar): { antes: string; despues: string } {
	const resto = doc.cut(hasta).toJSON() as JSONContent;
	const primero = resto.content?.[0];
	if (primero?.type === "heading") resto.content = [{ type: "paragraph", content: primero.content }, ...resto.content!.slice(1)];
	return { antes: ser(doc.cut(0, desde).toJSON()), despues: ser(resto) };
}

/** Si el documento son solo párrafos (varios, por un pegado con saltos de línea), el Markdown de cada uno; si no, null. */
export function parrafosSueltos(doc: NodoPM, ser: Serializar): string[] | null {
	if (doc.childCount < 2 || !doc.children.every(n => n.type.name === "paragraph")) return null;
	return doc.children.map(p => ser({ type: "doc", content: [p.toJSON() as JSONContent] }));
}

/* ---------- Primera y última línea ---------- */

/** ¿Hay un campo de texto (un bloque de texto) antes de la posición? Falso en el primero del documento. */
export const hayTextoAntes = (doc: NodoPM, pos: number): boolean => {
	let hay = false;
	doc.nodesBetween(0, Math.max(0, pos), (n, p) => { if (n.isTextblock && p + n.nodeSize <= pos) hay = true; return !hay; });
	return hay;
};

/** ¿Hay un bloque de texto después de la posición? */
export const hayTextoDespues = (doc: NodoPM, pos: number): boolean => {
	let hay = false;
	doc.nodesBetween(pos, doc.content.size, (n, p) => { if (n.isTextblock && p >= pos) hay = true; return !hay; });
	return hay;
};

/* ---------- Lo que se pinta encima del texto ---------- */

/** Un trozo del documento con atributos de pintado (clase, estilo, tooltip). */
export interface Tramo { from: number; to: number; attrs: Record<string, string> }

/**
 * El símbolo con que empieza el documento (en su primer párrafo, como texto sin formato) y dónde está, o null. «I» y «X» no se
 * deducen del texto: solo cuentan si la nota ya los guarda (`guardado`, los insertó el menú «/») y el párrafo sigue empezando por ellos.
 */
export function tramoDeSimbolo(doc: NodoPM, guardado: Simbolo | null = null): { from: number; to: number; simbolo: Simbolo } | null {
	const primero = doc.firstChild;
	if (!primero || primero.type.name !== "paragraph") return null;
	const texto = primero.firstChild;
	if (!texto?.isText) return null;
	const crudo = texto.text ?? "";
	const symbol = guardado && SIMBOLOS_DE_MENU.includes(guardado) && crudo.startsWith(`${guardado} `) ? guardado : deducirNota(crudo).symbol;
	return symbol && SIMBOLOS.includes(symbol) ? { from: 1, to: 1 + symbol.length, simbolo: symbol } : null;
}

/** Los trozos del párrafo que hay que pintar: el símbolo con su tinta y su significado, y cada frase comentada. */
export function tramosDeNota(
	doc: NodoPM, ser: Serializar,
	opciones: { guardado?: Simbolo | null; tinta(s: Simbolo): string; marcas: readonly { id: string; start: number; end: number; tinta?: string }[]; claseMarca(resaltada: boolean): string; resaltado: string | null },
): Tramo[] {
	const tramos: Tramo[] = [];
	const s = tramoDeSimbolo(doc, opciones.guardado);
	if (s) tramos.push({ from: s.from, to: s.to, attrs: { class: `cursor-help ${opciones.tinta(s.simbolo)}`, "data-simbolo": s.simbolo, title: significado(s.simbolo) } });
	for (const m of opciones.marcas) {
		const from = posDeOffset(doc, m.start, ser), to = posDeOffset(doc, m.end, ser);
		if (to <= from) continue;
		tramos.push({
			from, to,
			attrs: { class: opciones.claseMarca(m.id === opciones.resaltado), "data-comentario": m.id, ...(m.tinta ? { style: `--tinta-margen: ${m.tinta}` } : {}) },
		});
	}
	return tramos;
}

/* ---------- El menú «/» ---------- */

const ICONO: Record<Insertable["kind"], LucideIcon> = { error: CircleXIcon, recuperacion: MessageCircleQuestionIcon, "simbolo-I": LightbulbIcon, "simbolo-X": CircleXIcon };
const ALIAS: Record<Insertable["kind"], string[]> = {
	error: ["equivocacion", "fallo"], recuperacion: ["pregunta", "recuperar", "practicar", "tarjeta"],
	"simbolo-I": ["simbolo", "idea", "afirmacion"], "simbolo-X": ["simbolo", "detectado"],
};

/** Las entradas propias del cuaderno para el menú «/», tras los bloques de formato: lo que se inserta como bloque de la página. */
export function comandosDeInsertables(insertar: (kind: Insertable["kind"]) => void): ComandoBarra[] {
	return INSERTABLES.map(o => ({
		id: `insertar-${o.kind}`, titulo: o.etiqueta, descripcion: o.pista, icono: ICONO[o.kind], alias: ALIAS[o.kind],
		ejecutar: () => insertar(o.kind),
	}));
}
