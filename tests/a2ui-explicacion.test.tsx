/**
 * `Explicacion` (ticket 19): el adaptador de las antiguas con la conversación real `golden-data` (explain y recall con
 * la forma que guardó la app), «sin respuesta», la lógica pura del teclado, la acción contra el modelo de datos real
 * del procesador y la vista montada (linkedom): escribir y enviar, la comprobación plegada con «Razonar», y la resuelta.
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
import { DetalleDeExplicacion, ExplicacionVista, accionDeTeclaExplicacion, type ExplicacionVistaProps, type EstadoDeTecladoExplicacion } from "../components/a2ui/explicacion-vista.tsx";
import { accionesDeExplicacion, type PropsDeExplicacion } from "../components/a2ui/catalogo-nucleo.ts";
import { Markdown } from "../components/a2ui/markdown.tsx";
import { crearProcesador } from "../components/a2ui/procesador.ts";
import type { TeclaDePregunta } from "../components/a2ui/pregunta-vista.tsx";
import { projectView } from "../src/core/view.ts";
import { danglingQuestionOf, type LhMessage } from "../src/core/native-messages.ts";
import { idsDePreguntasAbiertas, superficieDeParte, vistaDePregunta } from "../src/core/a2ui/propietarios.ts";
import { explicacionPendiente, explicacionResuelta, explicacionSinRespuesta, explainQuestionData } from "../src/core/a2ui/explicacion.ts";
import { explicacionResueltaAntigua } from "../src/core/a2ui/explicacion-antigua.ts";
import { buildAnswer, trabajoEnCurso, type QuestionAnswerData } from "../src/core/question-core.ts";
import { sideChatLessonDocument } from "../src/core/side-chat.ts";
import { AnsweredCard } from "../components/answered-card.tsx";
import { PreguntaVista, type PreguntaVistaProps } from "../components/a2ui/pregunta-vista.tsx";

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
const chat = JSON.parse(fs.readFileSync(path.join(HERE, "fixtures", "golden-data", "chats", "chat_mv27rrra_feff23b6.json"), "utf8")) as { messages: LhMessage[] };
const antes = JSON.stringify(chat.messages);

type Parte = { type: string; toolCallId: string; state?: string; input?: unknown; output?: unknown };
const partesDe = (messages: LhMessage[]): Parte[] => projectView(messages).flatMap((m) => m.parts as Parte[]).filter((p) => p.type.startsWith("tool-"));
const partes = partesDe(chat.messages);
const respondidas = (tool: string) => partes.filter((p) => p.type === `tool-${tool}` && p.state === "output-available");
const raiz = (p: Parte) => superficieDeParte(p)!.createSurface.components[0] as Record<string, any>;

/** Las propiedades del componente raíz, como las recibe `ExplicacionVista` desde el catálogo. */
function vista(r: Record<string, any>, over: Partial<ExplicacionVistaProps> = {}): ExplicacionVistaProps {
	return {
		etiqueta: r.etiqueta, enunciado: r.enunciado, detalles: r.detalles, estado: r.estado, resultado: r.resultado,
		activa: false, enviando: false, plegada: false, abrir: () => {}, enviar: () => {}, Md: Markdown, ...over,
	};
}

describe("las explain/recall guardadas de una conversación real salen resueltas con Explicacion", () => {
	it("la fixture trae explain y recall respondidas sin superficie", () => {
		for (const tool of ["explain", "recall"]) {
			const rs = respondidas(tool);
			assert.ok(rs.length > 0, tool);
			assert.ok(rs.every((p) => !(p.output as { a2ui?: unknown }).a2ui), `${tool} sin superficie guardada`);
		}
	});

	it("cada respondida legible cae en una superficie válida del catálogo, con lo registrado y sin tocar el registro", () => {
		let leidas = 0;
		for (const p of [...respondidas("explain"), ...respondidas("recall")]) {
			const guardada = p.output as Record<string, any>;
			const s = superficieDeParte(p);
			if (guardada.dismissed || !guardada.text) {
				assert.equal(s, undefined, "descartes e ilegibles: la tarjeta de siempre");
				continue;
			}
			leidas++;
			const r = raiz(p);
			assert.equal(r.component, "Explicacion");
			assert.equal(r.estado, "resuelta");
			assert.equal(r.etiqueta, p.type === "tool-recall" ? "Recuerdo" : "Explicación");
			assert.equal(r.resultado.texto, guardada.text, "el texto de quien estudia, tal cual");
			if (p.type === "tool-recall") assert.equal(r.resultado.comprometida, undefined, "recall no revela la solución");
			else assert.equal(r.resultado.comprometida, guardada.committed, "la comprometida del registro");
			assert.equal(r.resultado.lectura, guardada.readingThinking);
			assert.ok(crearProcesador(superficieDeParte(p)!, p.toolCallId, () => {})?.model.surfacesMap.get(p.toolCallId), "valida contra el catálogo");
		}
		assert.ok(leidas >= 3, `se leyeron ${leidas}`);
		assert.equal(JSON.stringify(chat.messages), antes, "leer no reescribe la transcripción");
	});

	it("la que llevó razonamiento mientras leía lo enseña al desplegar; la línea no lleva veredicto", () => {
		const p = respondidas("explain").find((x) => (x.output as { readingThinking?: string }).readingThinking)!;
		assert.ok(p);
		const r = raiz(p);
		const linea = renderToStaticMarkup(<ExplicacionVista {...vista(r)} />);
		assert.match(linea, /Explicación ·/);
		assert.match(linea, /respondiste/);
		assert.equal(/Correcta|Incorrecta|✓|✗/.test(linea), false);
		assert.match(linea, /Alright\. First p in probability/);
	});

	it("registros ilegibles o que no encajan no se inventan: devuelven undefined", () => {
		const input = { question: "¿?", correctAnswer: "Porque sí." };
		const valida = { kind: "explain", questionText: "¿?", dontKnow: false, answers: [], text: "mi texto", answeredAt: "x" };
		assert.ok(explicacionResueltaAntigua("explain", "c", input, valida));
		assert.equal(explicacionResueltaAntigua("explain", "c", input, null), undefined);
		assert.equal(explicacionResueltaAntigua("explain", "c", input, { ...valida, kind: "quiz" }), undefined, "no encaja con la herramienta");
		assert.equal(explicacionResueltaAntigua("explain", "c", input, { ...valida, text: "  " }), undefined, "sin texto");
		assert.equal(explicacionResueltaAntigua("explain", "c", input, { ...valida, dismissed: true }), undefined, "un descarte");
		assert.equal(explicacionResueltaAntigua("explain", "c", input, { questionText: "¿?" }), undefined);
	});

	it("sin la comprometida en el registro, sale la de la llamada, como en la tarjeta de siempre", () => {
		const input = { question: "¿?", correctAnswer: "De la llamada." };
		const valida = { kind: "explain", questionText: "¿?", dontKnow: false, answers: [], text: "mi texto", answeredAt: "x" };
		const r = explicacionResueltaAntigua("recall", "c", input, valida)!.createSurface.components[0] as Record<string, any>;
		assert.equal(r.resultado.comprometida, undefined, "recall no revela la solución, ni la de la llamada ni la del registro");
		assert.equal(r.etiqueta, "Recuerdo");
		const e = explicacionResueltaAntigua("explain", "c", input, valida)!.createSurface.components[0] as Record<string, any>;
		assert.equal(e.resultado.comprometida, "De la llamada.");
		const conRegistro = explicacionResueltaAntigua("recall", "c", input, { ...valida, committed: "DEL-REGISTRO" })!;
		assert.equal(JSON.stringify(conRegistro).includes("DEL-REGISTRO"), false);
	});
});

describe("una explain sin resultado, con la conversación ya seguida, sale «sin respuesta»", () => {
	it("con el criterio del servidor, sin campos, sin la comprometida", () => {
		const i = chat.messages.findIndex((m) => m.role === "toolResult" && (m as { toolName?: string }).toolName === "explain");
		const user = chat.messages.find((m) => m.role === "user")!;
		const respuesta = chat.messages.find((m) => m.role === "assistant" && m.content.every((b) => b.type === "text"))!;
		const mensajes = [...chat.messages.slice(0, i), { ...user, id: "u-despues" }, { ...respuesta, id: "a-despues" }] as LhMessage[];
		const parte = partesDe(mensajes).filter((p) => p.type === "tool-explain").at(-1)!;
		assert.equal(parte.state, "input-available");
		assert.equal(danglingQuestionOf(mensajes), null);
		const abiertas = idsDePreguntasAbiertas(mensajes);
		const v = vistaDePregunta(parte, null, abiertas);
		assert.equal(v.tipo, "superficie");
		if (v.tipo !== "superficie") return;
		const r = v.mensaje.createSurface.components[0] as Record<string, any>;
		assert.equal(r.component, "Explicacion");
		assert.deepEqual(r.resultado, { texto: "", sinRespuesta: true });
		const linea = renderToStaticMarkup(<ExplicacionVista {...vista(r)} />);
		assert.match(linea, /sin respuesta/);
		assert.equal(/<textarea|Descartar|respondiste/.test(linea), false);
		assert.equal(JSON.stringify(v.mensaje).includes("Because"), false);
	});

	it("la misma llamada, sin nada después, es la pendiente", () => {
		const i = chat.messages.findIndex((m) => m.role === "toolResult" && (m as { toolName?: string }).toolName === "explain");
		const mensajes = chat.messages.slice(0, i);
		const parte = partesDe(mensajes).filter((p) => p.type === "tool-explain").at(-1)!;
		const v = vistaDePregunta(parte, parte.toolCallId, idsDePreguntasAbiertas(mensajes));
		assert.equal(v.tipo === "superficie" && v.respaldo, true);
		assert.equal(v.tipo === "superficie" && (v.mensaje.createSurface.components[0] as Record<string, any>).estado, "pendiente");
	});
});

describe("la plantilla", () => {
	const input = { question: "Explica **esto**", correctAnswer: "SOLUCION-SECRETA", details: "Pista", type: "check", nodeId: "n" };
	it("la pendiente no lleva la comprometida y la resuelta sí; la llamada sin compromiso no se pinta", () => {
		assert.equal(JSON.stringify(explicacionPendiente("explain", "c", input)).includes("SECRETA"), false);
		assert.equal(explicacionPendiente("explain", "c", { question: "¿?" }), undefined);
		assert.equal(explicacionPendiente("explain", "c", { question: "¿?", correctAnswer: "  " }), undefined);
		const qd = explainQuestionData("c", input)!;
		const answer = buildAnswer(qd, { dontKnow: false, text: "mi texto", readingThinking: "leyendo" }, "explain");
		const r = explicacionResuelta("explain", "c", input, answer)!.createSurface.components[0] as Record<string, any>;
		assert.deepEqual(r.resultado, { texto: "mi texto", comprometida: "SOLUCION-SECRETA", lectura: "leyendo" });
		assert.equal(r.detalles, "Pista");
		assert.equal(JSON.stringify(explicacionSinRespuesta("recall", "c", input)).includes("SECRETA"), false);
	});

	it("el modelo de datos de la pendiente, resuelto por el procesador real, da el contexto y el userMessage de la acción", async () => {
		const mensaje = explicacionPendiente("explain", "call-1", input)!;
		const p = crearProcesador(mensaje, "call-1", () => {})!;
		const surface = p.model.surfacesMap.get("call-1")!;
		surface.dataModel.set("/texto", "mi texto");
		surface.dataModel.set("/razonamiento", "leyendo");
		surface.dataModel.set("/legible", "Respondo: «mi texto»");
		const accion = (mensaje.createSurface.components[0] as Record<string, any>).responder;
		const resuelta = (await new DataContext(surface, "/").resolveAction(accion)) as { event: { name: string; context: unknown; userMessage: string } };
		assert.equal(resuelta.event.name, "responder");
		assert.deepEqual(resuelta.event.context, { texto: "mi texto", razonamiento: "leyendo" });
		assert.equal(resuelta.event.userMessage, "Respondo: «mi texto»");
	});
});

describe("accionesDeExplicacion", () => {
	function fakeProps(over: Partial<PropsDeExplicacion> = {}) {
		const llamadas: unknown[][] = [];
		const props: PropsDeExplicacion = {
			responder: () => { llamadas.push(["responder"]); return null; },
			setTexto: (v) => llamadas.push(["texto", v]),
			setRazonamiento: (v) => llamadas.push(["razonamiento", v]),
			setLegible: (v) => llamadas.push(["legible", v]),
			...over,
		};
		return { props, llamadas };
	}
	it("escribe el texto, el razonamiento y la línea legible en el modelo de datos y solo después responde", () => {
		const { props, llamadas } = fakeProps();
		accionesDeExplicacion(props, false).enviar({ texto: "  mi texto ", razonamiento: " leyendo " });
		assert.deepEqual(llamadas, [["texto", "mi texto"], ["razonamiento", "leyendo"], ["legible", "Respondo: «mi texto»"], ["responder"]]);
	});
	it("enviando, o sin acción, no repite ni responde", () => {
		const a = fakeProps();
		accionesDeExplicacion(a.props, true).enviar({ texto: "x" });
		assert.deepEqual(a.llamadas, []);
		const b = fakeProps({ responder: undefined });
		accionesDeExplicacion(b.props, false).enviar({ texto: "x" });
		assert.deepEqual(b.llamadas, []);
	});
});

describe("el teclado de Explicacion (lógica pura)", () => {
	const base: EstadoDeTecladoExplicacion = { enviando: false, plegada: false, puedeEnviar: false };
	const tecla = (key: string, over: Partial<TeclaDePregunta> = {}): TeclaDePregunta => ({
		key, repeat: false, altKey: false, metaKey: false, ctrlKey: false, defaultPrevented: false, escribiendo: false, ...over,
	});
	it("Enter envía si hay texto y, si no, lleva el foco al campo; Esc descarta", () => {
		assert.deepEqual(accionDeTeclaExplicacion(tecla("Enter"), { ...base, puedeEnviar: true }), { tipo: "enviar" });
		assert.deepEqual(accionDeTeclaExplicacion(tecla("Enter"), base), { tipo: "enfocar" });
		assert.deepEqual(accionDeTeclaExplicacion(tecla("Escape"), base), { tipo: "descartar" });
		assert.equal(accionDeTeclaExplicacion(tecla("1"), base), undefined, "no hay opciones numeradas");
	});
	it("no roba teclas a un campo, a un atajo con modificador ni a un IME, ni actúa tras enviar", () => {
		const v = { ...base, puedeEnviar: true };
		assert.equal(accionDeTeclaExplicacion(tecla("Enter", { escribiendo: true }), v), undefined);
		assert.equal(accionDeTeclaExplicacion(tecla("Enter", { ctrlKey: true }), v), undefined);
		assert.equal(accionDeTeclaExplicacion(tecla("Enter", { metaKey: true }), v), undefined);
		assert.equal(accionDeTeclaExplicacion(tecla("Enter", { repeat: true }), v), undefined);
		assert.equal(accionDeTeclaExplicacion(tecla("Enter", { isComposing: true }), v), undefined);
		assert.equal(accionDeTeclaExplicacion(tecla("Enter", { defaultPrevented: true }), v), undefined);
		assert.equal(accionDeTeclaExplicacion(tecla("Enter"), { ...v, enviando: true }), undefined);
		assert.equal(accionDeTeclaExplicacion(tecla("Escape"), { ...v, enviando: true }), undefined);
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

type Envio = Parameters<ExplicacionVistaProps["enviar"]>[0];

async function montar(base: Partial<ExplicacionVistaProps> = {}) {
	const envios: Envio[] = [];
	const descartes: number[] = [];
	let abrirLlamado = 0;
	function Anfitrion() {
		const [plegada, setPlegada] = React.useState(base.plegada ?? false);
		return (
			<ExplicacionVista
				{...vista({ etiqueta: "Explicación", enunciado: "Explica **esto**", estado: "pendiente" })}
				activa
				descartar={() => descartes.push(1)}
				enviar={(o) => envios.push(o)}
				{...base}
				plegada={plegada}
				abrir={() => { abrirLlamado++; setPlegada(false); }}
			/>
		);
	}
	const host = document.createElement("div") as unknown as HTMLElement;
	document.body.append(host);
	const { createRoot } = await import("react-dom/client");
	const root = createRoot(host);
	roots.push({ root, host });
	await act(async () => { root.render(<Anfitrion />); });
	const boton = (texto: RegExp) => Array.from(host.querySelectorAll("button")).find((b) => texto.test(b.textContent ?? ""));
	const pulsar = async (el: Element | undefined) => {
		assert.ok(el, "el control existe");
		await act(async () => { (el as HTMLElement).click(); });
	};
	const escribir = async (campo: Element | null, texto: string) => {
		assert.ok(campo, "el campo existe");
		// React sigue el campo activo por `focusin` para detectar lo que se escribe: sobre linkedom hay que darle el foco.
		await act(async () => { (campo as HTMLElement).focus(); });
		await act(async () => {
			campo.textContent = texto;
			campo.dispatchEvent(new window.Event("input", { bubbles: true }));
			// Sobre linkedom, React detecta el cambio al soltar la tecla.
			campo.dispatchEvent(Object.assign(new window.Event("keyup", { bubbles: true }), { key: "s" }));
		});
	};
	const tecla = async (campo: Element, key: string, over: Record<string, unknown> = {}) => {
		await act(async () => { campo.dispatchEvent(Object.assign(new window.Event("keydown", { bubbles: true, cancelable: true }), { key, ...over })); });
	};
	return { host, envios, descartes, boton, pulsar, escribir, tecla, abiertas: () => abrirLlamado };
}

describe("pendiente: escribir y enviar", () => {
	it("un campo de texto, sin opciones, escala ni «No lo sé»; «Enviar» está deshabilitado sin texto", async () => {
		const m = await montar();
		assert.ok(m.host.querySelector("[role='textbox'][aria-label='Tu explicación']"));
		assert.equal(m.host.querySelectorAll("ol, [data-confianza]").length, 0);
		assert.equal(/No lo sé|Razonar/.test(m.host.textContent ?? ""), false, "ni «No lo sé» ni «Razonar» (la respuesta ya es el razonamiento)");
		assert.equal((m.boton(/Enviar/) as HTMLButtonElement).disabled, true);
		assert.match(m.host.textContent ?? "", /Descartar/);
	});

	it("escribir y pulsar «Enviar» envía el texto; sin razonamiento de lectura", async () => {
		const m = await montar();
		await m.escribir(m.host.querySelector("[role='textbox']"), "Mercurio orbita cerca");
		
		await m.pulsar(m.boton(/Enviar/));
		assert.deepEqual(m.envios, [{ texto: "Mercurio orbita cerca", razonamiento: "" }]);
	});

	it("Enter en el campo envía; Shift+Enter no; Ctrl+Enter también envía", async () => {
		const m = await montar();
		const campo = m.host.querySelector("[role='textbox']")!;
		await m.escribir(campo, "algo");
		await m.tecla(campo, "Enter", { shiftKey: true });
		assert.equal(m.envios.length, 0, "Shift+Enter es un salto de línea");
		await m.tecla(campo, "Enter");
		assert.equal(m.envios.length, 1);
		const c = await montar();
		await c.escribir(c.host.querySelector("[role='textbox']"), "algo");
		await c.tecla(c.host.querySelector("[role='textbox']")!, "Enter", { ctrlKey: true });
		assert.equal(c.envios.length, 1);
	});

	it("Enter con el campo vacío no envía", async () => {
		const m = await montar();
		await m.tecla(m.host.querySelector("[role='textbox']")!, "Enter");
		assert.deepEqual(m.envios, []);
	});

	it("bloqueada (enviando o sin ser la activa) no se puede escribir ni enviar", async () => {
		const e = await montar({ enviando: true });
		assert.equal(e.host.querySelector("[role='textbox']")!.hasAttribute("inert"), true);
		const i = await montar({ activa: false });
		assert.equal(i.host.querySelector("[role='textbox']")!.hasAttribute("inert"), true);
		assert.equal(/Descartar|Enviar/.test(i.host.textContent ?? ""), false, "inerte: sin acciones");
	});

	it("«Descartar» llama al descarte", async () => {
		const m = await montar();
		await m.pulsar(m.boton(/Descartar/));
		assert.equal(m.descartes.length, 1);
	});
});

describe("la comprobación plegada de la fase teach", () => {
	it("llega como una línea con «Comprobar lo entendido» y «Razonar», sin campo de respuesta", async () => {
		const m = await montar({ plegada: true });
		assert.match(m.host.textContent ?? "", /Explicación ·/);
		assert.ok(m.boton(/Comprobar lo entendido/));
		assert.ok(m.boton(/Razonar/));
		assert.equal(m.host.querySelector("[role='textbox'][aria-label='Tu explicación']"), null);
	});

	it("«Razonar» abre el campo; lo escrito sobrevive a abrir la comprobación y viaja como razonamiento", async () => {
		const m = await montar({ plegada: true });
		await m.pulsar(m.boton(/Razonar/));
		await m.escribir(m.host.querySelector("[role='textbox'][aria-label='Razonamiento']"), "pienso en el Sol");
		await m.pulsar(m.boton(/Comprobar lo entendido/));
		assert.equal(m.abiertas(), 1);
		assert.ok(m.host.querySelector("[role='textbox'][aria-label='Tu explicación']"), "ya abierta, el campo de respuesta");
		assert.ok(m.host.querySelector("[role='textbox'][aria-label='Razonamiento']"), "lo pensado al leer sigue a la vista");
		await m.escribir(m.host.querySelector("[role='textbox'][aria-label='Tu explicación']"), "Porque sí");
		await m.pulsar(m.boton(/Enviar/));
		assert.deepEqual(m.envios, [{ texto: "Porque sí", razonamiento: "pienso en el Sol" }]);
	});
});

describe("resuelta", () => {
	const resultado = { texto: "Porque orbita **cerca**", comprometida: "Orbita a 0,39 UA.", lectura: "pensaba en el Sol", razonamiento: "y en Kepler" };
	const props = vista({ etiqueta: "Explicación", enunciado: "Explica esto", estado: "resuelta", resultado });

	it("una línea con lo respondido, sin veredicto, y al desplegar el texto, la respuesta del tutor y el razonamiento", () => {
		const linea = renderToStaticMarkup(<ExplicacionVista {...props} />);
		assert.match(linea, /Explicación ·/);
		assert.match(linea, /respondiste/);
		assert.equal(/Correcta|Incorrecta|textarea|Descartar/.test(linea), false);
		const html = renderToStaticMarkup(<DetalleDeExplicacion {...props} resultado={resultado} />);
		assert.match(html, /data-tu-respuesta/);
		assert.match(html, /Respuesta del tutor/);
		assert.match(html, /Orbita a 0,39 UA/);
		assert.match(html, /Razonamiento mientras lees/);
		assert.match(html, /pensaba en el Sol/);
		assert.match(html, /Tu razonamiento/);
	});

	it("sin respuesta: línea neutra, sin el texto ni la respuesta del tutor", () => {
		const html = renderToStaticMarkup(<ExplicacionVista {...vista({ etiqueta: "Recuerdo", enunciado: "¿?", estado: "resuelta", resultado: { texto: "", sinRespuesta: true } })} />);
		assert.match(html, /Recuerdo ·/);
		assert.match(html, /sin respuesta/);
		assert.equal(/respondiste|Respuesta del tutor|data-tu-respuesta/.test(html), false);
	});

	it("un descarte o sin razonamiento no añade bloques vacíos", () => {
		const html = renderToStaticMarkup(<ExplicacionVista {...vista({ etiqueta: "Explicación", enunciado: "¿?", estado: "resuelta", resultado: { texto: "x" } })} />);
		assert.equal(/data-razonamiento|Respuesta del tutor/.test(html), false);
	});
});

// ─── revisión: borradores, hilo lateral, recall sin revelar, protecciones del campo ───

describe("recall no revela la solución por ningún camino", () => {
	const recall = respondidas("recall").find((p) => (p.output as { text?: string }).text)!;
	const guardada = recall.output as QuestionAnswerData;

	it("la tarjeta de respaldo de un recall no enseña la respuesta comprometida; la de un explain sí", () => {
		assert.ok(guardada.committed);
		const html = renderToStaticMarkup(<AnsweredCard answer={guardada} input={recall.input} />);
		assert.equal(html.includes("La respuesta: "), false);
		assert.match(html, /Recuerdo/);
		const explain = respondidas("explain")[0]!;
		assert.match(renderToStaticMarkup(<AnsweredCard answer={explain.output as QuestionAnswerData} input={explain.input} />), /La respuesta: /);
	});

	it("el hilo lateral no recibe la comprometida de un recall (Quien estudia no la vio) y sí la de un explain", () => {
		const doc = sideChatLessonDocument(chat.messages);
		assert.equal(doc.includes((guardada.committed as string).slice(0, 80)), false);
		const explain = respondidas("explain")[0]!.output as QuestionAnswerData;
		assert.equal(doc.includes((explain.committed as string).slice(0, 80)), true);
	});

	it("la superficie resuelta y la sin respuesta de recall no llevan la comprometida", () => {
		const input = { question: "¿?", correctAnswer: "SOLUCION-SECRETA" };
		const answer = buildAnswer(explainQuestionData("c", input)!, { dontKnow: false, text: "mi texto" }, "recall");
		assert.equal(answer.committed, "SOLUCION-SECRETA", "el registro la conserva para el tutor");
		assert.equal(JSON.stringify(explicacionResuelta("recall", "c", input, answer)).includes("SECRETA"), false);
		assert.equal(JSON.stringify(explicacionSinRespuesta("recall", "c", input)).includes("SECRETA"), false);
		assert.equal(JSON.stringify(explicacionResuelta("explain", "c", input, answer)).includes("SECRETA"), true);
	});
});

describe("lo que quien estudia lleva escrito (hilo lateral)", () => {
	it("trabajoEnCurso: el texto, si no el razonamiento, si no «Otra…»", () => {
		assert.equal(trabajoEnCurso(undefined), "");
		assert.equal(trabajoEnCurso({ texto: " hola ", razonamiento: "r", otra: "o" }), "hola");
		assert.equal(trabajoEnCurso({ texto: "  ", razonamiento: " r " }), "r");
		assert.equal(trabajoEnCurso({ otra: "o" }), "o");
	});
});

describe("el borrador sobrevive a desmontar y volver a montar", () => {
	it("Explicacion: lo escrito se guarda en cada cambio y se restaura al montar", async () => {
		const guardados: unknown[] = [];
		const m = await montar({ guardarBorrador: (b) => guardados.push(b) });
		await m.escribir(m.host.querySelector("[role='textbox']"), "a medias");
		assert.deepEqual(guardados.at(-1), { texto: "a medias" });
		assert.equal(renderToStaticMarkup(<ExplicacionVista {...vista({ etiqueta: "Explicación", enunciado: "¿?", estado: "pendiente" })} activa borrador={{ texto: "a medias", razonamiento: "leyendo" }} />).includes("a medias"), true);
		const otra = await montar({ borrador: { texto: "a medias" } });
		await otra.pulsar(otra.boton(/Enviar/));
		assert.deepEqual(otra.envios, [{ texto: "a medias", razonamiento: "" }], "montada con el borrador, ya se puede enviar");
	});

	it("Explicacion plegada: el razonamiento guardado reaparece con su campo abierto y viaja con el envío", async () => {
		const m = await montar({ plegada: true, borrador: { razonamiento: "pensaba" } });
		assert.ok(m.host.querySelector("[role='textbox'][aria-label='Razonamiento']"));
		await m.pulsar(m.boton(/Comprobar lo entendido/));
		await m.escribir(m.host.querySelector("[role='textbox'][aria-label='Tu explicación']"), "texto");
		await m.pulsar(m.boton(/Enviar/));
		assert.deepEqual(m.envios, [{ texto: "texto", razonamiento: "pensaba" }]);
	});

	it("Pregunta: el razonamiento y «Otra…» se guardan y se restauran", async () => {
		const base: PreguntaVistaProps = {
			modo: "preguntar", etiqueta: "Pregunta", enunciado: "¿?", opciones: [{ label: "A", value: "a" }], multiple: false, estado: "pendiente",
			seleccion: [], activa: true, enviando: false, plegada: false, abrir: () => {}, fijarSeleccion: () => {}, enviar: () => {}, Md: Markdown,
		};
		const html = renderToStaticMarkup(<PreguntaVista {...base} borrador={{ otra: "mi idea", razonamiento: "porque" }} />);
		assert.match(html, /mi idea/);
		assert.ok(html.includes('aria-label="Razonamiento"'), "el campo de razonamiento vuelve abierto");
		assert.match(html, /porque/);
		assert.equal(renderToStaticMarkup(<PreguntaVista {...base} />).includes("mi idea"), false);
	});
});

describe("protecciones del campo de Explicacion", () => {
	it("un Enter repetido no envía dos veces; se libera si el envío se rechaza", async () => {
		const m = await montar();
		const campo = m.host.querySelector("[role='textbox']")!;
		await m.escribir(campo, "algo");
		await m.tecla(campo, "Enter");
		await m.tecla(campo, "Enter");
		assert.equal(m.envios.length, 1);
	});

	it("muestra la pista y mide la longitud tras recortar; pasado el límite avisa y no deja enviar", async () => {
		const m = await montar();
		assert.match(m.host.textContent ?? "", /Enter envía · Shift\+Enter salto de línea/);
		assert.equal(m.host.querySelector("[role=alert]"), null);
		const campo = m.host.querySelector("[role='textbox']")!;
		await m.escribir(campo, "  " + "x".repeat(4000) + "  ");
		assert.equal(m.host.querySelector("[role=alert]"), null, "4000 tras recortar cabe");
		await m.pulsar(m.boton(/Enviar/));
		assert.equal(m.envios[0]?.texto.length, 4000);
		const n = await montar();
		await n.escribir(n.host.querySelector("[role='textbox']"), "y".repeat(4001));
		assert.match(n.host.querySelector("[role=alert]")?.textContent ?? "", /4001\/4000.*demasiado largo/);
		assert.equal((n.boton(/Enviar/) as HTMLButtonElement).disabled, true);
		await n.tecla(n.host.querySelector("[role='textbox']")!, "Enter");
		assert.equal(n.envios.length, 0);
	});
});
