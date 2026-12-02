/**
 * El núcleo del editor de cuadernos (`components/estudio/editor-cuaderno-nucleo.ts`) sin navegador: el Markdown que entra y sale del
 * editor, las posiciones del documento frente a los desplazamientos del texto guardado (de ellos cuelgan las anclas de los
 * comentarios y el cursor), partir el párrafo con Intro, lo que se pinta encima del texto y las entradas del menú «/».
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { getSchema, type JSONContent } from "@tiptap/core";
import { Node as NodoPM } from "@tiptap/pm/model";
import { MarkdownManager } from "@tiptap/markdown";
import { COMANDOS_BASE, extensionesDeContenido, filtrarComandos } from "../components/estudio/editor-markdown-nucleo.ts";
import {
	aEditor, comandosDeInsertables, extensionesDeCuaderno, REGLAS_CUADERNO, deEditor, dentroDeEnvoltorio, hayTextoAntes, hayTextoDespues, offsetDePos, parrafosSueltos, partirEn, posDeOffset, serializarMd,
	tramoDeSimbolo, tramosDeNota,
} from "../components/estudio/editor-cuaderno-nucleo.ts";
import { SIMBOLOS_DE_MENU, deducirNota, textoDeNota, tintaDe, type Nota } from "../components/estudio/pagina.ts";
import { SIMBOLOS } from "../components/estudio/cuadernos.ts";

const extensiones = extensionesDeCuaderno();
const esquema = getSchema(extensiones);
const NL = String.fromCharCode(10);
const gestor = new MarkdownManager({ extensions: extensiones });
/** Lo que el editor hace al abrir un texto guardado: Markdown → documento de ProseMirror. */
const doc = (md: string): NodoPM => NodoPM.fromJSON(esquema, gestor.parse(aEditor(md)));
/** Y al guardarlo: documento → texto guardado. */
const guardado = (d: NodoPM) => serializarMd(d.toJSON() as JSONContent);

describe("el texto guardado y el del editor", () => {
	it("un texto con el símbolo «+» (ventaja) se abre como párrafo y no como lista, y vuelve igual", () => {
		const d = doc("+ rápido");
		assert.deepEqual(d.toJSON().content.map((n: { type: string }) => n.type), ["paragraph"]);
		assert.equal(guardado(d), "+ rápido");
		assert.equal(deducirNota(guardado(d)).symbol, "+");
	});

	it("el serializador escapa la tilde inicial y se deshace, para que «~» siga siendo un símbolo", () => {
		assert.equal(gestor.serialize(gestor.parse("~ casi")), "\\~ casi");
		assert.equal(deEditor("\\~ casi"), "~ casi");
		assert.equal(guardado(doc("~ casi")), "~ casi");
		assert.equal(deducirNota(guardado(doc("~ casi"))).symbol, "~");
	});

	it("los 18 símbolos sobreviven a abrir y guardar idénticos y se abren como párrafo, también «#» y «+»", () => {
		for (const s of SIMBOLOS) {
			const texto = `${s} algo de texto`;
			assert.equal(doc(texto).firstChild!.type.name, "paragraph", s);
			assert.equal(doc(texto).childCount, 1, s);
			assert.equal(guardado(doc(texto)), texto, s);
			assert.equal(deducirNota(guardado(doc(texto))).symbol, SIMBOLOS_DE_MENU.includes(s) ? null : s, s); // «I» y «X» solo se deducen si vienen del menú
		}
	});

	it("«# dato» y «+ ventaja» se cargan como párrafo con su símbolo y se guardan idénticos, también con formato y vacíos", () => {
		for (const t of ["# dato", "+ ventaja", "# **12** %", "+ con $x^2$"]) {
			const d = doc(t);
			assert.deepEqual(d.toJSON().content.map((n: { type: string }) => n.type), ["paragraph"], t);
			assert.equal(guardado(d), t, t);
		}
		assert.equal(doc("# dato").textContent, "# dato");
		assert.equal(tramoDeSimbolo(doc("# dato"))?.simbolo, "#");
		assert.equal(tramoDeSimbolo(doc("+ ventaja"))?.simbolo, "+");
	});

	it("«## », «### » y las listas con «- », «* » y «1. » se siguen leyendo como Markdown; «#» sin espacio es texto", () => {
		assert.equal(doc("## titulo").firstChild!.type.name, "heading");
		assert.equal(doc("### titulo").firstChild!.attrs.level, 3);
		assert.equal(guardado(doc("#### cuatro")), "#### cuatro");
		assert.equal(doc("- a" + NL + "- b").firstChild!.type.name, "bulletList");
		assert.equal(doc("* a").firstChild!.type.name, "bulletList");
		assert.equal(doc("1. a").firstChild!.type.name, "orderedList");
		assert.equal(doc("#etiqueta").firstChild!.type.name, "paragraph");
	});

	it("lo escrito con formato se guarda como Markdown, con sus escapes", () => {
		assert.equal(guardado(doc("I una **idea** con $x^2$")), "I una **idea** con $x^2$");
		assert.equal(guardado(doc("- uno\n- dos")), "- uno\n- dos");
		assert.equal(guardado(doc("Ref: [1]")), "Ref: \\[1\\]");
	});

	it("los párrafos vacíos del final no son texto: TipTap deja uno tras una lista y Intro en un elemento vacío, otro; ninguno se guarda como «&nbsp;»", () => {
		const lista = gestor.parse("- a" + NL + "- b").content![0]!;
		const d = NodoPM.fromJSON(esquema, { type: "doc", content: [lista, { type: "paragraph" }, { type: "paragraph" }] });
		assert.equal(gestor.serialize(d.toJSON() as JSONContent).includes("&nbsp;"), true, "así lo escribe el serializador sin ayuda");
		assert.equal(guardado(d), "- a" + NL + "- b");
		assert.equal(guardado(NodoPM.fromJSON(esquema, { type: "doc", content: [{ type: "paragraph" }] })), "");
	});

	it("un párrafo guardado se recompone con su símbolo igual que antes", () => {
		const n: Nota = { id: "a", kind: "nota", symbol: "→", text: "relaja **aristas**", locator: "", quote: "" };
		assert.equal(guardado(doc(textoDeNota(n))), textoDeNota(n));
	});
});

describe("posiciones del documento y desplazamientos del texto guardado", () => {
	it("en un párrafo sin formato, el desplazamiento es la posición menos uno, y vuelve", () => {
		const d = doc("→ hola mundo");
		assert.equal(offsetDePos(d, 1, serializarMd), 0);
		assert.equal(offsetDePos(d, 8, serializarMd), 7);
		assert.equal(posDeOffset(d, 7, serializarMd), 8);
		assert.equal(posDeOffset(d, 0, serializarMd), 1);
		assert.equal(posDeOffset(d, 999, serializarMd), 1 + "→ hola mundo".length, "pasarse se queda en el final");
	});

	it("con formato se mide en el Markdown: las marcas de la negrita cuentan", () => {
		const md = "uno **dos** tres";
		const d = doc(md);
		// «uno » ocupa 4; dentro de la negrita, el texto «dos» empieza en la posición 5 (tras los dos `**`, desplazamiento 6)
		assert.equal(offsetDePos(d, d.content.size - 1, serializarMd), md.length);
		const fin = posDeOffset(d, md.length, serializarMd);
		assert.equal(fin, d.content.size - 1, "el final del Markdown es el final del texto");
		assert.equal(offsetDePos(d, 1, serializarMd), 0);
		const tras = posDeOffset(d, md.indexOf(" tres"), serializarMd);
		assert.ok(tras >= 1 && tras <= d.content.size, "una posición válida dentro del documento");
		assert.equal(d.textBetween(tras, d.content.size - 1), " tres");
	});

	it("con la tilde del símbolo «~» (que se escapa al serializar) el desplazamiento sigue el texto guardado, no el escape", () => {
		const d = doc("~ casi igual");
		assert.equal(guardado(d), "~ casi igual");
		assert.equal(offsetDePos(d, 1 + 2, serializarMd), 2);
		assert.equal(posDeOffset(d, 2, serializarMd), 3);
	});
});

describe("partir el párrafo con Intro", () => {
	const pos = (d: NodoPM, texto: string) => d.textContent.indexOf(texto) + 1;

	it("lo de antes se queda y lo de después pasa al párrafo nuevo, con su Markdown", () => {
		const d = doc("uno **dos** tres");
		const p = partirEn(d, pos(d, "dos") + 1, pos(d, "dos") + 1, serializarMd);
		assert.deepEqual(p, { antes: "uno **d**", despues: "**os** tres" });
	});

	it("al final deja el párrafo nuevo vacío y al principio, el viejo", () => {
		const d = doc("hola");
		assert.deepEqual(partirEn(d, 5, 5, serializarMd), { antes: "hola", despues: "" });
		assert.deepEqual(partirEn(d, 1, 1, serializarMd), { antes: "", despues: "hola" });
	});

	it("una selección se sustituye por el corte", () => {
		const d = doc("abcdef");
		assert.deepEqual(partirEn(d, 3, 5, serializarMd), { antes: "ab", despues: "ef" });
	});

	it("un título cortado deja el resto como párrafo, no como otro título", () => {
		const d = doc("## Título largo");
		assert.deepEqual(partirEn(d, 1 + "Título".length, 1 + "Título".length, serializarMd), { antes: "## Título", despues: " largo" });
		assert.deepEqual(partirEn(d, d.content.size - 1, d.content.size - 1, serializarMd).despues, "");
	});

	it("tras una lista con un elemento vacío al final, Intro saca el párrafo vacío sin dejar rastro en la lista", () => {
		// Lo que queda al pulsar Intro dos veces en una lista: la lista y un párrafo vacío debajo.
		const d = NodoPM.fromJSON(esquema, { type: "doc", content: [
			gestor.parse("- a\n- b").content![0]!, { type: "paragraph" },
		] });
		const fin = d.content.size - 1;
		assert.deepEqual(partirEn(d, fin, fin, serializarMd), { antes: "- a\n- b", despues: "" });
	});

	it("dentro de una lista, una cita o un bloque de código, Intro es de TipTap", () => {
		const lista = doc("- uno\n- dos");
		assert.equal(dentroDeEnvoltorio(lista, 4), true);
		assert.equal(dentroDeEnvoltorio(doc("> cita"), 3), true);
		assert.equal(dentroDeEnvoltorio(doc("```\ncodigo\n```"), 3), true);
		assert.equal(dentroDeEnvoltorio(doc("hola"), 2), false);
		assert.equal(dentroDeEnvoltorio(doc("## hola"), 2), false);
	});

	it("solo varios párrafos seguidos (un pegado) se reparten; con una lista o un título no", () => {
		assert.deepEqual(parrafosSueltos(doc("→ uno\n\n? dos\n\ntres"), serializarMd), ["→ uno", "? dos", "tres"]);
		assert.equal(parrafosSueltos(doc("uno"), serializarMd), null);
		assert.equal(parrafosSueltos(doc("uno\n\n- a\n- b"), serializarMd), null);
		assert.equal(parrafosSueltos(doc("## t\n\ndos"), serializarMd), null);
	});
});

describe("primera y última línea del campo", () => {
	it("hay texto antes o después de una posición si hay otro bloque de texto en esa dirección", () => {
		const d = doc("uno\n\ndos");
		// «uno» ocupa 1..4, «dos» 6..9: el inicio de cada bloque de texto es `before()`, su final `after()`.
		assert.equal(hayTextoAntes(d, 0), false);
		assert.equal(hayTextoAntes(d, 5), true, "antes del segundo párrafo hay uno");
		assert.equal(hayTextoDespues(d, 5), true, "tras el primero hay otro");
		assert.equal(hayTextoDespues(d, d.content.size), false);
		const lista = doc("- a\n- b");
		assert.equal(hayTextoAntes(lista, 3), false, "el primer elemento de la lista no tiene nada antes");
		assert.equal(hayTextoAntes(lista, 8), true, "el segundo sí");
	});
});

describe("lo que se pinta encima del texto", () => {
	const claseMarca = (r: boolean) => (r ? "marca-fuerte" : "marca");
	const tramos = (md: string, marcas: { id: string; start: number; end: number; tinta?: string }[] = [], resaltado: string | null = null) =>
		tramosDeNota(doc(md), serializarMd, { tinta: tintaDe, marcas, claseMarca, resaltado });

	it("el símbolo del principio se colorea con su tinta y su significado; sin símbolo, nada", () => {
		const d = doc("Ref: algo");
		assert.deepEqual(tramoDeSimbolo(d), { from: 1, to: 5, simbolo: "Ref:" });
		const [t] = tramos("→ relaja");
		assert.deepEqual([t!.from, t!.to, t!.attrs["data-simbolo"], t!.attrs.title], [1, 2, "→", "Relación o mecanismo"]);
		assert.match(t!.attrs.class!, /text-\[var\(--lh-accent\)\]/);
		assert.equal(tramoDeSimbolo(doc("Ideal")), null, "«I» pegada a una palabra no es símbolo");
		assert.equal(tramoDeSimbolo(doc("I think so")), null, "«I» tecleada no es símbolo");
		assert.deepEqual(tramoDeSimbolo(doc("I la idea"), "I"), { from: 1, to: 2, simbolo: "I" }, "«I» elegida en el menú sí, mientras el párrafo empiece por ella");
		assert.equal(tramoDeSimbolo(doc("I"), "I"), null, "sin el espacio ya no");
		assert.equal(tramoDeSimbolo(doc("hola → mundo")), null, "solo al principio");
		assert.equal(tramoDeSimbolo(doc("## Título")), null, "un título no es un párrafo con símbolo");
		assert.equal(tramoDeSimbolo(doc("- ? duda")), null);
	});

	it("cada frase comentada es un tramo con su id, su tinta y su clase (más fuerte si es la señalada)", () => {
		const md = "uno dos tres";
		const r = tramos(md, [{ id: "c1", start: 4, end: 7, tinta: "#a33" }], "c1");
		assert.equal(r.length, 1);
		assert.deepEqual([r[0]!.from, r[0]!.to], [5, 8]);
		assert.deepEqual(r[0]!.attrs, { class: "marca-fuerte", "data-comentario": "c1", style: "--tinta-margen: #a33" });
		assert.equal(tramos(md, [{ id: "c1", start: 4, end: 7 }])[0]!.attrs.class, "marca");
		assert.equal("style" in tramos(md, [{ id: "c1", start: 4, end: 7 }])[0]!.attrs, false);
	});

	it("una frase comentada tras una negrita cae sobre su texto, porque el desplazamiento es del Markdown guardado", () => {
		const md = "**uno** dos tres";
		const d = doc(md);
		const [t] = tramosDeNota(d, serializarMd, { tinta: tintaDe, marcas: [{ id: "c", start: md.indexOf("dos"), end: md.indexOf("dos") + 3 }], claseMarca, resaltado: null });
		assert.equal(d.textBetween(t!.from, t!.to), "dos");
	});

	it("una marca vacía o fuera del texto no pinta nada", () => {
		assert.deepEqual(tramos("uno", [{ id: "c", start: 2, end: 2 }]), []);
	});
});

describe("el menú «/»: formato primero, después los bloques de la página", () => {
	const llamadas: string[] = [];
	const extras = comandosDeInsertables((k) => llamadas.push(k));
	const todos = [...COMANDOS_BASE, ...extras];
	const ids = (q: string) => filtrarComandos(todos, q).map(c => c.id);

	it("el menú del cuaderno oculta «Título 1» (guardado sería «# », el símbolo Dato) y deja el resto", () => {
		const visibles = COMANDOS_BASE.filter(c => !REGLAS_CUADERNO.ocultarComandos?.includes(c.id)).map(c => c.id);
		assert.deepEqual(COMANDOS_BASE.map(c => c.id).filter(i => !visibles.includes(i)), ["titulo-1"]);
		assert.ok(visibles.includes("titulo-2") && visibles.includes("titulo-3") && visibles.includes("lista"));
	});

	it("«/» a secas muestra los de formato y, tras ellos, Error, Pregunta de recuperación y los símbolos I y X", () => {
		assert.deepEqual(ids(""), [...COMANDOS_BASE.map(c => c.id), "insertar-error", "insertar-recuperacion", "insertar-simbolo-I", "insertar-simbolo-X"]);
		assert.deepEqual(extras.map(c => c.titulo), ["Error", "Pregunta de recuperación", "Símbolo I", "Símbolo X"]);
		for (const c of extras) { assert.ok(c.descripcion.length > 0); assert.equal(typeof c.icono, "object"); }
	});

	it("se encuentran por su nombre o por lo que quien estudia ya escribía antes, sin tildes ni mayúsculas", () => {
		assert.deepEqual(ids("err"), ["insertar-error"]);
		assert.deepEqual(ids("ERR"), ["insertar-error"]);
		assert.deepEqual(ids("preg"), ["insertar-recuperacion"]);
		assert.deepEqual(ids("recuperacion"), ["insertar-recuperacion"]);
		assert.deepEqual(ids("pregunta"), ["insertar-recuperacion"]);
		assert.deepEqual(ids("simbolo"), ["insertar-simbolo-I", "insertar-simbolo-X"]);
		assert.deepEqual(ids("zzz"), []);
	});

	it("elegirlos avisa de qué bloque se pidió", () => {
		extras[0]!.ejecutar(undefined as never, undefined as never);
		extras[1]!.ejecutar(undefined as never, undefined as never);
		extras[2]!.ejecutar(undefined as never, undefined as never);
		extras[3]!.ejecutar(undefined as never, undefined as never);
		assert.deepEqual(llamadas, ["error", "recuperacion", "simbolo-I", "simbolo-X"]);
	});
});
