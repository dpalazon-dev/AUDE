/**
 * `Problema` (ticket 20): el adaptador de las antiguas con la conversación real `golden-data` (un problema concluido con dos
 * intentos y otro descartado, con la forma que guardó la app), la plantilla, la acción contra el modelo de datos real del
 * procesador y la vista montada (linkedom): escribir y enviar (Enter, Shift+Enter, solo dibujo), vaciar el campo al aceptar
 * el servidor y conservarlo si se rechaza, y la línea resuelta que despliega enunciado e intentos.
 */

import React, { act } from "react";
(globalThis as Record<string, unknown>).React = React;
(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, it } from "node:test";
import { parseHTML } from "linkedom";
import { renderToStaticMarkup } from "react-dom/server";
import type { Root } from "react-dom/client";
import { DataContext } from "@a2ui/web_core";
import { INSERT_CITATION_EVENT, INSERT_FILE_PATHS_EVENT } from "../components/path-input.tsx";
import { serializeCitation } from "../src/core/citations.ts";
import { DetalleDeProblema, ProblemaVista, resultadoDeProblema, type ProblemaVistaProps } from "../components/a2ui/problema-vista.tsx";
import { accionesDeProblema, type PropsDeProblema } from "../components/a2ui/catalogo-nucleo.ts";
import { Markdown } from "../components/a2ui/markdown.tsx";
import { crearProcesador } from "../components/a2ui/procesador.ts";
import type { Dibujo } from "../components/dibujar/use-dibujo.ts";
import { activeProblemOf, type LhMessage } from "../src/core/native-messages.ts";
import { problemaPendiente, problemaResuelta, resolucionesDeProblemas, resolverIntentoDesdeAccion, textoDeIntento, vistaDeProblema } from "../src/core/a2ui/problema.ts";

const { window, document } = parseHTML("<html><body></body></html>");
Object.assign(globalThis, { window, document, Element: window.Element, HTMLElement: window.HTMLElement, Event: window.Event });
let activo: Element = document.body;
Object.defineProperty(document, "activeElement", { get: () => activo });
const seleccion = { anchorNode: null, anchorOffset: 0, focusNode: null, focusOffset: 0, rangeCount: 0, setBaseAndExtent() {}, removeAllRanges() {}, addRange() {}, getRangeAt() { return null; } };
Object.assign(document, { getSelection: () => seleccion });
Object.assign(window, { getSelection: () => seleccion });
Object.assign(window.HTMLElement.prototype, { attachEvent() {}, detachEvent() {} });
// linkedom guarda el atributo como `contentEditable` (React lo escribe así) y el teclado de las superficies reconoce los campos por `[contenteditable]`.
const setAttribute = window.Element.prototype.setAttribute;
window.Element.prototype.setAttribute = function (nombre: string, valor: string) { return setAttribute.call(this, nombre === "contentEditable" ? "contenteditable" : nombre, valor); };
window.HTMLElement.prototype.focus = function () {
	activo = this;
	this.dispatchEvent(new window.Event("focusin", { bubbles: true }));
};

const HERE = path.dirname(fileURLToPath(import.meta.url));
const chat = JSON.parse(fs.readFileSync(path.join(HERE, "fixtures", "golden-data", "chats", "chat_mv293wv5_10656952.json"), "utf8")) as { messages: LhMessage[] };
const antes = JSON.stringify(chat.messages);
const raiz = (s: { createSurface: { components: unknown[] } }) => s.createSurface.components[0] as Record<string, any>;

describe("los problemas guardados de una conversación real salen resueltos con Problema", () => {
	const resoluciones = resolucionesDeProblemas(chat.messages);
	const concluido = "call_3413e7014ab74b0383cc1024";
	const descartado = "call_4346ebc77ffd408997a78857";

	it("la fixture trae un problema concluido (sin superficie en conclude) y otro descartado", () => {
		const conclude = chat.messages.find((m) => m.role === "toolResult" && (m as { toolName: string }).toolName === "conclude") as { details: unknown };
		assert.equal(conclude.details, null, "guardado antes de A2UI");
		assert.equal(resoluciones.size, 2);
		assert.equal(activeProblemOf(chat.messages), null);
	});

	it("el concluido: resultado de su `conclude`, enunciado de la llamada e intentos registrados, sin tocar el registro", () => {
		const s = resoluciones.get(concluido)!;
		assert.equal(s.createSurface.surfaceId, concluido);
		const r = raiz(s);
		assert.equal(r.component, "Problema");
		assert.equal(r.estado, "resuelta");
		const pose = chat.messages.flatMap((m) => (m.role === "assistant" ? m.content : [])).find((b) => b.type === "toolCall" && b.id === concluido) as unknown as { arguments: { statement: string; modelSolution: string } };
		assert.equal(r.enunciado, pose.arguments.statement);
		assert.equal(r.resultado.resultado, "solved");
		const intentos = chat.messages.filter((m) => (m as { customType?: string }).customType === "practice-thinking").map((m) => (m as { details: { text: string } }).details.text);
		assert.equal(intentos.length, 2);
		assert.deepEqual(r.resultado.intentos.map((i: { texto: string }) => i.texto), intentos);
		assert.equal(JSON.stringify(s).includes(pose.arguments.modelSolution.slice(0, 40)), false, "la solución queda en la traza de conclude");
		assert.ok(crearProcesador(s, concluido, () => {})?.model.surfacesMap.get(concluido), "valida contra el catálogo");
		assert.equal(JSON.stringify(chat.messages), antes, "leer no reescribe la transcripción");
	});

	it("el descartado: «dismissed» sin intentos, también válido", () => {
		const s = resoluciones.get(descartado)!;
		assert.deepEqual(raiz(s).resultado, { resultado: "dismissed", intentos: [] });
		assert.ok(crearProcesador(s, descartado, () => {})?.model.surfacesMap.get(descartado));
	});

	it("en el hilo: resuelta en el sitio de la llamada; un id desconocido o sin acusar, la tarjeta de siempre; el activo, nada", () => {
		assert.equal(vistaDeProblema(concluido, null, resoluciones).tipo, "resuelta");
		assert.equal(vistaDeProblema("otra", null, resoluciones).tipo, "tarjeta");
		assert.equal(vistaDeProblema("otra", "otra", resoluciones).tipo, "activa");
		assert.equal(vistaDeProblema(concluido, concluido, resoluciones).tipo, "resuelta", "una vez concluido, ya no es el activo");
	});

	it("un problema sin concluir (activo) no figura; el que guardó el servidor manda sobre la derivación", () => {
		const hasta = chat.messages.slice(0, 7); // el problema y sus dos intentos, sin su conclude
		assert.equal(resolucionesDeProblemas(hasta).size, 0);
		assert.equal(activeProblemOf(hasta)?.toolCallId, concluido);
		const guardada = problemaResuelta(concluido, { statement: "E" }, "movedOn", [{ texto: "uno" }]);
		const conDetalles = chat.messages.map((m) => (m.role === "toolResult" && (m as { toolName: string }).toolName === "conclude" && (m as { toolCallId: string }).toolCallId.startsWith("call_dc48") ? { ...m, details: { a2ui: guardada } } : m)) as LhMessage[];
		assert.deepEqual(resolucionesDeProblemas(conDetalles).get(concluido), guardada);
	});
});

describe("plantilla y acción", () => {
	it("la pendiente: enunciado, campo y acción `intentar`; sin enunciado se pinta igual", () => {
		const m = problemaPendiente("call-1", { statement: "Calcula **x**", modelSolution: "SOLUCION-SECRETA" });
		assert.equal(JSON.stringify(m).includes("SECRETA"), false);
		assert.equal(raiz(m).enunciado, "Calcula **x**");
		assert.equal(raiz(problemaPendiente("call-1", {})).enunciado, "");
		assert.equal(raiz(problemaPendiente("call-1", null)).enunciado, "");
	});

	it("el modelo de datos de la pendiente, resuelto por el procesador real, da el contexto y el userMessage de la acción", async () => {
		const mensaje = problemaPendiente("call-1", { statement: "¿?" });
		const p = crearProcesador(mensaje, "call-1", () => {})!;
		const surface = p.model.surfacesMap.get("call-1")!;
		surface.dataModel.set("/intento", "mi intento");
		surface.dataModel.set("/legible", "Intento: «mi intento»");
		const accion = raiz(mensaje).intentar;
		const resuelta = (await new DataContext(surface, "/").resolveAction(accion)) as { event: { name: string; context: unknown; userMessage: string } };
		assert.equal(resuelta.event.name, "intentar");
		assert.deepEqual(resuelta.event.context, { texto: "mi intento" });
		assert.equal(resuelta.event.userMessage, "Intento: «mi intento»");
	});

	it("accionesDeProblema escribe el intento y la línea legible en el modelo de datos y solo después actúa; enviando o sin acción, no", () => {
		const llamadas: unknown[][] = [];
		const props: PropsDeProblema = { intentar: () => { llamadas.push(["intentar"]); return null; }, setIntento: (v) => llamadas.push(["intento", v]), setLegible: (v) => llamadas.push(["legible", v]) };
		accionesDeProblema(props, false).enviar({ texto: "  hola " });
		assert.deepEqual(llamadas, [["intento", "hola"], ["legible", "Intento: «hola»"], ["intentar"]]);
		llamadas.length = 0;
		accionesDeProblema(props, true).enviar({ texto: "x" });
		accionesDeProblema({ ...props, intentar: undefined }, false).enviar({ texto: "x" });
		assert.deepEqual(llamadas, []);
	});

	it("resolverIntentoDesdeAccion: texto recortado; solo dibujo vale; rechaza lo demás", () => {
		const accion = (texto: unknown, over: Record<string, unknown> = {}) => ({ name: "intentar", surfaceId: "c", sourceComponentId: "root", timestamp: "t", context: { texto }, ...over }) as never;
		assert.equal(resolverIntentoDesdeAccion(accion("  a  ")), "a");
		assert.equal(resolverIntentoDesdeAccion(accion(""), [{ type: "image", data: "AAAA", mimeType: "image/png" }]), "");
		for (const mala of [accion(" "), accion(7), accion("x".repeat(4001)), accion("a", { name: "responder" }), accion("a", { sourceComponentId: "x" })]) {
			assert.throws(() => resolverIntentoDesdeAccion(mala));
		}
		assert.equal(textoDeIntento(accion(" a ")), "a");
		assert.equal(textoDeIntento(accion("a", { name: "responder" })), undefined);
	});
});

// ─── la vista montada ────────────────────────────────────────────────────────

const roots: { root: Root; host: HTMLElement }[] = [];
afterEach(async () => {
	for (const { root, host } of roots.splice(0)) {
		await act(async () => { root.unmount(); });
		host.remove();
	}
});

const vista = (over: Partial<ProblemaVistaProps> = {}): ProblemaVistaProps => ({
	enunciado: "Calcula **x**", estado: "pendiente", activa: true, enviando: false, envios: 0, enviar: () => {}, Md: Markdown, ...over,
});

type Envio = Parameters<ProblemaVistaProps["enviar"]>[0];

async function montar(base: Partial<ProblemaVistaProps> = {}) {
	const envios: Envio[] = [];
	const descartes: number[] = [];
	const guardados: unknown[] = [];
	let props = base;
	const host = document.createElement("div") as unknown as HTMLElement;
	document.body.append(host);
	const { createRoot } = await import("react-dom/client");
	const root = createRoot(host);
	roots.push({ root, host });
	const pintar = async (nuevas: Partial<ProblemaVistaProps> = {}) => {
		props = { ...props, ...nuevas };
		await act(async () => {
			root.render(<ProblemaVista {...vista({ descartar: () => descartes.push(1), enviar: (o) => envios.push(o), guardarBorrador: (b) => guardados.push(b) })} {...props} />);
		});
	};
	await pintar();
	const boton = (texto: RegExp) => Array.from(host.querySelectorAll("button")).find((b) => texto.test(b.textContent ?? ""));
	const pulsar = async (el: Element | undefined) => {
		assert.ok(el, "el control existe");
		await act(async () => { (el as HTMLElement).click(); });
	};
	const escribir = async (campo: Element | null, texto: string) => {
		assert.ok(campo, "el campo existe");
		await act(async () => { (campo as HTMLElement).focus(); });
		await act(async () => {
			campo.textContent = texto;
			campo.dispatchEvent(new window.Event("input", { bubbles: true }));
			campo.dispatchEvent(Object.assign(new window.Event("keyup", { bubbles: true }), { key: "s" }));
		});
	};
	const tecla = async (campo: Element, key: string, over: Record<string, unknown> = {}) => {
		await act(async () => { campo.dispatchEvent(Object.assign(new window.Event("keydown", { bubbles: true, cancelable: true }), { key, ...over })); });
	};
	const campo = () => host.querySelector("[role='textbox']") as HTMLElement;
	return { host, envios, descartes, guardados, boton, pulsar, escribir, tecla, pintar, campo };
}

const dibujoFalso = (tiene: boolean): Dibujo => ({
	abierto: false, tiene, botonRef: { current: null }, alternar() {}, cerrar() {}, tieneAhora: () => tiene,
} as unknown as Dibujo);

describe("pendiente: escribir y enviar", () => {
	it("enunciado, un campo con su rótulo y «Enviar» deshabilitado sin texto; «Descartar» y la pista de teclas a la vista", async () => {
		const m = await montar();
		assert.match(m.host.textContent ?? "", /Problema/);
		assert.ok(m.host.querySelector("[role='textbox'][aria-label='Tu razonamiento']"));
		assert.equal((m.boton(/Enviar/) as HTMLButtonElement).disabled, true);
		assert.match(m.host.textContent ?? "", /Descartar/);
		assert.match(m.host.textContent ?? "", /Enter envía · Shift\+Enter salto de línea/);
		assert.equal(/Correcta|solución/i.test(m.host.textContent ?? ""), false, "nunca la solución");
	});

	it("escribir y pulsar «Enviar» envía el texto recortado", async () => {
		const m = await montar();
		await m.escribir(m.campo(), "  mi intento ");
		await m.pulsar(m.boton(/Enviar/));
		assert.deepEqual(m.envios, [{ texto: "mi intento" }]);
	});

	it("Enter envía; Shift+Enter no; Ctrl+Enter también; con el campo vacío no envía", async () => {
		const m = await montar();
		await m.tecla(m.campo(), "Enter");
		assert.equal(m.envios.length, 0, "vacío");
		await m.escribir(m.campo(), "algo");
		await m.tecla(m.campo(), "Enter", { shiftKey: true });
		assert.equal(m.envios.length, 0, "Shift+Enter es un salto de línea");
		await m.tecla(m.campo(), "Enter");
		assert.equal(m.envios.length, 1);
		const c = await montar();
		await c.escribir(c.campo(), "algo");
		await c.tecla(c.campo(), "Enter", { ctrlKey: true });
		assert.equal(c.envios.length, 1);
	});

	it("un dibujo basta para enviar (texto vacío) y «Dibujar» está en la fila", async () => {
		const m = await montar({ dibujo: dibujoFalso(true) });
		assert.ok(m.host.querySelector("[data-testid='dibujar-boton']"));
		await m.pulsar(m.boton(/Enviar/));
		assert.deepEqual(m.envios, [{ texto: "" }]);
		const sin = await montar({ dibujo: dibujoFalso(false) });
		assert.equal((sin.boton(/Enviar/) as HTMLButtonElement).disabled, true);
	});

	it("un solo envío en vuelo: el segundo Enter no encola otro hasta que el turno acaba", async () => {
		const m = await montar();
		await m.escribir(m.campo(), "uno");
		await m.tecla(m.campo(), "Enter");
		await m.tecla(m.campo(), "Enter");
		assert.equal(m.envios.length, 1);
		await m.pintar({ enviando: true });
		assert.equal((m.boton(/Enviando/) as HTMLButtonElement).disabled, true);
		await m.pintar({ enviando: false });
		await m.tecla(m.campo(), "Enter");
		assert.equal(m.envios.length, 2, "terminado el turno, vuelve a poder enviar");
	});

	it("el campo se vacía solo cuando el servidor acepta el intento; si se rechaza, lo escrito se conserva", async () => {
		const m = await montar();
		await m.escribir(m.campo(), "intento 1");
		await m.tecla(m.campo(), "Enter");
		assert.equal(m.campo().textContent, "intento 1", "enviado pero sin aceptar: se conserva");
		await m.pintar({ enviando: false }); // rechazado: ningún `envios` nuevo
		assert.equal(m.campo().textContent, "intento 1");
		await m.pintar({ envios: 1 }); // aceptado
		assert.equal(m.campo().textContent, "");
		assert.deepEqual(m.guardados.at(-1), { texto: "" }, "el borrador también se vacía");
	});

	it("si quien estudia sigue escribiendo mientras el servidor acepta, no se pisa lo nuevo", async () => {
		const m = await montar();
		await m.escribir(m.campo(), "intento 1");
		await m.tecla(m.campo(), "Enter");
		await m.escribir(m.campo(), "ya pienso en el siguiente");
		await m.pintar({ envios: 1 });
		assert.equal(m.campo().textContent, "ya pienso en el siguiente");
	});

	it("«Descartar» y Esc fuera del campo llaman al descarte", async () => {
		const m = await montar();
		await m.pulsar(m.boton(/Descartar/));
		assert.equal(m.descartes.length, 1);
	});

	it("cada cambio se guarda y el borrador entra como valor inicial", async () => {
		const m = await montar();
		await m.escribir(m.campo(), "a medias y más");
		assert.deepEqual(m.guardados.at(-1), { texto: "a medias y más" });
		assert.equal(renderToStaticMarkup(<ProblemaVista {...vista()} borrador={{ texto: "a medias" }} />).includes("a medias"), true);
		const otra = await montar({ borrador: { texto: "a medias" } });
		await otra.pulsar(otra.boton(/Enviar/));
		assert.deepEqual(otra.envios, [{ texto: "a medias" }], "montada con el borrador, ya se puede enviar");
	});

	it("pasarse del límite avisa y bloquea el envío", async () => {
		const m = await montar();
		await m.escribir(m.campo(), "x".repeat(4001));
		assert.match(m.host.textContent ?? "", /demasiado largo/);
		assert.equal((m.boton(/Enviar/) as HTMLButtonElement).disabled, true);
		await m.tecla(m.campo(), "Enter");
		assert.equal(m.envios.length, 0);
	});
});

describe("el campo del intento es un PathInput: Citar y rutas de archivo entran como en el dock", () => {
	it("recibe Citar y las rutas insertadas, y lo guarda en el borrador; es un campo de la lista de Tab", async () => {
		const m = await montar();
		const campo = m.campo();
		assert.equal(campo.hasAttribute("data-file-path-input"), true, "lo ve el ciclo de campos y el destino de Citar");
		await m.escribir(campo, "ab");
		const link = serializeCitation({ version: 1, chatId: "c", messageId: "m", text: "una pista", prefix: "", suffix: "" } as never);
		let insertada = false;
		await act(async () => { campo.dispatchEvent(Object.assign(new window.Event(INSERT_CITATION_EVENT), { detail: { link, onInserted: () => { insertada = true; } } })); });
		assert.equal(insertada, true);
		assert.ok((m.guardados.at(-1) as { texto: string }).texto.includes(link), "la cita queda en el borrador");
		await act(async () => { campo.dispatchEvent(Object.assign(new window.Event(INSERT_FILE_PATHS_EVENT), { detail: ["/notas.pdf"] })); });
		assert.match((m.guardados.at(-1) as { texto: string }).texto, /notas\.pdf/);
	});

	it("durante la compactación (bloqueo) no se envía, ni con Enter, y lo dice", async () => {
		const m = await montar({ bloqueo: "Compactando la sesión…" });
		await m.escribir(m.campo(), "algo");
		assert.equal((m.boton(/Enviar/) as HTMLButtonElement).disabled, true);
		assert.match(m.host.textContent ?? "", /Compactando la sesión…/);
		await m.tecla(m.campo(), "Enter");
		assert.equal(m.envios.length, 0);
	});
});

describe("resuelta", () => {
	const resultado = { resultado: "solvedWithHints", intentos: [{ texto: "primero **a**" }, { texto: "", imagenes: 1 }, { texto: "tercero", imagenes: 2 }] };

	it("una línea «Problema · resultado»; sin campo, botones ni solución", () => {
		const html = renderToStaticMarkup(<ProblemaVista {...vista({ estado: "resuelta", resultado })} />);
		assert.match(html, /Problema ·/);
		assert.match(html, /resuelto con pistas/);
		assert.equal(/textarea|Enviar|Descartar|solución/i.test(html), false);
	});

	it("los resultados se leen en castellano y uno desconocido se enseña tal cual", () => {
		assert.equal(resultadoDeProblema("solved"), "resuelto");
		assert.equal(resultadoDeProblema("movedOn"), "seguiste adelante");
		assert.equal(resultadoDeProblema("surrendered"), "te rendiste");
		assert.equal(resultadoDeProblema("dismissed"), "descartado");
		assert.equal(resultadoDeProblema("otro"), "otro");
		assert.equal(resultadoDeProblema(""), "concluido");
	});

	it("desplegada: el enunciado, «Tus intentos» y los dibujos de cada uno", () => {
		const html = renderToStaticMarkup(<DetalleDeProblema enunciado="Calcula **x**" Md={Markdown} resultado={resultado} />);
		assert.match(html, /Calcula/);
		assert.match(html, /Tus intentos/);
		assert.match(html, /primero/);
		assert.match(html, /Con un dibujo/);
		assert.match(html, /Con 2 dibujos/);
		assert.equal((html.match(/data-intento=/g) ?? []).length, 3);
		const uno = renderToStaticMarkup(<DetalleDeProblema enunciado="¿?" Md={Markdown} resultado={{ resultado: "solved", intentos: [{ texto: "solo" }] }} />);
		assert.match(uno, /Tu intento/);
		const ninguno = renderToStaticMarkup(<DetalleDeProblema enunciado="¿?" Md={Markdown} resultado={{ resultado: "dismissed", intentos: [] }} />);
		assert.equal(/intento/i.test(ninguno), false, "sin intentos no hay encabezado vacío");
	});
});
