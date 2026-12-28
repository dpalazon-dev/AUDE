/**
 * La interacción de `Pregunta` montada de verdad (linkedom): los dos pasos de comprobar y sondear (elegir, congelar,
 * declarar la seguridad y enviar), volver al paso 1, y el razonamiento que viaja con el envío. El teclado en sí es la
 * función pura `accionDeTecla` (render-a2ui-pregunta.test.tsx); aquí se recorre el mismo camino con el ratón, que la
 * spec exige equivalente.
 */

import React, { act, useState } from "react";
(globalThis as Record<string, unknown>).React = React;
(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { parseHTML } from "linkedom";
import type { Root } from "react-dom/client";
import { PreguntaVista, type PreguntaVistaProps } from "../components/a2ui/pregunta-vista.tsx";
import { Markdown } from "../components/a2ui/markdown.tsx";

const { window, document } = parseHTML("<html><body></body></html>");
Object.assign(globalThis, { window, document, Element: window.Element, HTMLElement: window.HTMLElement, Event: window.Event });
let activo: Element = document.body;
Object.defineProperty(document, "activeElement", { get: () => activo });
// linkedom no mueve el foco ni lo anuncia: React sigue el campo activo por `focusin` (y, sin `input` nativo, por
// `attachEvent`) para detectar lo que se escribe.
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

const roots: { root: Root; host: HTMLElement }[] = [];
afterEach(async () => {
	for (const { root, host } of roots.splice(0)) {
		await act(async () => { root.unmount(); });
		host.remove();
	}
});

type Envio = Parameters<PreguntaVistaProps["enviar"]>[0];

/** Una `Pregunta` con su selección en estado, como la deja el modelo de datos de la superficie. */
async function montar(base: Partial<PreguntaVistaProps> = {}) {
	const envios: Envio[] = [];
	function Anfitrion() {
		const [seleccion, setSeleccion] = useState<string[]>([]);
		const [plegada, setPlegada] = useState(base.plegada ?? false);
		return (
			<PreguntaVista
				modo="comprobar"
				etiqueta="Comprobación"
				enunciado="¿Cuál?"
				opciones={[{ label: "Alfa", value: "a" }, { label: "Beta", value: "b" }]}
				multiple={false}
				estado="pendiente"
				seleccion={seleccion}
				activa
				enviando={false}
				descartar={() => {}}
				fijarSeleccion={setSeleccion}
				enviar={(o) => envios.push(o)}
				Md={Markdown}
				{...base}
				// Abrir la comprobación la despliega en el sitio, como hace la superficie (el estado del razonamiento no se pierde).
				plegada={plegada}
				abrir={() => { base.abrir?.(); setPlegada(false); }}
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
	return { host, envios, boton, pulsar };
}

describe("comprobar y sondear: dos pasos", () => {
	it("elegir y «Comprobar» no envía: congela las opciones y pide la seguridad, sin valor por defecto", async () => {
		const m = await montar();
		assert.equal(m.host.querySelector("[data-confianza]"), null, "al principio no hay escala");
		await m.pulsar(m.boton(/Alfa/));
		await m.pulsar(m.boton(/Comprobar/));
		assert.equal(m.envios.length, 0, "no se envía sin seguridad");
		assert.equal(m.host.querySelector("[data-paso]")!.getAttribute("data-paso"), "2");
		const escala = m.host.querySelector("[data-confianza]")!;
		assert.match(escala.textContent ?? "", /¿Qué seguridad tienes\?/);
		const numeros = Array.from(escala.querySelectorAll("button")).map((b) => (b.textContent ?? "").replace(/\s+/g, ""));
		assert.deepEqual(numeros, ["10", "230", "350", "470", "590", "6100"], "teclas 1–6 con los topes de la escala");
		const opciones = Array.from(m.host.querySelectorAll("ol button")) as HTMLButtonElement[];
		assert.ok(opciones.every((b) => b.disabled), "las opciones quedan congeladas");
	});

	it("pulsar un número de la escala envía a la vez con esa seguridad y el razonamiento escrito", async () => {
		const m = await montar();
		await m.pulsar(m.boton(/Razonar/));
		const campo = m.host.querySelector("[role='textbox']")!;
		assert.ok(campo, "«Razonar» despliega el campo");
		await act(async () => {
			campo.textContent = "porque sí";
			campo.dispatchEvent(new window.Event("input", { bubbles: true }));
			// Sobre linkedom, React detecta el cambio al soltar la tecla.
			campo.dispatchEvent(Object.assign(new window.Event("keyup", { bubbles: true }), { key: "s" }));
		});
		await m.pulsar(m.boton(/Beta/));
		await m.pulsar(m.boton(/Comprobar/));
		await m.pulsar(m.boton(/70/));
		assert.deepEqual(m.envios, [{ confianza: 70, razonamiento: "porque sí" }]);
	});

	it("«Cambiar respuesta» vuelve al paso 1 sin enviar; «No lo sé» envía sin seguridad", async () => {
		const m = await montar();
		await m.pulsar(m.boton(/Alfa/));
		await m.pulsar(m.boton(/Comprobar/));
		await m.pulsar(m.boton(/Cambiar respuesta/));
		assert.equal(m.host.querySelector("[data-paso]")!.getAttribute("data-paso"), "1");
		assert.equal(m.host.querySelector("[data-confianza]"), null);
		assert.equal(m.envios.length, 0);
		await m.pulsar(m.boton(/No lo sé/));
		assert.deepEqual(m.envios, [{ noLoSe: true, razonamiento: "" }]);
	});

	it("sin selección «Comprobar» está deshabilitado", async () => {
		const m = await montar();
		assert.equal((m.boton(/Comprobar/) as HTMLButtonElement).disabled, true);
	});
});

describe("preguntar: sin seguridad", () => {
	it("elegir una opción la envía, sin pulsar además «Enviar» y sin escala", async () => {
		const m = await montar({ modo: "preguntar", etiqueta: "Pregunta" });
		await m.pulsar(m.boton(/Alfa/));
		assert.deepEqual(m.envios, [{ razonamiento: "" }]);
		assert.equal(m.host.querySelector("[data-confianza]"), null);
		assert.equal(m.boton(/No lo sé/), undefined);
	});

	it("no envía sola si admite varias, si se está razonando o si se escribe una respuesta propia", async () => {
		const varias = await montar({ modo: "preguntar", multiple: true });
		await varias.pulsar(varias.boton(/Alfa/));
		assert.equal(varias.envios.length, 0);
		await varias.pulsar(varias.boton(/Enviar/));
		assert.equal(varias.envios.length, 1);

		const razona = await montar({ modo: "preguntar" });
		await razona.pulsar(razona.boton(/Razonar/));
		await razona.pulsar(razona.boton(/Alfa/));
		assert.equal(razona.envios.length, 0);

		const otra = await montar({ modo: "preguntar", borrador: { otra: "la mía" } });
		await otra.pulsar(otra.boton(/Alfa/));
		assert.equal(otra.envios.length, 0);
		await otra.pulsar(otra.boton(/Enviar/));
		assert.equal(otra.envios.length, 1);
	});

	it("con el envío bloqueado (compactación) elegir no envía", async () => {
		const m = await montar({ modo: "preguntar", bloqueo: "Compactando la sesión…" });
		await m.pulsar(m.boton(/Alfa/));
		assert.equal(m.envios.length, 0);
	});

	it("«Otra…» sola no envía hasta que tiene texto; sin opciones solo hay campo", async () => {
		const m = await montar({ modo: "preguntar", etiqueta: "Pregunta" });
		assert.equal((m.boton(/Enviar/) as HTMLButtonElement).disabled, true);
		const libre = await montar({ modo: "preguntar", opciones: [] });
		assert.ok(libre.host.querySelector("[role='textbox'][aria-label='Tu respuesta']"));
		assert.equal(libre.host.querySelector("ol"), null);
	});
});

describe("campos libres: PathInput, límite y compactación", () => {
	it("la respuesta libre, «Otra…» y «Razonar» son PathInput (Citar y rutas) y no admiten un texto desmesurado", async () => {
		const libre = await montar({ modo: "preguntar", opciones: [] });
		assert.equal(libre.host.querySelector("[role='textbox'][aria-label='Tu respuesta']")?.hasAttribute("data-file-path-input"), true);
		const otra = await montar({ modo: "preguntar" });
		assert.equal(otra.host.querySelector("[role='textbox'][aria-label='Otra respuesta']")?.hasAttribute("data-file-path-input"), true);
		const razonar = await montar({ plegada: true });
		await razonar.pulsar(razonar.boton(/Razonar/));
		assert.equal(razonar.host.querySelector("[role='textbox'][aria-label='Razonamiento']")?.hasAttribute("data-file-path-input"), true);
	});

	it("pasarse del límite avisa y bloquea el envío; con el bloqueo de la compactación tampoco se envía y se dice", async () => {
		const m = await montar({ modo: "preguntar", opciones: [] });
		const campo = m.host.querySelector("[role='textbox']")!;
		await act(async () => { campo.textContent = "x".repeat(4001); campo.dispatchEvent(new window.Event("input", { bubbles: true })); });
		assert.match(m.host.textContent ?? "", /demasiado largo/);
		assert.equal((m.boton(/Enviar/) as HTMLButtonElement).disabled, true);
		const b = await montar({ modo: "preguntar", opciones: [], bloqueo: "Compactando la sesión…" });
		const c = b.host.querySelector("[role='textbox']")!;
		await act(async () => { c.textContent = "hola"; c.dispatchEvent(new window.Event("input", { bubbles: true })); });
		assert.equal((b.boton(/Enviar/) as HTMLButtonElement).disabled, true);
		assert.match(b.host.textContent ?? "", /Compactando la sesión…/);
	});
});

describe("comprobación plegada", () => {
	it("«Comprobar lo entendido» la abre", async () => {
		let abierta = 0;
		const m = await montar({ plegada: true, abrir: () => { abierta++; } });
		await m.pulsar(m.boton(/Comprobar lo entendido/));
		assert.equal(abierta, 1);
	});

	it("lleva también «Razonar R»: escribir mientras se lee no abre la pregunta, y el texto pasa a su razonamiento al abrirla", async () => {
		let abiertas = 0;
		const m = await montar({ plegada: true, abrir: () => { abiertas++; } });
		assert.match(m.boton(/Razonar/)?.textContent ?? "", /Razonar\s*R/);
		await m.pulsar(m.boton(/Razonar/));
		assert.equal(abiertas, 0, "razonar no abre la comprobación");
		assert.equal(m.host.querySelector("[data-estado='plegada']") !== null, true);
		assert.equal(m.host.querySelector("ol"), null, "la pregunta sigue sin verse");
		const campo = m.host.querySelector("[role='textbox']")!;
		assert.equal(campo.getAttribute("data-placeholder"), "Lo que se te ocurra mientras lees.");
		assert.equal(document.activeElement, campo, "«Razonar» enfoca el campo");
		await act(async () => {
			campo.textContent = "pienso que sí";
			campo.dispatchEvent(new window.Event("input", { bubbles: true }));
			campo.dispatchEvent(Object.assign(new window.Event("keyup", { bubbles: true }), { key: "s" }));
		});
		// Enter en el campo abre la comprobación, sin dejar el foco en el campo (el teclado pasa a la pregunta).
		await act(async () => {
			campo.dispatchEvent(Object.assign(new window.Event("keydown", { bubbles: true, cancelable: true }), { key: "Enter", shiftKey: false }));
		});
		assert.equal(abiertas, 1);
		assert.equal(m.host.querySelector("[data-estado='pendiente']") !== null, true, "la pregunta se ve");
		const ahora = m.host.querySelector("[role='textbox']") as HTMLElement;
		assert.equal(ahora.getAttribute("data-placeholder"), "¿Por qué esta respuesta? Lo que se te ocurra.");
		assert.notEqual(document.activeElement, ahora, "no roba el foco al abrir");
		await m.pulsar(m.boton(/Alfa/));
		await m.pulsar(m.boton(/Comprobar/));
		await m.pulsar(m.boton(/90/));
		assert.deepEqual(m.envios, [{ confianza: 90, razonamiento: "pienso que sí" }]);
	});

	it("una pregunta que no espera respuesta no ofrece «Razonar»", async () => {
		const m = await montar({ plegada: true, activa: false });
		assert.equal(m.boton(/Razonar/), undefined);
	});
});
