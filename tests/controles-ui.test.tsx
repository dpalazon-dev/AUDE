/**
 * Los controles propios sobre Radix (diálogo de confirmación, casilla, interruptor y radios), montados de verdad: lo que
 * antes hacían `window.confirm`, `<input type="checkbox">` y los botones con `role` a mano.
 */
import React, { act, useState } from "react";
(globalThis as Record<string, unknown>).React = React;
import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { createRoot, type Root } from "react-dom/client";
import { parseHTML } from "linkedom";
import { installModalDom } from "./modal-dom.ts";
import { installSelectDom } from "./helpers/select-dom.ts";

// Radix elige sus efectos al importarse: se carga con un DOM, como en el navegador.
const bootstrap = parseHTML("<html><body></body></html>");
const bootstrapGlobals = new Map(["window", "document"].map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
Object.assign(globalThis, { window: bootstrap.window, document: bootstrap.document });
const { useConfirmar } = await import("../components/use-confirmar.tsx");
const { Checkbox } = await import("../components/ui/checkbox.tsx");
const { Switch } = await import("../components/ui/switch.tsx");
const { RadioGroup, RadioGroupItem } = await import("../components/ui/radio-group.tsx");
for (const [key, descriptor] of bootstrapGlobals) { if (descriptor) Object.defineProperty(globalThis, key, descriptor); else Reflect.deleteProperty(globalThis, key); }

let root: Root | null = null;
let restore: (() => void) | null = null;

afterEach(async () => {
	await act(async () => { root?.unmount(); });
	await new Promise(r => setTimeout(r, 0));
	root = null;
	restore?.();
	restore = null;
});

async function montar(elemento: React.ReactElement) {
	const dom = parseHTML("<html><head></head><body><div id='root'></div></body></html>");
	const globals: Record<string, unknown> = {
		window: dom.window, document: dom.document, HTMLElement: dom.window.HTMLElement, Element: dom.window.Element,
		ShadowRoot: dom.window.ShadowRoot, IS_REACT_ACT_ENVIRONMENT: true,
	};
	const saved = new Map(Object.keys(globals).map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
	Object.assign(globalThis, globals);
	const restoreModal = installModalDom(dom);
	const restoreSelect = installSelectDom(dom);
	Object.assign(dom.window, {
		location: { hash: "", pathname: "/", search: "" },
		matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
	});
	restore = () => {
		restoreSelect(); restoreModal();
		for (const [key, descriptor] of saved) { if (descriptor) Object.defineProperty(globalThis, key, descriptor); else Reflect.deleteProperty(globalThis, key); }
	};
	root = createRoot(dom.document.querySelector("#root")!);
	await act(async () => { root!.render(elemento); });
	const q = (selector: string) => dom.document.querySelector<HTMLElement>(selector)!;
	const clic = async (el: Element) => { await act(async () => { (el as HTMLElement).click(); }); };
	const boton = (texto: string) => [...dom.document.querySelectorAll<HTMLElement>("button")].find(b => b.textContent === texto);
	return { dom, q, clic, boton };
}

describe("useConfirmar", () => {
	function Prueba({ respuestas }: { respuestas: boolean[] }) {
		const { confirmar, dialogo } = useConfirmar();
		return <>
			<button type="button" data-testid="borrar" onClick={() => void confirmar({
				titulo: "¿Mover «Álgebra» a la papelera?", descripcion: "Sale de Cuadernos.", confirmar: "Mover a la papelera", destructiva: true,
			}).then(r => respuestas.push(r))}>Borrar</button>
			{dialogo}
		</>;
	}

	it("pregunta con título, descripción, «Cancelar» y un verbo; aceptar devuelve true", async () => {
		const respuestas: boolean[] = [];
		const { q, clic, boton, dom } = await montar(<Prueba respuestas={respuestas} />);
		await clic(q('[data-testid="borrar"]'));
		const dialogo = q('[role="alertdialog"]');
		assert.ok(dialogo, "el diálogo se abre");
		assert.match(dialogo.textContent ?? "", /¿Mover «Álgebra» a la papelera\?/);
		assert.match(dialogo.textContent ?? "", /Sale de Cuadernos\./);
		assert.ok(boton("Cancelar"));
		assert.match(boton("Mover a la papelera")!.className, /bg-destructive/, "la acción destructiva usa el color de error");
		await clic(boton("Mover a la papelera")!);
		assert.deepEqual(respuestas, [true]);
		assert.equal(dom.document.querySelector('[role="alertdialog"]'), null, "se cierra");
	});

	it("«Cancelar» devuelve false", async () => {
		const respuestas: boolean[] = [];
		const { q, clic, boton } = await montar(<Prueba respuestas={respuestas} />);
		await clic(q('[data-testid="borrar"]'));
		await clic(boton("Cancelar")!);
		assert.deepEqual(respuestas, [false]);
	});
});

describe("Checkbox, Switch y RadioGroup", () => {
	function Prueba() {
		const [casilla, setCasilla] = useState(false);
		const [interruptor, setInterruptor] = useState(false);
		const [radio, setRadio] = useState("a");
		return <>
			<Checkbox aria-label="casilla" checked={casilla} onCheckedChange={v => setCasilla(v === true)} />
			<Switch aria-label="interruptor" checked={interruptor} onCheckedChange={setInterruptor} />
			<RadioGroup aria-label="grupo" value={radio} onValueChange={setRadio}>
				<RadioGroupItem value="a" aria-label="A" />
				<RadioGroupItem value="b" aria-label="B" />
			</RadioGroup>
			<output data-testid="estado">{`${casilla}|${interruptor}|${radio}`}</output>
		</>;
	}

	it("cada control cambia su estado al pulsarlo y lo declara con su rol", async () => {
		const { q, clic } = await montar(<Prueba />);
		assert.equal(q('[role="checkbox"]').getAttribute("aria-checked"), "false");
		assert.equal(q('[role="switch"]').getAttribute("aria-checked"), "false");
		assert.equal(q('[role="radiogroup"]').getAttribute("aria-label"), "grupo");
		await clic(q('[role="checkbox"]'));
		await clic(q('[role="switch"]'));
		await clic(q('[role="radio"][aria-label="B"]'));
		assert.equal(q('[data-testid="estado"]').textContent, "true|true|b");
		assert.equal(q('[role="checkbox"]').getAttribute("data-state"), "checked");
		assert.equal(q('[role="switch"]').getAttribute("data-state"), "checked");
		assert.equal(q('[role="radio"][aria-label="B"]').getAttribute("aria-checked"), "true");
		assert.equal(q('[role="radio"][aria-label="A"]').getAttribute("aria-checked"), "false");
	});
});
