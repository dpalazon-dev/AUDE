/**
 * Los desplegables del armazón de estudio (el `Select` de Radix), montados de verdad: la lista solo existe abierta y en
 * un portal, así que el render estático de los tests `render-*-estudio` solo ve el disparador. Aquí se comprueba lo que
 * antes veía el `<select>` nativo: qué opciones ofrece, cuál está elegida y qué pasa al elegir otra.
 */
import React, { act } from "react";
(globalThis as Record<string, unknown>).React = React;
import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { createRoot, type Root } from "react-dom/client";
import { parseHTML } from "linkedom";
import { installModalDom } from "./modal-dom.ts";
import { installSelectDom, elegirOpcion, opcionesDelSelect } from "./helpers/select-dom.ts";
import type { LecturaIntento } from "../components/estudio/tipos.ts";

// Radix elige sus efectos al importarse: se carga con un DOM, como en el navegador.
const bootstrap = parseHTML("<html><body></body></html>");
const bootstrapGlobals = new Map(["window", "document"].map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
Object.assign(globalThis, { window: bootstrap.window, document: bootstrap.document });
const { BibliotecaEstudio } = await import("../components/estudio/biblioteca.tsx");
const { PropiedadesCuaderno } = await import("../components/estudio/editor-cuadernos.tsx");
const { PantallaIntentoEstudio } = await import("../components/estudio/intento.tsx");
const { PaginaPlanEstudio } = await import("../components/estudio/plan.tsx");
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
		getSelection: () => ({ anchorNode: null, anchorOffset: 0, focusNode: null, focusOffset: 0 }),
		matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
	});
	restore = () => {
		restoreSelect(); restoreModal();
		for (const [key, descriptor] of saved) { if (descriptor) Object.defineProperty(globalThis, key, descriptor); else Reflect.deleteProperty(globalThis, key); }
	};
	root = createRoot(dom.document.querySelector("#root")!);
	await act(async () => { root!.render(elemento); });
	const selector = (etiqueta: string) => dom.document.querySelector<HTMLElement>(`[role="combobox"][aria-label="${etiqueta}"]`)!;
	return { dom, selector };
}

const nada = () => {};

describe("Biblioteca: vincular a una unidad", () => {
	const DOC = {
		id: "d1", revision: 2, title: "Introducción a los algoritmos", path: "C:/libros/cormen.pdf", status: "listo" as const, error: null,
		startedAt: "2026-11-10T09:00:00.000Z", finishedAt: "2026-11-10T09:05:00.000Z", paginas: 120,
		contraste: { recuerdo: 0.987, respaldo: 0.99, paginasSinTexto: [] }, revisar: [], areaId: "a1",
	};
	const DETALLE = { document: DOC, secciones: [], tablas: [], figuras: [], referencias: [], avisos: [] };
	const UNIDADES = [{ id: "u1", title: "Caminos mínimos", revision: 4 }, { id: "u2", title: "Flujos", revision: 1 }];

	it("ofrece las unidades activas con la primera elegida, y vincula la que se elija", async () => {
		const vinculos: unknown[][] = [];
		const acciones = { subir: nada, incorporarRuta: nada, leer: nada, detalle: nada, vincular: (...a: unknown[]) => { vinculos.push(a); }, registrarEnBase: nada, reintentar: nada, borrar: nada };
		const m = await montar(<BibliotecaEstudio documentos={[DOC]} subiendo={null} detalle={DETALLE} unidades={UNIDADES} ocupado={false} error={null} acciones={acciones} />);
		const unidad = m.selector("Unidad");
		assert.equal(unidad.textContent, "Caminos mínimos");
		assert.deepEqual(await opcionesDelSelect(act, unidad), ["Caminos mínimos", "Flujos"]);
		await elegirOpcion(act, unidad, "Flujos");
		assert.equal(unidad.textContent, "Flujos");
		const formulario = unidad.closest("form")!;
		await act(async () => { formulario.dispatchEvent(new m.dom.window.Event("submit", { bubbles: true, cancelable: true })); });
		assert.equal(vinculos.length, 1);
		assert.equal((vinculos[0]![0] as { id: string }).id, "u2");
	});
});

describe("PropiedadesCuaderno: unidad y fuente", () => {
	const CUADERNO = {
		id: "nb1", revision: 4, title: "Dijkstra", kind: "fuente" as const, unitId: "u1", documentId: "d1", areaId: "a1",
		createdAt: "2026-11-10T09:00:00.000Z", updatedAt: "2026-11-12T09:00:00.000Z", blocks: [],
	};
	const UNIDADES = [{ id: "u1", titulo: "Caminos mínimos" }];
	const DOCUMENTOS = [{ id: "d1", titulo: "Introducción a los algoritmos" }];

	it("elige la unidad y la fuente con su opción «sin…», y al elegirla vacía el vínculo", async () => {
		const cambios: unknown[] = [];
		const m = await montar(<PropiedadesCuaderno cuaderno={CUADERNO} unidades={UNIDADES} documentos={DOCUMENTOS} ocupado={false} cambiar={(c) => { cambios.push(c); }} navegar={nada} />);
		const [unidad, fuente] = [...m.dom.document.querySelectorAll<HTMLElement>('[role="combobox"]')];
		assert.equal(unidad!.textContent, "Caminos mínimos");
		assert.equal(fuente!.textContent, "Introducción a los algoritmos");
		assert.deepEqual(await opcionesDelSelect(act, unidad!), ["Sin unidad", "Caminos mínimos"]);
		assert.deepEqual(await opcionesDelSelect(act, fuente!), ["Sin fuente", "Introducción a los algoritmos"]);
		await elegirOpcion(act, unidad!, "Sin unidad");
		await elegirOpcion(act, fuente!, "Sin fuente");
		assert.deepEqual(cambios, [{ unitId: null }, { documentId: null }]);
	});

	it("un vínculo fuera del espacio sigue elegido, con su motivo", async () => {
		const m = await montar(<PropiedadesCuaderno cuaderno={CUADERNO} unidades={[]} documentos={[]} ocupado={false} cambiar={nada} navegar={nada} />);
		const [unidad, fuente] = [...m.dom.document.querySelectorAll<HTMLElement>('[role="combobox"]')];
		assert.equal(unidad!.textContent, "Unidad no activa");
		assert.equal(fuente!.textContent, "Documento no disponible");
	});

	it("sin vínculo muestra «Sin unidad» y «Sin fuente»", async () => {
		const m = await montar(<PropiedadesCuaderno cuaderno={{ ...CUADERNO, unitId: null, documentId: null }} unidades={UNIDADES} documentos={DOCUMENTOS} ocupado={false} cambiar={nada} navegar={nada} />);
		assert.deepEqual([...m.dom.document.querySelectorAll('[role="combobox"]')].map(e => e.textContent), ["Sin unidad", "Sin fuente"]);
	});
});

describe("Intento: tipo de fallo", () => {
	const CONGELADO: LecturaIntento = {
		titulo: "Caminos mínimos", sinDefinir: false, registrosSinVigencia: [],
		attempt: { id: "a1", unitId: "u1", taskKind: "libre", status: "frozen", confidence: 60, cueLevel: 1, answer: "Porque no revisa distancias fijadas.", judgments: [{ fidelity: 2, failureType: "precision", rationale: "Le falta el porqué." }], grades: [] },
		prompt: "Explica por qué Dijkstra no admite pesos negativos.",
		cues: ["c1"], reference: "Porque fija distancias definitivas.", rubric: null,
	};
	const acciones = { escribir: nada, congelar: nada, pista: nada, verReferencia: nada, abandonar: nada, autoevaluar: nada, discutir: nada, salir: nada };

	const valorar = async (m: Awaited<ReturnType<typeof montar>>, texto: string) => {
		const boton = [...m.dom.document.querySelectorAll<HTMLButtonElement>("button")].find(b => b.textContent === texto)!;
		await act(async () => { boton.dispatchEvent(new m.dom.window.Event("click", { bubbles: true, cancelable: true })); });
	};

	it("valorar la fidelidad sin elegir tipo no manda el del modelo; lo elegido, sí; «Sin fallo», no", async () => {
		const valoraciones: unknown[] = [];
		const con = { ...acciones, autoevaluar: (v: unknown) => { valoraciones.push(v); } };
		const m = await montar(<PantallaIntentoEstudio intento={CONGELADO} borrador="" aviso={null} ocupado={false} mensaje={null} error={null} acciones={con} />);
		await valorar(m, "Incompleto");
		await elegirOpcion(act, m.selector("Tipo de fallo"), "Estructura");
		await valorar(m, "Incompleto");
		await elegirOpcion(act, m.selector("Tipo de fallo"), "Sin fallo");
		await valorar(m, "Incompleto");
		assert.deepEqual(valoraciones, [
			{ fidelity: 2, failureType: null }, { fidelity: 2, failureType: "estructural" }, { fidelity: 2, failureType: null },
		]);
	});

	it("no preselecciona el fallo del modelo: lo muestra al lado, ofrece «Sin fallo» y los seis tipos, y deja elegir", async () => {
		const m = await montar(<PantallaIntentoEstudio intento={CONGELADO} borrador="" aviso={null} ocupado={false} mensaje={null} error={null} acciones={acciones} />);
		const fallo = m.selector("Tipo de fallo");
		assert.equal(fallo.textContent, "Sin elegir");
		assert.match(m.dom.document.body.textContent ?? "", /El modelo lee: fallo de precisión/);
		assert.deepEqual(await opcionesDelSelect(act, fallo), ["Sin fallo", "Acceso", "Precisión", "Estructura", "Discriminación", "Aplicación", "Transferencia"]);
		await elegirOpcion(act, fallo, "Sin fallo");
		assert.equal(fallo.textContent, "Sin fallo");
		await elegirOpcion(act, fallo, "Transferencia");
		assert.equal(fallo.textContent, "Transferencia");
	});
});

describe("Plan: espacio y tipo del elemento nuevo", () => {
	const PLAN = {
		id: "p1", revision: 3, objetivo: "Aprender Machine Learning", estado: "activo" as const, origen: "tutor" as const, hechos: 0, total: 0, elementos: [], cambios: [],
	};

	it("Configuración: «Elige un espacio» es el texto vacío; «Llevar» manda el espacio elegido o `null` con «Sin espacio»", async () => {
		const movidos: unknown[] = [];
		const acciones = { cambiar: nada, editarObjetivo: nada, archivar: nada, trabajar: nada, moverAEspacio: (id: unknown) => { movidos.push(id); }, navegar: nada };
		const m = await montar(<PaginaPlanEstudio plan={PLAN as never} espacios={[{ id: "a2", name: "Idiomas" }]} ocupado={false} error={null} acciones={acciones} pestana="configuracion" />);
		const espacio = m.dom.document.getElementById("config-espacio")!;
		const llevar = () => [...m.dom.document.querySelectorAll<HTMLButtonElement>("button")].find(b => b.textContent === "Llevar")!;
		assert.equal(espacio.textContent, "Elige un espacio");
		assert.equal(llevar().disabled, true);
		assert.deepEqual(await opcionesDelSelect(act, espacio), ["Idiomas", "Sin espacio"]);
		await elegirOpcion(act, espacio, "Idiomas");
		assert.equal(espacio.textContent, "Idiomas");
		await act(async () => { llevar().click(); });
		await elegirOpcion(act, espacio, "Sin espacio");
		await act(async () => { llevar().click(); });
		assert.deepEqual(movidos, ["a2", null]);
	});

	it("la fila de añadir ofrece los tres tipos y cambia la pista del título al elegir otro", async () => {
		const acciones = { cambiar: nada, editarObjetivo: nada, archivar: nada, trabajar: nada, moverAEspacio: nada, navegar: nada };
		const m = await montar(<PaginaPlanEstudio plan={PLAN as never} ocupado={false} error={null} acciones={acciones} pestana="itinerario" />);
		await act(async () => { [...m.dom.document.querySelectorAll<HTMLButtonElement>("button")].find(b => b.textContent === "Añadir un tema")!.click(); });
		const tipo = m.selector("Tipo del elemento");
		const titulo = () => m.dom.document.querySelector<HTMLInputElement>('input[aria-label="Título del elemento nuevo"]')!;
		assert.equal(tipo.textContent, "Tema");
		assert.equal(titulo().getAttribute("placeholder"), "Qué aprender");
		assert.deepEqual(await opcionesDelSelect(act, tipo), ["Tema", "Tarea", "Hito"]);
		await elegirOpcion(act, tipo, "Hito");
		assert.equal(tipo.textContent, "Hito");
		assert.equal(titulo().getAttribute("placeholder"), "Qué hito");
	});
});
