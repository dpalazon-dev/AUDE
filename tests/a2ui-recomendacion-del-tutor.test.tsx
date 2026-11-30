/**
 * `RecomendacionDelTutor` (ticket 18 de agente-proactivo), montada de verdad (linkedom) con el renderer A2UI, el catálogo
 * `estudio` y las capas de interacción de la app (`HostDialog`): el spotlight como diálogo modal con el resto inerte, el foco
 * al bocadillo y luego a la píldora principal, las flechas y Intro entre píldoras, Esc y clic en la penumbra como «Más tarde»,
 * saltar la secuencia con una tecla o un clic, el anuncio único para el lector de pantalla y el movimiento reducido. Las
 * decisiones salen por `/api/estudio` y «Hablarlo» por `/api/chats` (el cliente externo, `fetch`, se simula); el diseño de
 * la caja de la evidencia se simula con lo que el navegador daría (`getBoundingClientRect`, `matchMedia`).
 */

import { colocarTutor } from "../components/a2ui/colocar-tutor.ts";
import React, { act } from "react";
(globalThis as Record<string, unknown>).React = React;
(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

import { document, window } from "./helpers/linkedom-global.ts";
import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import type { Root } from "react-dom/client";
import { InteractionLayersProvider } from "../components/interaction-layers.tsx";
import { SuperficieDeRegistro } from "../components/a2ui/superficie-de-registro.tsx";
import { PAUSAS_DEL_TUTOR_MS } from "../components/a2ui/recomendacion-del-tutor-vista.tsx";
import { recomendacionDelTutor, type DatosDeRecomendacionDelTutor } from "../src/core/a2ui/recomendacion-del-tutor.ts";
import { installModalDom } from "./modal-dom.ts";

const restaurarDom = installModalDom({ window, document } as unknown as Parameters<typeof installModalDom>[0]);
const ventana = window as unknown as Record<string, unknown> & { HTMLElement: { prototype: Record<string, unknown> } };

const DATOS: DatosDeRecomendacionDelTutor = {
	id: "r1", estado: "vigente", ancla: "p1", elementos: ["e1"], titulo: "Resolver la hoja 1",
	visto: "«Resolver la hoja 1» sigue pendiente en «Dominar álgebra» y no tiene una conversación abierta.",
	recomendado: "Te recomiendo plantearla con el tutor antes de empezar.",
};
const TEXTO_COMPLETO = `El tutor: ${DATOS.visto} ${DATOS.recomendado}`;
const CAJA = { left: 100, top: 200, right: 500, bottom: 420, width: 400, height: 220, x: 100, y: 200 };
const SIN_CAJA = { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0, x: 0, y: 0 };

const roots: { root: Root; host: HTMLElement }[] = [];
const fetchOriginal = globalThis.fetch;
let llamadas: { url: string; operation?: string; input?: unknown; body?: unknown }[] = [];
let responder: (operation: string) => { status?: number; body: unknown } = () => ({ body: { result: {} } });
let superficie: DatosDeRecomendacionDelTutor = DATOS;
/** Lo que el navegador da y linkedom no: `matchMedia` con su cambio y `ResizeObserver` que se dispara a mano. */
let cambiosDeMovimiento: Array<() => void> = [];
let preferencia = { reducido: false };
let observadores: Array<() => void> = [];
function simularNavegador(reducido: boolean) {
	preferencia = { reducido };
	cambiosDeMovimiento = [];
	observadores = [];
	ventana.matchMedia = () => ({
		get matches() { return preferencia.reducido; },
		addEventListener: (_: string, f: () => void) => { cambiosDeMovimiento.push(f); },
		removeEventListener: (_: string, f: () => void) => { cambiosDeMovimiento = cambiosDeMovimiento.filter((x) => x !== f); },
	});
	(globalThis as Record<string, unknown>).ResizeObserver = class { constructor(f: () => void) { observadores.push(f); } observe() {} disconnect() {} };
}

beforeEach(() => {
	llamadas = [];
	superficie = DATOS;
	responder = () => ({ body: { result: {} } });
	simularNavegador(false);
	ventana.HTMLElement.prototype.getBoundingClientRect = function (this: HTMLElement) { return this.hasAttribute("data-evidencia-del-tutor") ? CAJA : SIN_CAJA; };
	globalThis.fetch = (async (url: string, init?: RequestInit) => {
		const cuerpo = JSON.parse(String(init?.body)) as { operation?: string; input?: unknown; title?: string; studyContext?: unknown };
		llamadas.push({ url, operation: cuerpo.operation, input: cuerpo.input, body: url === "/api/chats" ? cuerpo : undefined });
		if (url === "/api/chats") return Response.json({ id: "c9", title: cuerpo.title });
		if (cuerpo.operation === "superficie") return Response.json({ result: { surface: recomendacionDelTutor(superficie) } });
		const r = responder(cuerpo.operation!);
		return Response.json(r.body, { status: r.status ?? 200 });
	}) as typeof fetch;
});

afterEach(async () => {
	for (const { root, host } of roots.splice(0)) {
		await act(async () => { root.unmount(); });
		host.remove();
	}
	globalThis.fetch = fetchOriginal;
});
process.on("exit", restaurarDom);

const pestana = (children: React.ReactNode) => <InteractionLayersProvider>{children}</InteractionLayersProvider>;

/** La página (con su evidencia marcada y un control propio) y, a su lado, la superficie de la recomendación. */
async function montar({ conPagina = true, rutas = [] as string[] } = {}) {
	const host = document.createElement("div") as unknown as HTMLElement;
	const origen = document.createElement("button") as unknown as HTMLElement;
	origen.id = "origen";
	document.body.append(origen, host);
	origen.focus();
	const { createRoot } = await import("react-dom/client");
	const root = createRoot(host);
	roots.push({ root, host });
	const arbol = (con: boolean) => pestana(
		<>
			{conPagina && <ol data-evidencia-del-tutor="p1"><li><button id="en-la-pagina">Marcar hecha</button></li></ol>}
			{con && <SuperficieDeRegistro componente="RecomendacionDelTutor" id="r1" navegarRuta={(r) => rutas.push(r)} />}
		</>,
	);
	await act(async () => { root.render(arbol(true)); });
	await esperar(() => document.querySelector("[data-testid=recomendacion-del-tutor]"));
	const quitar = async () => { await act(async () => { root.render(arbol(false)); }); };
	return { host, origen, quitar, rutas };
}

const dialogo = () => document.querySelector<HTMLElement>("[role=dialog]")!;
const bocadillo = () => document.querySelector<HTMLElement>("[role=group][aria-label='El tutor']")!;
const pildora = (texto: string) => Array.from(document.querySelectorAll<HTMLElement>("button")).find((b) => b.textContent === texto)!;
const activo = () => document.activeElement as HTMLElement;
const escribiendo = () => document.querySelector("[data-escribiendo]");

async function tecla(destino: Element, key: string) {
	await act(async () => {
		const e = new window.Event("keydown", { bubbles: true, cancelable: true });
		Object.assign(e, { key });
		destino.dispatchEvent(e);
	});
}
async function evento(destino: Element, tipo: string) {
	await act(async () => {
		const e = new window.Event(tipo, { bubbles: true, cancelable: true });
		Object.assign(e, { pointerId: 1, pointerType: "mouse", isPrimary: true, button: 0, detail: 1 });
		destino.dispatchEvent(e);
	});
}
const clic = async (destino: Element) => { for (const tipo of ["pointerdown", "pointerup", "click"]) await evento(destino, tipo); };
const operaciones = () => llamadas.filter((l) => l.operation && l.operation !== "superficie");

async function esperar(condicion: () => unknown, intentos = 200) {
	for (let i = 0; i < intentos; i++) {
		if (condicion()) return;
		await act(async () => { await new Promise((r) => setTimeout(r, 10)); });
	}
	assert.fail("la condición no se cumplió a tiempo");
}

describe("la secuencia y el foco", () => {
	it("abre como diálogo modal con el resto inerte, el foco en el bocadillo y el «escribiendo» oculto; los mensajes llegan uno a uno y las píldoras al final", async () => {
		const m = await montar();
		assert.equal(dialogo().getAttribute("aria-modal"), "true");
		assert.equal(dialogo().getAttribute("aria-label"), "Recomendación del tutor");
		assert.equal(m.host.getAttribute("aria-hidden"), "true", "la página queda fuera del árbol de accesibilidad");
		assert.equal(activo(), bocadillo());
		assert.equal(escribiendo()?.getAttribute("aria-hidden"), "true");
		assert.equal(document.querySelectorAll("[data-mensaje]").length, 0);
		assert.equal(pildora("Hablarlo"), undefined);

		await esperar(() => document.querySelector("[data-mensaje=visto]"), (PAUSAS_DEL_TUTOR_MS.primero + 400) / 10);
		assert.ok(escribiendo(), "sigue escribiendo el segundo");
		assert.equal(document.querySelector("[data-mensaje=recomendado]"), null);
		await esperar(() => document.querySelector("[data-mensaje=recomendado]"), (PAUSAS_DEL_TUTOR_MS.segundo + 400) / 10);
		assert.equal(escribiendo(), null);
		assert.equal(pildora("Hablarlo"), undefined, "las píldoras esperan su pausa");
		await esperar(() => pildora("Hablarlo"), (PAUSAS_DEL_TUTOR_MS.acciones + 400) / 10);
		assert.equal(activo(), pildora("Hablarlo"), "al aparecer las píldoras, el foco pasa a la principal");
	});

	it("una tecla en el bocadillo salta la secuencia: todo a la vista y el foco en la principal", async () => {
		await montar();
		await tecla(bocadillo(), "x");
		assert.ok(document.querySelector("[data-mensaje=visto]") && document.querySelector("[data-mensaje=recomendado]"));
		assert.equal(escribiendo(), null);
		assert.equal(activo(), pildora("Hablarlo"));
	});

	it("un clic en el bocadillo también la salta", async () => {
		await montar();
		await evento(bocadillo(), "click");
		assert.ok(pildora("Hablarlo"));
		assert.equal(activo(), pildora("Hablarlo"));
	});

	it("Esc no salta la secuencia: cierra como «Más tarde»", async () => {
		await montar();
		await tecla(bocadillo(), "Escape");
		assert.equal(document.querySelector("[data-mensaje]"), null);
		assert.deepEqual(operaciones().map((o) => [o.operation, o.input]), [["aplazar-recomendacion", { id: "r1" }]]);
	});

	it("la primera vez el tutor entra con el clip y, al acabar, queda la imagen fija; con movimiento reducido, solo la imagen", async () => {
		superficie = { ...DATOS, visto: "«Resolver la hoja 1» entra con el clip del tutor." };
		await montar();
		const clip = () => document.querySelector("video[data-entrada-del-tutor]");
		assert.ok(clip() !== null, "el clip de entrada");
		assert.ok(document.querySelector("img[src='/tutor/profesor-cuerpo.png']") === null, "sin imagen fija mientras entra");
		await act(async () => { clip()!.dispatchEvent(new window.Event("playing")); });
		await act(async () => { clip()!.dispatchEvent(new window.Event("ended")); });
		assert.ok(clip() === null, "el clip se retira");
		assert.ok(document.querySelector("img[src='/tutor/profesor-cuerpo.png']") !== null, "imagen fija");
		simularNavegador(true);
		superficie = { ...DATOS, visto: "«Resolver la hoja 1» entra sin movimiento." };
		await montar();
		// La primera ya mostraba su imagen fija; la segunda, con movimiento reducido, no ha traído clip y suma otra.
		assert.equal(document.querySelectorAll("video").length, 0);
		assert.equal(document.querySelectorAll("img[src='/tutor/profesor-cuerpo.png']").length, 2);
	});

	it("con movimiento reducido no hay secuencia ni «escribiendo»: todo de golpe y el foco en la principal", async () => {
		simularNavegador(true);
		await montar();
		assert.equal(escribiendo(), null);
		assert.ok(document.querySelector("[data-mensaje=visto]") && document.querySelector("[data-mensaje=recomendado]"));
		assert.equal(activo(), pildora("Hablarlo"));
		assert.equal(document.querySelector("[class*='animate-in']") !== null, true, "las clases de transición están, pero solo con `motion-safe`");
		for (const el of Array.from(document.querySelectorAll("[class*='animate-']"))) {
			for (const clase of (el.getAttribute("class") ?? "").split(/\s+/).filter((c) => /animate-|fade-in|slide-in|duration-/.test(c))) assert.match(clase, /^motion-safe:/, `${clase} debe ir tras motion-safe`);
		}
	});

	it("el lector recibe el texto completo una sola vez, como descripción del diálogo, y no hay regiones vivas", async () => {
		await montar();
		const descripcion = document.getElementById(dialogo().getAttribute("aria-describedby")!)!;
		assert.equal(descripcion.textContent, TEXTO_COMPLETO);
		assert.equal(document.querySelectorAll("[aria-live], [role=status], [role=alert]").length, 0);
		await tecla(bocadillo(), "x");
		assert.equal(document.querySelectorAll("[aria-live], [role=status], [role=alert]").length, 0);
		assert.equal(descripcion.textContent, TEXTO_COMPLETO);
	});
});

describe("la evidencia y la penumbra", () => {
	it("deja visible la evidencia de la página del ancla, con su margen, y resalta lo que el texto cita entre «»", async () => {
		await montar();
		await tecla(bocadillo(), "x");
		const hueco = document.querySelector("[data-hueco]")!;
		assert.deepEqual(["x", "y", "width", "height"].map((a) => Number(hueco.getAttribute(a))), [CAJA.left - 12, CAJA.top - 12, CAJA.width + 24, CAJA.height + 24]);
		assert.deepEqual(Array.from(document.querySelectorAll("[data-mensaje=visto] mark")).map((x) => x.textContent), ["«Resolver la hoja 1»", "«Dominar álgebra»"]);
		assert.equal(document.querySelectorAll("[data-mensaje=recomendado] mark").length, 0);
		assert.match(document.querySelector("mark")!.getAttribute("class")!, /font-semibold/, "se distingue también por el peso");
	});

	it("sin la evidencia en la página no hay hueco: penumbra entera", async () => {
		await montar({ conPagina: false });
		assert.ok(document.querySelector("[data-penumbra]"));
		assert.equal(document.querySelector("[data-hueco]"), null);
	});

	it("el personaje y el bocadillo van después de la penumbra y posicionados, para pintarse por encima y no oscurecerse", async () => {
		await montar();
		const penumbra = document.querySelector("[data-penumbra]")!;
		assert.match(penumbra.getAttribute("class")!, /\bfixed\b/);
		const hermanos = Array.from(penumbra.parentElement!.children);
		const posicion = (e: Element) => hermanos.indexOf(e);
		for (const e of [document.querySelector("img, video")!, bocadillo()]) {
			assert.match(e.getAttribute("class")!, /\brelative\b/, "posicionado");
			assert.ok(posicion(e) > posicion(penumbra), "después de la penumbra en el orden de apilado");
		}
	});

	it("tamaños relativos a la ventana y nunca por debajo de 12 px", async () => {
		await montar();
		const marco = document.querySelector<HTMLElement>("[data-testid=recomendacion-del-tutor]")!;
		const letra = marco.getAttribute("style")!.match(/font-size:\s*clamp\(([\d.]+)rem,[^;]*vw[^;]*,\s*([\d.]+)rem\)/)!;
		assert.ok(letra && Number(letra[1]) * 16 >= 12, "el mínimo de la letra es ≥ 12 px");
		assert.match(document.querySelector("img, video")!.getAttribute("class")!, /h-\[clamp\([\d.]+rem,[\d.]+vh,[\d.]+rem\)\]/);
	});
});

describe("lo que cambia con el diálogo abierto", () => {
	it("el hueco sigue a la evidencia cuando cambia de tamaño (ResizeObserver)", async () => {
		await montar();
		const alto = () => Number(document.querySelector("[data-hueco]")!.getAttribute("height"));
		assert.equal(alto(), CAJA.height + 24);
		ventana.HTMLElement.prototype.getBoundingClientRect = function (this: HTMLElement) { return this.hasAttribute("data-evidencia-del-tutor") ? { ...CAJA, bottom: 520, height: 320 } : SIN_CAJA; };
		await act(async () => { observadores.forEach((f) => f()); });
		assert.equal(alto(), 320 + 24);
	});

	it("coloca el bloque con su altura medida: si es más alto que la estimada, se recoloca y no solapa la evidencia", async (t) => {
		const medidas = window as unknown as { innerWidth?: number; innerHeight?: number };
		const previas = [medidas.innerWidth, medidas.innerHeight];
		medidas.innerWidth = 1280;
		medidas.innerHeight = 900;
		t.after(() => { [medidas.innerWidth, medidas.innerHeight] = previas; });
		await montar();
		const marco = () => document.querySelector<HTMLElement>("[data-testid=recomendacion-del-tutor]")!;
		const arriba = () => Number(marco().style.top.replace("px", ""));
		const estimada = arriba();
		const ALTO = 400, ANCHO = 900;
		const evidencia = { izquierda: CAJA.left, arriba: CAJA.top, derecha: CAJA.right, abajo: CAJA.bottom };
		ventana.HTMLElement.prototype.getBoundingClientRect = function (this: HTMLElement) {
			if (this.hasAttribute("data-evidencia-del-tutor")) return CAJA;
			return this.getAttribute("data-testid") === "recomendacion-del-tutor" ? { ...SIN_CAJA, width: ANCHO, height: ALTO, right: ANCHO, bottom: ALTO } : SIN_CAJA;
		};
		await act(async () => { observadores.forEach((f) => f()); });
		const esperada = colocarTutor({ ancho: window.innerWidth, alto: window.innerHeight, hueco: evidencia, fila: evidencia, bloque: { ancho: ANCHO, alto: ALTO } });
		assert.equal(arriba(), esperada.arriba);
		assert.notEqual(arriba(), estimada, "la posición ya no es la de la estimación");
		const bloque = { izquierda: esperada.izquierda, arriba: esperada.arriba, derecha: esperada.izquierda + ANCHO, abajo: esperada.arriba + ALTO };
		const solapa = bloque.izquierda < evidencia.derecha && evidencia.izquierda < bloque.derecha && bloque.arriba < evidencia.abajo && evidencia.arriba < bloque.abajo;
		assert.equal(solapa, false);
	});

	it("si el bloque es más alto que lo que queda de ventana, los mensajes toman el alto que sobra y se desplazan por dentro; las píldoras quedan fuera de esa zona, enteras al pie", async (t) => {
		const medidas = window as unknown as { innerWidth?: number; innerHeight?: number };
		const previas = [medidas.innerWidth, medidas.innerHeight];
		medidas.innerWidth = 1280;
		medidas.innerHeight = 600;
		t.after(() => { [medidas.innerWidth, medidas.innerHeight] = previas; });
		await montar();
		await tecla(bocadillo(), "x");
		const ALTO = 900, ANCHO = 600;
		const evidencia = { izquierda: CAJA.left, arriba: CAJA.top, derecha: CAJA.right, abajo: CAJA.bottom };
		ventana.HTMLElement.prototype.getBoundingClientRect = function (this: HTMLElement) {
			if (this.hasAttribute("data-evidencia-del-tutor")) return CAJA;
			return this.getAttribute("data-testid") === "recomendacion-del-tutor" ? { ...SIN_CAJA, width: ANCHO, height: ALTO, right: ANCHO, bottom: ALTO } : SIN_CAJA;
		};
		await act(async () => { observadores.forEach((f) => f()); });
		const esperada = colocarTutor({ ancho: window.innerWidth, alto: window.innerHeight, hueco: evidencia, fila: evidencia, bloque: { ancho: ANCHO, alto: ALTO } });
		assert.ok(esperada.altoMaximo < ALTO);
		assert.equal(bocadillo().style.maxHeight, `${esperada.altoMaximo}px`);
		const mensajes = document.querySelector("[data-mensajes]")!;
		assert.match(mensajes.getAttribute("class")!, /overflow-y-auto/);
		assert.ok(mensajes.querySelector("[data-mensaje=visto]") && mensajes.querySelector("[data-mensaje=recomendado]"));
		const pildoras = document.querySelector("[aria-label='Qué hacer con la recomendación']")!;
		assert.equal(mensajes.contains(pildoras), false, "las píldoras no se desplazan con los mensajes");
		assert.ok(bocadillo().contains(pildoras));
		// El lector de pantalla sigue recibiendo el texto completo una sola vez.
		assert.equal(document.getElementById(dialogo().getAttribute("aria-describedby")!)!.textContent, TEXTO_COMPLETO);
		assert.equal(document.querySelectorAll("[aria-live], [role=status]").length, 0);
		// El teclado sigue: las flechas arriba y abajo desplazan los mensajes y las laterales siguen moviendo entre píldoras.
		const desplazamientos: number[] = [];
		(mensajes as unknown as { scrollBy: (o: { top: number }) => void }).scrollBy = (o) => { desplazamientos.push(o.top); };
		await tecla(bocadillo(), "ArrowDown");
		await tecla(bocadillo(), "ArrowUp");
		assert.deepEqual(desplazamientos, [40, -40]);
	});

	it("destaca cada una de las filas de la recomendación (el hito y sus elementos débiles), cada una con su contorno", async () => {
		superficie = { ...DATOS, elementos: ["e1", "e2", "e3", "no-esta"] };
		await montar();
		const filas = ["e1", "e2", "e3"].map((id, i) => {
			const fila = document.createElement("li") as unknown as HTMLElement;
			fila.setAttribute("data-elemento-id", id);
			fila.setAttribute("data-y", String(210 + i * 60));
			document.body.append(fila);
			return fila;
		});
		ventana.HTMLElement.prototype.getBoundingClientRect = function (this: HTMLElement) {
			if (this.hasAttribute("data-evidencia-del-tutor")) return CAJA;
			const y = Number(this.getAttribute("data-y"));
			return y ? { ...SIN_CAJA, left: 110, right: 490, top: y, bottom: y + 50, width: 380, height: 50 } : SIN_CAJA;
		};
		await act(async () => { observadores.forEach((f) => f()); });
		const contornos = Array.from(document.querySelectorAll("[data-fila]"));
		assert.equal(contornos.length, 3, "una por fila a la vista; la que la página no pinta se ignora");
		assert.deepEqual(contornos.map((c) => Number(c.getAttribute("y"))), [206, 266, 326]);
		filas.forEach((f) => f.remove());
	});

	it("si se activa el movimiento reducido a mitad de la secuencia, termina en el acto", async () => {
		await montar();
		assert.ok(escribiendo());
		preferencia.reducido = true;
		await act(async () => { cambiosDeMovimiento.forEach((f) => f()); });
		assert.equal(escribiendo(), null);
		assert.equal(activo(), pildora("Hablarlo"));
	});

	it("Hablarlo con un título vacío pone uno de respaldo a la conversación", async () => {
		superficie = { ...DATOS, titulo: "" };
		const m = await montar();
		await tecla(bocadillo(), "x");
		await clic(pildora("Hablarlo"));
		await esperar(() => m.rutas.length > 0);
		assert.equal((llamadas.find((l) => l.url === "/api/chats")!.body as { title: string }).title, "Recomendación del tutor");
	});
});

describe("las píldoras", () => {
	it("flechas entre ellas (sin salir por los extremos) e Intro activa la que tiene el foco", async () => {
		await montar();
		await tecla(bocadillo(), "x");
		assert.equal(activo(), pildora("Hablarlo"));
		await tecla(activo(), "ArrowLeft");
		assert.equal(activo(), pildora("Hablarlo"));
		await tecla(activo(), "ArrowRight");
		assert.equal(activo(), pildora("Más tarde"));
		await tecla(activo(), "ArrowRight");
		assert.equal(activo(), pildora("Descartar"));
		await tecla(activo(), "ArrowRight");
		assert.equal(activo(), pildora("Descartar"));
		await tecla(activo(), "ArrowLeft");
		assert.equal(activo(), pildora("Más tarde"));
		assert.deepEqual(operaciones(), []);
		await tecla(activo(), "Enter");
		assert.deepEqual(operaciones().map((o) => [o.operation, o.input]), [["aplazar-recomendacion", { id: "r1" }]]);
	});

	it("Descartar llama a descartar-recomendacion", async () => {
		await montar();
		await tecla(bocadillo(), "x");
		await clic(pildora("Descartar"));
		assert.deepEqual(operaciones().map((o) => [o.operation, o.input]), [["descartar-recomendacion", { id: "r1" }]]);
	});

	it("Hablarlo abre una conversación con el contexto de la recomendación y va a ella", async () => {
		const m = await montar();
		await tecla(bocadillo(), "x");
		await clic(pildora("Hablarlo"));
		await esperar(() => m.rutas.length > 0);
		assert.deepEqual(llamadas.find((l) => l.url === "/api/chats")!.body, { title: "Resolver la hoja 1", studyContext: { tipo: "recomendacion", recomendacionId: "r1" } });
		assert.deepEqual(m.rutas, ["/chat/c9"]);
		assert.deepEqual(operaciones(), [], "no pasa por ninguna operación de decisión: el contexto marca la aceptada");
	});

	describe("con pasos", () => {
		const PASOS = ["Lee el enunciado y subraya qué se pide.", "Divide la hoja en ejercicios.", "Resuelve el más fácil primero.", "Comprueba cada resultado contra el criterio."];
		it("muestra una lista numerada tras lo recomendado, sin cambiar las píldoras, y el lector de pantalla los recibe numerados", async () => {
			superficie = { ...DATOS, recomendado: "Te propongo abordarla así.", pasos: PASOS };
			await montar();
			await tecla(bocadillo(), "x");
			const lista = document.querySelector("ol[data-mensaje=pasos]");
			assert.ok(lista !== null, "una lista ordenada");
			assert.deepEqual(Array.from(document.querySelectorAll("[data-mensaje=pasos] li")).map((li) => li.textContent), PASOS);
			assert.equal(document.querySelector("[data-mensaje=recomendado]")!.textContent, "Te propongo abordarla así.");
			assert.equal(activo(), pildora("Hablarlo"), "sin Propuesta, Hablarlo sigue siendo la principal");
			const descripcion = document.getElementById(dialogo().getAttribute("aria-describedby")!)!;
			assert.match(descripcion.textContent!, /Te propongo abordarla así\. 1\. Lee el enunciado y subraya qué se pide\. 2\. Divide la hoja/);
		});

		it("nunca pinta más de cuatro pasos, y sin pasos no hay lista", async () => {
			superficie = { ...DATOS, pasos: [...PASOS, "Un quinto que no cabe."] };
			await montar();
			await tecla(bocadillo(), "x");
			assert.equal(document.querySelectorAll("[data-mensaje=pasos] li").length, 4);
			assert.doesNotMatch(document.body.textContent ?? "", /quinto que no cabe/);
		});

		it("los pasos no aparecen mientras la secuencia no ha llegado a lo recomendado", async () => {
			superficie = { ...DATOS, pasos: PASOS };
			await montar();
			assert.equal(document.querySelector("[data-mensaje=pasos]"), null);
		});

		it("sin pasos, ninguna lista", async () => {
			await montar();
			await tecla(bocadillo(), "x");
			assert.equal(document.querySelector("[data-mensaje=pasos]"), null);
		});
	});

	describe("con una Propuesta", () => {
		const LINEAS = ["Añadir la tarea «Repasar Vectores» en la posición 3", "Mover el tema «Matrices» a la posición 1"];
		it("el bocadillo muestra las líneas legibles, la principal es Aplicar (aplicar-propuesta, la misma función que «Por decidir») y Hablarlo pasa a secundaria", async () => {
			superficie = { ...DATOS, propuesta: { id: "c1", lineas: LINEAS } };
			await montar();
			await tecla(bocadillo(), "x");
			assert.deepEqual(Array.from(document.querySelectorAll("[data-mensaje=propuesta] li")).map((li) => li.textContent), LINEAS);
			assert.equal(activo(), pildora("Aplicar"), "el foco, en la principal");
			assert.ok(pildora("Hablarlo") && pildora("Descartar") && pildora("Más tarde"));
			const descripcion = document.getElementById(dialogo().getAttribute("aria-describedby")!)!;
			assert.match(descripcion.textContent!, /Cambio propuesto en el plan: Añadir la tarea «Repasar Vectores» en la posición 3\. Mover el tema/);
			await clic(pildora("Aplicar"));
			assert.deepEqual(operaciones().map((o) => [o.operation, o.input]), [["aplicar-propuesta", { id: "c1" }]]);
		});

		it("Descartar sigue llamando a descartar-recomendacion, que rechaza la Propuesta en el servidor", async () => {
			superficie = { ...DATOS, propuesta: { id: "c1", lineas: LINEAS } };
			await montar();
			await tecla(bocadillo(), "x");
			await clic(pildora("Descartar"));
			assert.deepEqual(operaciones().map((o) => [o.operation, o.input]), [["descartar-recomendacion", { id: "r1" }]]);
		});

		it("la capacidad y el criterio llevan su encabezado y se Aceptan con la misma función que la sugerencia de la unidad (aceptar-sugerencia, con su revisión)", async () => {
			const capacidad = ["Capacidad: Distinguir un vector de un escalar.", "Criterio: Clasifica cinco magnitudes sin error."];
			superficie = { ...DATOS, propuesta: { id: "u1", lineas: capacidad, capacidad: { revision: 4 } } };
			await montar();
			await tecla(bocadillo(), "x");
			assert.equal(document.querySelector("[data-mensaje=propuesta] p")!.textContent, "Capacidad y criterio propuestos");
			assert.deepEqual(Array.from(document.querySelectorAll("[data-mensaje=propuesta] li")).map((li) => li.textContent), capacidad);
			assert.equal(pildora("Aplicar"), undefined, "se Acepta, como en la sugerencia de la unidad");
			assert.equal(activo(), pildora("Aceptar"), "el foco, en la principal");
			assert.ok(pildora("Hablarlo") && pildora("Descartar") && pildora("Más tarde"));
			const descripcion = document.getElementById(dialogo().getAttribute("aria-describedby")!)!;
			assert.match(descripcion.textContent!, /Capacidad y criterio propuestos: Capacidad: Distinguir un vector de un escalar\./);
			await clic(pildora("Aceptar"));
			assert.deepEqual(operaciones().map((o) => [o.operation, o.input]), [["aceptar-sugerencia", { id: "u1", expectedRevision: 4 }]]);
		});

		it("sin Propuesta no hay Aplicar ni líneas: la principal sigue siendo Hablarlo", async () => {
			await montar();
			await tecla(bocadillo(), "x");
			assert.equal(pildora("Aplicar"), undefined);
			assert.equal(document.querySelector("[data-mensaje=propuesta]"), null);
			assert.equal(activo(), pildora("Hablarlo"));
		});
	});

	it("un fallo se dice en el bocadillo y deja volver a decidir", async () => {
		responder = () => ({ status: 500, body: { error: "Estudio no responde." } });
		await montar();
		await tecla(bocadillo(), "x");
		await clic(pildora("Más tarde"));
		await esperar(() => document.querySelector("[role=alert]"));
		assert.equal(document.querySelector("[role=alert]")!.textContent, "Estudio no responde.");
		responder = () => ({ body: { result: {} } });
		await clic(pildora("Descartar"));
		await esperar(() => operaciones().some((o) => o.operation === "descartar-recomendacion"));
	});
});

describe("cerrar", () => {
	it("el clic en la penumbra es «Más tarde»; un clic dentro del bocadillo no", async () => {
		await montar();
		await tecla(bocadillo(), "x");
		await clic(pildora("Hablarlo").parentElement!);
		assert.deepEqual(operaciones(), []);
		await clic(document.querySelector("[data-testid=penumbra-del-tutor]")!);
		assert.deepEqual(operaciones().map((o) => [o.operation, o.input]), [["aplazar-recomendacion", { id: "r1" }]]);
	});

	it("al retirarla quien la monta, el foco vuelve a donde estaba", async () => {
		const m = await montar();
		assert.notEqual(activo(), m.origen);
		await m.quitar();
		await esperar(() => activo() === m.origen);
		assert.equal(document.querySelector("[role=dialog]"), null);
	});

	for (const estado of ["aceptada", "descartada", "caducada"] as const) {
		it(`una recomendación ${estado} no pinta nada`, async () => {
			superficie = { ...DATOS, estado };
			const host = document.createElement("div") as unknown as HTMLElement;
			document.body.append(host);
			const { createRoot } = await import("react-dom/client");
			const root = createRoot(host);
			roots.push({ root, host });
			await act(async () => { root.render(pestana(<SuperficieDeRegistro componente="RecomendacionDelTutor" id="r1" />)); });
			await esperar(() => llamadas.some((l) => l.operation === "superficie"));
			await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
			assert.equal(document.querySelector("[role=dialog]"), null);
		});
	}
});
