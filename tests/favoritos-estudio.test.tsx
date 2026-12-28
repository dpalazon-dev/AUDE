/**
 * Favoritos y la página de planes (`/planes`): los favoritos son una preferencia de este navegador
 * (`estudio:favoritos`); la página de planes lista los planes reales con su avance y los marca con la estrella; el
 * menú «Más acciones del plan» ofrece añadir o quitar de favoritos; y la barra lateral los lista, plega su sección y
 * despliega el árbol de planes (montada de verdad, porque Radix solo pinta sus menús abiertos y linkedom no tiene
 * eventos de teclado: se pasan con las propiedades que leen React y Radix).
 */
import React, { act } from "react";
(globalThis as Record<string, unknown>).React = React;
import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { parseHTML } from "linkedom";
import { installModalDom } from "./modal-dom.ts";
import { alternarFavorito, esFavorito, favoritos, recordarFavoritos, rutaFavorito, type Favorito } from "../components/estudio/favoritos.ts";
import type { LecturaPlanes, PlanLeido } from "../components/estudio/tipos.ts";

// Radix elige sus efectos al importarse: se carga con un DOM, como en el navegador.
const bootstrap = parseHTML("<html><body></body></html>");
const bootstrapGlobals = new Map(["window", "document"].map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
Object.assign(globalThis, { window: bootstrap.window, document: bootstrap.document });
const { SidebarProvider } = await import("../components/ui/sidebar.tsx");
const { BarraLateralEstudio } = await import("../components/estudio/barra-lateral.tsx");
const { PaginaPlanEstudio } = await import("../components/estudio/plan.tsx");
const { PlanesEstudio, RUTA_PLANES } = await import("../components/estudio/planes-pagina.tsx");
for (const [key, descriptor] of bootstrapGlobals) { if (descriptor) Object.defineProperty(globalThis, key, descriptor); else Reflect.deleteProperty(globalThis, key); }

const nada = () => {};
const ciclo = { orientar: "hecho", exponer: "vacio", reconstruir: "vacio", mantener: "vacio" } as const;
const PLAN: PlanLeido = {
	id: "p1", revision: 2, objetivo: "Dominar grafos", estado: "activo", origen: "manual", hechos: 3, total: 12, cambios: [],
	elementos: [{ id: "e1", tipo: "tema", titulo: "Recorridos", hecho: false, fecha: null, unidad: { id: "u1", titulo: "Recorridos", estado: "activa", ciclo } }],
};
const PROPUESTO: PlanLeido = { ...PLAN, id: "p2", objetivo: "Planaridad", estado: "propuesto", origen: "tutor", hechos: 0, total: 1 };
const PLANES: LecturaPlanes = {
	planes: [PLAN, PROPUESTO],
	sinPlan: [{ id: "u9", titulo: "Flujo máximo", propuesta: true, ciclo }, { id: "u8", titulo: "Emparejamientos", propuesta: false, ciclo }],
};

/** El almacenamiento del navegador, la frontera externa: un mapa en memoria o uno que falla. */
function conAlmacen<T>(almacen: Pick<Storage, "getItem" | "setItem">, cuerpo: () => T): T {
	const previo = Object.getOwnPropertyDescriptor(globalThis, "window");
	Object.defineProperty(globalThis, "window", { value: { localStorage: almacen, dispatchEvent: nada }, configurable: true, writable: true });
	try { return cuerpo(); } finally {
		if (previo) Object.defineProperty(globalThis, "window", previo); else Reflect.deleteProperty(globalThis, "window");
	}
}
const enMemoria = () => {
	const m = new Map<string, string>();
	return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), m };
};

describe("favoritos guardados en este navegador", () => {
	const A: Favorito = { tipo: "plan", id: "p1", titulo: "Dominar grafos" };
	const B: Favorito = { tipo: "cuaderno", id: "nb1", titulo: "Tesis – WP1" };

	it("sin nada guardado, ninguno; lo que se marca vuelve en el mismo orden bajo `estudio:favoritos`", () => {
		const almacen = enMemoria();
		assert.deepEqual(conAlmacen(almacen, favoritos), []);
		conAlmacen(almacen, () => { alternarFavorito(A); alternarFavorito(B); });
		assert.deepEqual(conAlmacen(almacen, favoritos), [A, B]);
		assert.deepEqual(JSON.parse(almacen.m.get("estudio:favoritos")!), [A, B]);
	});

	it("alternar quita lo que ya era favorito y deja el resto", () => {
		const almacen = enMemoria();
		conAlmacen(almacen, () => recordarFavoritos([A, B]));
		const resultado = conAlmacen(almacen, () => alternarFavorito(A));
		assert.deepEqual(resultado, [B]);
		assert.deepEqual(conAlmacen(almacen, favoritos), [B]);
		assert.equal(esFavorito([B], "plan", "p1"), false);
		assert.equal(esFavorito([B], "cuaderno", "nb1"), true);
		assert.equal(esFavorito([B], "plan", "nb1"), false, "el tipo cuenta");
	});

	it("descarta lo guardado que no tiene la forma de un favorito", () => {
		const almacen = enMemoria();
		for (const guardado of ["no es json", '{"tipo":"plan"}', "[1,null]", '[{"tipo":"carpeta","id":"x","titulo":"x"},{"tipo":"plan","id":"p1","titulo":"Dominar grafos"},{"tipo":"plan","id":3,"titulo":"x"}]']) {
			almacen.setItem("estudio:favoritos", guardado);
			assert.deepEqual(conAlmacen(almacen, favoritos), guardado.includes("Dominar grafos") ? [A] : [], guardado);
		}
	});

	it("sin almacenamiento disponible, no recuerda pero no falla", () => {
		const roto = { getItem: () => { throw new Error("bloqueado"); }, setItem: () => { throw new Error("bloqueado"); } };
		assert.deepEqual(conAlmacen(roto, favoritos), []);
		assert.doesNotThrow(() => conAlmacen(roto, () => alternarFavorito(A)));
	});

	it("cada tipo lleva a su página", () => {
		assert.equal(rutaFavorito(A), "/plan/p1");
		assert.equal(rutaFavorito({ tipo: "documento", id: "d1" }), "/biblioteca/d1");
		assert.equal(rutaFavorito(B), "/cuadernos/nb1");
	});
});

describe("PlanesEstudio (/planes)", () => {
	const acciones = { navegar: nada, crearPlan: nada, alternarFavorito: nada };
	const pagina = (datos: Partial<React.ComponentProps<typeof PlanesEstudio>> = {}) =>
		renderToStaticMarkup(<PlanesEstudio planes={PLANES} acciones={acciones} {...datos} />);

	it("es la ruta /planes", () => {
		assert.equal(RUTA_PLANES, "/planes");
	});

	it("lista los planes reales con su objetivo, su avance hechos/total con barra y el estado propuesto", () => {
		const html = pagina();
		assert.match(html, /<h1[^>]*>Planes<\/h1>/);
		assert.deepEqual([...html.matchAll(/data-plan="([^"]+)"/g)].map(m => m[1]), ["p1", "p2"]);
		const p1 = html.match(/<li[^>]*data-plan="p1"[\s\S]*?<\/li>/)![0];
		assert.match(p1, /Dominar grafos/);
		assert.match(p1, /role="progressbar" aria-label="Elementos hechos del plan «Dominar grafos»"[^>]*aria-valuemax="12" aria-valuenow="3"/);
		assert.match(p1, />3\/12</);
		assert.doesNotMatch(p1, /Propuesto/);
		const p2 = html.match(/<li[^>]*data-plan="p2"[\s\S]*?<\/li>/)![0];
		assert.match(p2, /italic[^>]*>Planaridad/);
		assert.match(p2, />Propuesto</);
	});

	it("un plan sin elementos lo dice en lugar de «0/0»", () => {
		const html = pagina({ planes: { planes: [{ ...PLAN, hechos: 0, total: 0, elementos: [] }], sinPlan: [] } });
		assert.match(html, /Sin elementos/);
		assert.doesNotMatch(html, />0\/0</);
	});

	it("cada plan es un botón hacia su página y lleva la estrella de favorito, con su estado en aria-pressed", () => {
		const html = pagina({ favoritos: [{ tipo: "plan", id: "p2", titulo: "Planaridad" }] });
		assert.equal(html.match(/data-testid="plan-enlace"/g)?.length, 2);
		const p1 = html.match(/<li[^>]*data-plan="p1"[\s\S]*?<\/li>/)![0];
		const p2 = html.match(/<li[^>]*data-plan="p2"[\s\S]*?<\/li>/)![0];
		assert.match(p1, /aria-pressed="false"[^>]*aria-label="Añadir «Dominar grafos» a favoritos"/);
		assert.match(p2, /aria-pressed="true"[^>]*aria-label="Quitar «Planaridad» de favoritos"/);
		assert.match(p2, /fill-current/);
	});

	it("«Nuevo plan» es el botón de la cabecera; aún no abre el campo", () => {
		const html = pagina();
		assert.match(html, /<button[^>]*data-testid="nuevo-plan"[^>]*>(?:(?!<\/button>)[\s\S])*Nuevo plan/);
		assert.doesNotMatch(html, /data-testid="objetivo-plan-nuevo"/);
	});

	it("lista aparte las unidades sin plan, marcando las propuestas", () => {
		const html = pagina();
		assert.match(html, /data-testid="unidades-sin-plan"[\s\S]*Unidades sin plan[\s\S]*Flujo máximo[\s\S]*>Propuesta<[\s\S]*Emparejamientos/);
		assert.doesNotMatch(pagina({ planes: { planes: PLANES.planes, sinPlan: [] } }), /Unidades sin plan/);
	});

	it("sin planes dice qué hacer; mientras carga, «Cargando…»; con error, lo enseña", () => {
		assert.match(pagina({ planes: { planes: [], sinPlan: [] } }), /Este espacio aún no tiene plan\. Escribe en Inicio/);
		assert.match(pagina({ planes: null }), /role="status"[^>]*>Cargando…/);
		assert.match(pagina({ error: "No se pudo crear el plan." }), /role="alert"[^>]*>No se pudo crear el plan\./);
	});
});

// ── Montaje real ─────────────────────────────────────────────────────────────

let root: Root | null = null;
let restore: (() => void) | null = null;

function montar() {
	const dom = parseHTML("<html><head></head><body><div id='root'></div></body></html>");
	const globals: Record<string, unknown> = {
		window: dom.window, document: dom.document, HTMLElement: dom.window.HTMLElement, Element: dom.window.Element,
		SVGElement: dom.window.SVGElement, ShadowRoot: dom.window.ShadowRoot, IS_REACT_ACT_ENVIRONMENT: true,
		ResizeObserver: class { observe() {} unobserve() {} disconnect() {} },
		DOMRect: class { x = 0; y = 0; width = 0; height = 0; top = 0; left = 0; right = 0; bottom = 0; static fromRect() { return new this(); } toJSON() {} },
	};
	const saved = new Map(Object.keys(globals).map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
	Object.assign(globalThis, globals);
	const restoreModal = installModalDom(dom);
	Object.assign(dom.window, {
		getSelection: () => ({ anchorNode: null, anchorOffset: 0, focusNode: null, focusOffset: 0 }),
		matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
	});
	root = createRoot(dom.document.querySelector("#root")!);
	restore = () => {
		restoreModal();
		for (const [key, descriptor] of saved) { if (descriptor) Object.defineProperty(globalThis, key, descriptor); else Reflect.deleteProperty(globalThis, key); }
	};
	const evento = (tipo: string, extra: Record<string, unknown> = {}) =>
		Object.assign(new dom.window.Event(tipo, { bubbles: true, cancelable: true }), { metaKey: false, ctrlKey: false, altKey: false, shiftKey: false, button: 0, ...extra });
	return { dom, evento };
}

afterEach(async () => {
	await act(async () => { root?.unmount(); });
	// Desmontado abierto, Radix devuelve el foco en el tick siguiente: que ocurra con el DOM todavía instalado.
	await new Promise(r => setTimeout(r, 0));
	root = null;
	restore?.();
	restore = null;
});

describe("«Más acciones del plan»: favoritos", () => {
	async function abrirMenu(favorito: boolean) {
		const m = montar();
		const llamadas: string[] = [];
		const acciones = {
			cambiar: nada, editarObjetivo: nada, archivar: nada, empezar: nada, pedirAlTutor: nada,
			moverAEspacio: nada, navegar: nada, alternarFavorito: () => { llamadas.push("favorito"); },
		};
		await act(async () => { root!.render(<PaginaPlanEstudio plan={PLAN} favorito={favorito} ocupado={false} error={null} acciones={acciones} />); });
		const disparador = m.dom.document.querySelector<HTMLElement>('[aria-label="Más acciones del plan"]')!;
		await act(async () => { disparador.dispatchEvent(m.evento("keydown", { key: "Enter" })); });
		// El contenido del menú entra en el portal en el tick siguiente.
		await act(async () => { await new Promise(r => setTimeout(r, 0)); });
		const opciones = () => [...m.dom.document.querySelectorAll<HTMLElement>('[role="menuitem"]')];
		return { ...m, llamadas, opciones };
	}

	it("ofrece «Añadir a favoritos» y lo pide; ya marcado, «Quitar de favoritos»", async () => {
		const a = await abrirMenu(false);
		assert.deepEqual(a.opciones().map(o => o.textContent), ["Añadir a favoritos", "Archivar el plan…"]);
		await act(async () => { a.opciones()[0]!.click(); });
		assert.deepEqual(a.llamadas, ["favorito"]);
	});

	it("marcado, el ítem dice «Quitar de favoritos»", async () => {
		const q = await abrirMenu(true);
		assert.equal(q.opciones()[0]!.textContent, "Quitar de favoritos");
		assert.equal(q.opciones()[0]!.getAttribute("data-testid"), "alternar-favorito");
	});
});

describe("el plan desplazado a un tema (?tema=)", () => {
	const acciones = { cambiar: nada, editarObjetivo: nada, archivar: nada, empezar: nada, pedirAlTutor: nada, moverAEspacio: nada, navegar: nada, alternarFavorito: nada };
	const PLAN_SIN_UNIDAD: PlanLeido = { ...PLAN, elementos: [...PLAN.elementos, { id: "e2", tipo: "tema", titulo: "Árboles", hecho: false, fecha: null, unidad: null }] };

	it("lo lleva al centro, lo resalta de forma temporal y consume el parámetro", async () => {
		const m = montar();
		const desplazadas: string[] = [];
		Object.assign(m.dom.window.HTMLElement.prototype, { scrollIntoView(this: HTMLElement) { desplazadas.push(this.id); } });
		Object.assign(globalThis, { requestAnimationFrame: (f: () => void) => setTimeout(f, 0) });
		const consumido: string[] = [];
		await act(async () => {
			root!.render(<PaginaPlanEstudio plan={PLAN_SIN_UNIDAD} ocupado={false} error={null} acciones={acciones} tema="e2" alConsumirTema={() => consumido.push("hecho")} />);
		});
		await act(async () => { await new Promise(r => setTimeout(r, 20)); });
		const fila = m.dom.document.getElementById("elemento-e2")!;
		assert.deepEqual(desplazadas, ["elemento-e2"]);
		assert.match(fila.className, /bg-foreground\/\[0\.06\]/);
		assert.deepEqual(consumido, ["hecho"]);
		assert.doesNotMatch(m.dom.document.getElementById("elemento-e1")!.className, /bg-foreground\/\[0\.06\]/);
		await act(async () => { await new Promise(r => setTimeout(r, 2700)); });
		assert.doesNotMatch(fila.className, /bg-foreground\/\[0\.06\]/);
	});
});

describe("el plan recién aceptado", () => {
	const acciones = { cambiar: nada, editarObjetivo: nada, archivar: nada, empezar: nada, pedirAlTutor: nada, moverAEspacio: nada, navegar: nada, alternarFavorito: nada };
	const TEMAS: PlanLeido = {
		...PLAN, estado: "propuesto",
		elementos: [{ id: "t1", tipo: "tarea", titulo: "Leer", hecho: false, fecha: null, unidad: null }, { id: "t2", tipo: "tema", titulo: "Vectores", hecho: false, fecha: null, unidad: null }, { id: "t3", tipo: "tema", titulo: "Matrices", hecho: false, fecha: null, unidad: null }],
	};

	it("se queda en el plan: el primer tema se resalta y lleva el foco, con su botón «Empezar» a la vista", async () => {
		const m = montar();
		Object.assign(m.dom.window.HTMLElement.prototype, { scrollIntoView() {} });
		Object.assign(globalThis, { requestAnimationFrame: (f: () => void) => setTimeout(f, 0) });
		const pintar = (plan: PlanLeido) => act(async () => { root!.render(<PaginaPlanEstudio plan={plan} ocupado={false} error={null} acciones={acciones} />); });
		await pintar(TEMAS);
		assert.doesNotMatch(m.dom.document.getElementById("elemento-t2")!.className, /bg-foreground\/\[0\.06\]/, "propuesto no resalta nada");
		await pintar({ ...TEMAS, estado: "activo" });
		await act(async () => { await new Promise(r => setTimeout(r, 20)); });
		const fila = m.dom.document.getElementById("elemento-t2")!;
		assert.match(fila.className, /bg-foreground\/\[0\.06\]/);
		assert.equal(m.dom.document.activeElement, fila);
		assert.doesNotMatch(fila.querySelector("[data-accion-tema]")!.className, /opacity-0/, "el siguiente tema lleva su botón a la vista");
		assert.match(m.dom.document.getElementById("elemento-t3")!.querySelector("[data-accion-tema]")!.className, /opacity-0/);
	});

	it("«Empezar» de la fila y «Pedírselo al tutor» del plan vacío llaman a sus acciones", async () => {
		const m = montar();
		const llamadas: string[] = [];
		const con = { ...acciones, empezar: (id: string) => { llamadas.push(`empezar ${id}`); }, pedirAlTutor: () => { llamadas.push("tutor"); } };
		await act(async () => { root!.render(<PaginaPlanEstudio plan={{ ...TEMAS, estado: "activo" }} ocupado={false} error={null} acciones={con} />); });
		await act(async () => { m.dom.document.getElementById("elemento-t2")!.querySelector<HTMLElement>("[data-accion-tema]")!.click(); });
		await act(async () => { root!.render(<PaginaPlanEstudio plan={{ ...TEMAS, estado: "activo", elementos: [] }} ocupado={false} error={null} acciones={con} />); });
		await act(async () => { [...m.dom.document.querySelectorAll<HTMLButtonElement>("button")].find(b => b.textContent === "Pedírselo al tutor")!.click(); });
		assert.deepEqual(llamadas, ["empezar t2", "tutor"]);
	});
});

describe("la barra lateral montada", () => {
	async function pintar(datos: Record<string, unknown> = {}) {
		const m = montar();
		const llamadas: string[] = [];
		/** El clic pasa su evento a la acción: solo cuentan los argumentos que la acción recibe de verdad. */
		const llamar = (nombre: string) => (...args: unknown[]) => { llamadas.push([nombre, ...args.filter(a => typeof a !== "object")].join(" ")); };
		const acciones = {
			elegirEspacio: nada, crearEspacio: nada, renombrarEspacio: nada, archivarEspacio: nada, recuperarEspacio: nada, traerSinEspacio: nada,
			abrirAjustes: llamar("ajustes"), navegar: llamar("navegar"), abrirPaleta: llamar("paleta"), alternarSeccion: llamar("seccion"),
			alternarPlan: llamar("plan"),
		};
		await act(async () => {
			root!.render(
				<SidebarProvider open onOpenChange={nada}>
					<BarraLateralEstudio
						espacios={{ areas: [{ id: "a1", name: "Grafos", archived: false }], activeAreaId: "a1" }}
						planes={{ planes: [{ ...PLAN, elementos: [...PLAN.elementos, ...[2, 3, 4, 5, 6].map(n => ({ id: `e${n}`, tipo: "tema" as const, titulo: `Tema ${n}`, hecho: false, fecha: null, unidad: null }))] }, PROPUESTO], sinPlan: [] }}
						ruta="/"
						favoritos={[{ tipo: "plan", id: "p1", titulo: "Dominar grafos" }]}
						acciones={acciones}
						{...datos}
					/>
				</SidebarProvider>,
			);
		});
		const q = (s: string) => m.dom.document.querySelector<HTMLElement>(s)!;
		const pulsar = async (s: string) => { await act(async () => { q(s).click(); }); };
		return { ...m, llamadas, q, pulsar };
	}

	it("«Nueva conversación» abre la conversación vacía y el buscador, la paleta", async () => {
		const p = await pintar();
		await p.pulsar('[data-testid="nueva-conversacion"]');
		await p.pulsar('[data-testid="abrir-paleta"]');
		assert.deepEqual(p.llamadas, ["navegar /chat/new", "paleta"]);
	});

	it("cada fila de la navegación lleva a su página, también Pendiente, Recientes y «Ver más»", async () => {
		const p = await pintar({
			pendiente: { visible: true, avisos: 1 }, conProgreso: true, conConocimiento: true,
			recientes: { filas: [{ id: "c1", titulo: "Dudas de Dijkstra", espera: false }], hayMas: true },
		});
		for (const testid of ["inicio", "pendiente", "planes", "biblioteca", "cuadernos", "progreso", "conocimiento", "ver-mas-conversaciones"]) await p.pulsar(`[data-testid="${testid}"]`);
		await p.pulsar('[data-reciente="c1"] button');
		await p.pulsar('[data-testid="settings-entry"]');
		assert.deepEqual(p.llamadas, [
			"navegar /", "navegar /recomendaciones", "navegar /planes", "navegar /biblioteca", "navegar /cuadernos", "navegar /progreso", "navegar /conocimiento",
			"navegar /conversaciones", "navegar /chat/c1", "ajustes",
		]);
	});

	it("el título de un plan abre su página; «Ver todo», también; un tema, su unidad o el plan desplazado a ese tema", async () => {
		const p = await pintar();
		await p.pulsar('[data-plan="p1"] [data-testid="plan-arbol"]');
		await p.pulsar('[data-testid="ver-todo"]');
		await p.pulsar('[data-tema="e1"] button');
		await p.pulsar('[data-tema="e-sin"] button, [data-tema="e2"] button');
		assert.deepEqual(p.llamadas, ["navegar /plan/p1", "navegar /plan/p1", "navegar /unidad/u1", "navegar /plan/p1?tema=e2"]);
	});

	it("el chevrón de un plan pide plegarlo o desplegarlo, según esté", async () => {
		const p = await pintar();
		await p.pulsar('[data-plan="p1"] [data-testid="plan-arbol-alternar"]');
		await p.pulsar('[data-plan="p2"] [data-testid="plan-arbol-alternar"]');
		assert.deepEqual(p.llamadas, ["plan p1 false", "plan p2 true"]);
	});

	it("la cabecera de Favoritos pide plegar la sección, y un favorito lleva a su página", async () => {
		const p = await pintar();
		await p.pulsar('[data-seccion="favoritos"]');
		await p.pulsar('[data-favorito="plan:p1"] button');
		assert.deepEqual(p.llamadas, ["seccion favoritos", "navegar /plan/p1"]);
	});

	it("el menú de espacios sigue en la cabecera: «Nuevo espacio…», renombrar, archivar y todos", async () => {
		const p = await pintar();
		await act(async () => { p.q('[data-testid="menu-espacio"]').dispatchEvent(p.evento("keydown", { key: "Enter" })); });
		const opciones = [...p.dom.document.querySelectorAll<HTMLElement>('[role="menuitem"]')].map(o => o.textContent);
		assert.deepEqual(opciones, ["Grafos", "Todos", "Nuevo espacio…", "Renombrar «Grafos»…", "Traer aquí lo que no tiene espacio", "Archivar «Grafos»"]);
	});
});
