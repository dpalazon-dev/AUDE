/**
 * La entrada de la Recomendación del tutor (ticket 18 de agente-proactivo), montada de verdad (linkedom) en su sitio: solo en
 * la página del ancla, con la evidencia ya pintada y una sola vez por recomendación («Más tarde» deja anotado `aplazadaEn`);
 * al decidir se retira en el acto y «Hablarlo» navega a la conversación. Estudio (`fetch`) y la ruta se simulan.
 */

import React, { act } from "react";
(globalThis as Record<string, unknown>).React = React;
(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

import { document, window } from "./helpers/linkedom-global.ts";
import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import type { Root } from "react-dom/client";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime.js";
import { PathnameContext } from "next/dist/shared/lib/hooks-client-context.shared-runtime.js";
import { InteractionLayersProvider } from "../components/interaction-layers.tsx";
import { EntradaDelTutor } from "../components/estudio/entrada-del-tutor.tsx";
import { recomendacionDelTutor } from "../src/core/a2ui/recomendacion-del-tutor.ts";
import { ServerEventsProvider } from "../components/server-events.tsx";
import { HostDialog } from "../components/host-dialog.tsx";
import { installModalDom } from "./modal-dom.ts";

const restaurarDom = installModalDom({ window, document } as unknown as Parameters<typeof installModalDom>[0]);
process.on("exit", restaurarDom);
const ventana = window as unknown as { matchMedia?: unknown; HTMLElement: { prototype: Record<string, unknown> } };

const VIGENTE = { id: "r1", tipo: "planificar-tarea", ancla: { tipo: "plan", id: "p1" }, elementoId: "e1", aplazadaEn: null as string | null, mostradaEn: null as string | null, titulo: "Hoja 1", objeto: "Dominar grafos" };
const SUPERFICIE = recomendacionDelTutor({ id: "r1", estado: "vigente", ancla: "p1", elementos: ["e1"], titulo: "Hoja 1", visto: "He visto «Hoja 1».", recomendado: "Te recomiendo plantearla." });
const SUPERFICIE_UNIDAD = recomendacionDelTutor({ id: "r2", estado: "vigente", ancla: "u1", elementos: [], titulo: "Vectores", visto: "Los tres últimos intentos de «Vectores» fallaron en lo mismo.", recomendado: "Te recomiendo cambiar de enfoque." });
const CAJA = { left: 100, top: 200, right: 500, bottom: 420, width: 400, height: 220, x: 100, y: 200 };

const roots: { root: Root; host: HTMLElement }[] = [];
const fetchOriginal = globalThis.fetch;
let vigente: typeof VIGENTE | null;
let llamadas: { url: string; operation?: string }[];

beforeEach(() => {
	vigente = { ...VIGENTE };
	llamadas = [];
	ventana.matchMedia = () => ({ matches: true, addEventListener() {}, removeEventListener() {} });
	(globalThis as Record<string, unknown>).ResizeObserver = class { observe() {} disconnect() {} };
	ventana.HTMLElement.prototype.getBoundingClientRect = function (this: HTMLElement) { return this.hasAttribute("data-evidencia-del-tutor") || this.hasAttribute("data-linea-del-tutor") ? CAJA : { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 }; };
	globalThis.fetch = (async (url: string, init?: RequestInit) => {
		const cuerpo = JSON.parse(String(init?.body)) as { operation?: string; title?: string };
		llamadas.push({ url, operation: cuerpo.operation });
		if (url === "/api/chats") return Response.json({ id: "c9", title: cuerpo.title });
		if (cuerpo.operation === "mostrada-recomendacion" && vigente) vigente.mostradaEn = "2026-11-30T09:00:00.000Z";
		if (cuerpo.operation === "recomendaciones") return Response.json({ result: vigente ? [vigente] : [] });
		if (cuerpo.operation === "superficie") return Response.json({ result: { surface: vigente?.ancla.tipo === "unidad" ? SUPERFICIE_UNIDAD : SUPERFICIE } });
		return Response.json({ result: {} });
	}) as typeof fetch;
});

afterEach(async () => {
	for (const { root, host } of roots.splice(0)) {
		await act(async () => { root.unmount(); });
		host.remove();
	}
	document.querySelectorAll("[data-evidencia-del-tutor], [data-linea-del-tutor]").forEach((e) => e.remove());
	globalThis.fetch = fetchOriginal;
});

async function montar(pathname: string, extra: React.ReactNode = null) {
	const rutas: string[] = [];
	const host = document.createElement("div") as unknown as HTMLElement;
	document.body.append(host);
	const { createRoot } = await import("react-dom/client");
	const root = createRoot(host);
	roots.push({ root, host });
	const router = { push: (r: string) => { rutas.push(r); }, replace() {}, refresh() {}, back() {}, forward() {}, prefetch() {} };
	await act(async () => {
		root.render(<InteractionLayersProvider><AppRouterContext.Provider value={router as never}><PathnameContext.Provider value={pathname}><EntradaDelTutor />{extra}</PathnameContext.Provider></AppRouterContext.Provider></InteractionLayersProvider>);
	});
	return { host, rutas };
}

const pintarEvidencia = async () => {
	await act(async () => {
		const ol = document.createElement("ol");
		ol.setAttribute("data-evidencia-del-tutor", "p1");
		document.body.append(ol);
	});
};
const pintarLinea = async () => {
	await act(async () => {
		const linea = document.createElement("button");
		linea.setAttribute("data-linea-del-tutor", "");
		document.body.append(linea);
	});
};
async function volver(pathname: string, extra: React.ReactNode = null) {
	const router = { push() {}, replace() {}, refresh() {}, back() {}, forward() {}, prefetch() {} };
	await act(async () => {
		roots[0]!.root.render(<InteractionLayersProvider><AppRouterContext.Provider value={router as never}><PathnameContext.Provider value={pathname}><EntradaDelTutor />{extra}</PathnameContext.Provider></AppRouterContext.Provider></InteractionLayersProvider>);
	});
}
const dialogo = () => document.querySelector("[role=dialog]");
async function esperar(condicion: () => unknown, intentos = 200) {
	for (let i = 0; i < intentos; i++) {
		if (condicion()) return;
		await act(async () => { await new Promise((r) => setTimeout(r, 10)); });
	}
	assert.fail("la condición no se cumplió a tiempo");
}
const pausa = () => act(async () => { await new Promise((r) => setTimeout(r, 150)); });
const clic = async (el: Element) => { await act(async () => { (el as HTMLElement).click(); }); };
const pildora = (texto: string) => Array.from(document.querySelectorAll("button")).find((b) => b.textContent === texto)!;

describe("cuándo entra el tutor", () => {
	it("en la página de su ancla, con la evidencia pintada y sin haberla aplazado, abre el spotlight", async () => {
		await pintarEvidencia();
		await montar("/plan/p1");
		await esperar(dialogo);
	});

	it("espera a que la página pinte la evidencia (carga asíncrona o otra pestaña de la página)", async () => {
		await montar("/plan/p1");
		await pausa();
		assert.equal(dialogo(), null);
		await pintarEvidencia();
		await esperar(dialogo);
	});

	it("en otra página, o sin recomendación, no hace nada", async () => {
		await pintarEvidencia();
		await montar("/planes");
		await pausa();
		assert.equal(dialogo(), null);
		vigente = null;
		await montar("/plan/p1");
		await pausa();
		assert.equal(dialogo(), null);
	});

	it("una sola entrada: con «Más tarde» ya anotado no vuelve a entrar sola", async () => {
		vigente!.aplazadaEn = "2026-11-30T09:00:00.000Z";
		await pintarEvidencia();
		await montar("/plan/p1");
		await pausa();
		assert.equal(dialogo(), null);
	});
});

describe("una sola entrada, también tras recargar", () => {
	it("al abrirse anota que se mostró y, aunque siga vigente y se recargue la página, no vuelve a entrar", async () => {
		await pintarEvidencia();
		await montar("/plan/p1");
		await esperar(dialogo);
		assert.equal(llamadas.filter((l) => l.operation === "mostrada-recomendacion").length, 1);
		await pausa();
		assert.ok(dialogo(), "sigue abierta tras la relectura, que ya dice mostradaEn");
		for (const { root, host } of roots.splice(0)) { await act(async () => { root.unmount(); }); host.remove(); }
		assert.ok(vigente!.mostradaEn);
		await montar("/plan/p1");
		await pausa();
		assert.equal(dialogo(), null);
		assert.equal(llamadas.filter((l) => l.operation === "mostrada-recomendacion").length, 1);
	});
});

describe("no interrumpe", () => {
	const Otro = ({ abierto }: { abierto: boolean }) => <HostDialog open={abierto} onClose={() => "closed"} aria-label="Otro"><button>dentro</button></HostDialog>;
	const suyo = () => document.querySelector("[role=dialog][aria-label='Recomendación del tutor']");

	it("con otro diálogo modal abierto espera y entra al cerrarse", async () => {
		await pintarEvidencia();
		await montar("/plan/p1", <Otro abierto />);
		await pausa();
		assert.equal(suyo(), null);
		assert.equal(llamadas.filter((l) => l.operation === "mostrada-recomendacion").length, 0);
		const router = { push() {}, replace() {}, refresh() {}, back() {}, forward() {}, prefetch() {} };
		await act(async () => {
			roots[0]!.root.render(<InteractionLayersProvider><AppRouterContext.Provider value={router as never}><PathnameContext.Provider value="/plan/p1"><EntradaDelTutor /><Otro abierto={false} /></PathnameContext.Provider></AppRouterContext.Provider></InteractionLayersProvider>);
		});
		await esperar(suyo);
	});

	it("con el foco en un campo editable espera y entra cuando el foco sale de él", async () => {
		await pintarEvidencia();
		const campo = document.createElement("input") as unknown as HTMLElement;
		document.body.append(campo);
		campo.focus();
		await montar("/plan/p1");
		await pausa();
		assert.equal(dialogo(), null);
		await act(async () => {
			const e = new window.Event("focusout", { bubbles: true });
			Object.assign(e, { relatedTarget: null });
			campo.dispatchEvent(e);
		});
		await esperar(dialogo);
		campo.remove();
	});
});

describe("decidir desde la entrada", () => {
	it("«Más tarde» la retira en el acto, aunque la relectura tarde en reflejarlo", async () => {
		await pintarEvidencia();
		await montar("/plan/p1");
		await esperar(dialogo);
		await clic(pildora("Más tarde"));
		await esperar(() => dialogo() === null);
		assert.ok(llamadas.some((l) => l.operation === "aplazar-recomendacion"));
		await pausa();
		assert.equal(dialogo(), null, "no reentra mientras la lectura aún dice que está vigente sin aplazar");
	});

	it("«Hablarlo» abre la conversación y navega a ella", async () => {
		await pintarEvidencia();
		const m = await montar("/plan/p1");
		await esperar(dialogo);
		await clic(pildora("Hablarlo"));
		await esperar(() => m.rutas.length > 0);
		assert.deepEqual(m.rutas, ["/chat/c9"]);
		await esperar(() => dialogo() === null);
	});
});

describe("fuera de la página del ancla: ilumina la línea de la barra lateral", () => {
	const mostradas = () => llamadas.filter((l) => l.operation === "mostrada-recomendacion").length;

	it("entra sobre la línea (sin fila que no tapar) y añade «Ver <objeto>», que lleva al ancla y retira el spotlight", async () => {
		await pintarLinea();
		const m = await montar("/");
		await esperar(dialogo);
		assert.ok(document.querySelector("[data-hueco]"));
		assert.equal(document.querySelector("[data-fila]"), null);
		assert.equal(mostradas(), 1);
		await clic(pildora("Ver Dominar grafos"));
		assert.deepEqual(m.rutas, ["/plan/p1"]);
		await esperar(() => dialogo() === null);
	});

	it("en la página del ancla ilumina la evidencia y no ofrece «Ver»", async () => {
		await pintarEvidencia();
		await pintarLinea();
		await montar("/plan/p1");
		await esperar(dialogo);
		await esperar(() => pildora("Más tarde"));
		assert.equal(Array.from(document.querySelectorAll("button")).some((b) => b.textContent?.startsWith("Ver ")), false);
	});

	it("sin barra lateral (practicar, un intento) no entra ni se anota", async () => {
		await montar("/practicar/u1");
		await pausa();
		assert.equal(dialogo(), null);
		assert.equal(mostradas(), 0);
	});

	it("en un cuaderno (lo acoge su margen) o una conversación no entra mientras David esté; al salir, sí", async () => {
		await pintarLinea();
		await montar("/cuadernos/n1");
		await pausa();
		assert.equal(dialogo(), null);
		assert.equal(mostradas(), 0);
		await volver("/chat/c1");
		await pausa();
		assert.equal(dialogo(), null);
		await volver("/");
		await esperar(dialogo);
	});

	it("si el margen del cuaderno ya la mostró (mostradaEn puesto), al salir del cuaderno el spotlight no repite", async () => {
		await pintarLinea();
		vigente!.mostradaEn = "2026-11-30T09:00:00.000Z";
		await montar("/cuadernos/n1");
		await pausa();
		await volver("/");
		await pausa();
		assert.ok(dialogo() === null, "no repite");
		assert.equal(mostradas(), 0);
	});

	it("si el lateral de la conversación ya la mostró (mostradaEn puesto), al salir de la conversación el spotlight no repite", async () => {
		await pintarLinea();
		vigente!.mostradaEn = "2026-11-30T09:00:00.000Z";
		await montar("/chat/c1");
		await pausa();
		assert.ok(dialogo() === null, "no entra en la conversación");
		await volver("/");
		await pausa();
		assert.ok(dialogo() === null, "no repite");
		assert.equal(mostradas(), 0);
	});

	it("en «Solo escucha» el margen calla y no la anota: al salir del cuaderno el spotlight entra y la anota", async () => {
		await pintarLinea();
		await montar("/cuadernos/n1");
		await pausa();
		assert.equal(mostradas(), 0);
		await volver("/");
		await esperar(dialogo);
		assert.equal(mostradas(), 1);
	});

	it("tras editar un cuaderno guarda los ocho segundos de pausa antes de entrar", async () => {
		await pintarLinea();
		const original = globalThis.setTimeout;
		const pausas: (() => void)[] = [];
		// Solo el reloj de la pausa: el resto de temporizadores sigue su curso.
		globalThis.setTimeout = ((f: () => void, ms?: number, ...a: unknown[]) => {
			if (ms === 8000) { pausas.push(f); return 0 as never; }
			return original(f, ms, ...a);
		}) as typeof setTimeout;
		try {
			await montar("/cuadernos/n1");
			await act(async () => { document.dispatchEvent(new window.Event("input", { bubbles: true })); });
			assert.equal(pausas.length, 1);
			await volver("/");
			await pausa();
			assert.equal(dialogo(), null);
			assert.equal(mostradas(), 0);
			await act(async () => { pausas[0]!(); });
		} finally { globalThis.setTimeout = original; }
		await esperar(dialogo);
	});
});

describe("la anotación de «mostrada»", () => {
	it("si falla no entra ni se da por gastada: se reintenta con la siguiente lectura", async () => {
		await pintarLinea();
		const anterior = globalThis.fetch;
		let falla = true;
		globalThis.fetch = (async (url: string, init?: RequestInit) => {
			const op = JSON.parse(String(init?.body)).operation;
			if (op === "mostrada-recomendacion" && falla) return Response.json({ error: "no" }, { status: 500 });
			return anterior(url, init);
		}) as typeof fetch;
		const emitir: Record<string, (d: string) => void> = {};
		const fuente = { close() {}, onOpen() {}, onEvent: (n: string, cb: (d: string) => void) => { emitir[n] = cb; } };
		const host = document.createElement("div") as unknown as HTMLElement;
		document.body.append(host);
		const { createRoot } = await import("react-dom/client");
		const root = createRoot(host);
		roots.push({ root, host });
		const router = { push() {}, replace() {}, refresh() {}, back() {}, forward() {}, prefetch() {} };
		await act(async () => {
			root.render(<ServerEventsProvider connect={() => fuente}><InteractionLayersProvider><AppRouterContext.Provider value={router as never}><PathnameContext.Provider value="/"><EntradaDelTutor /></PathnameContext.Provider></AppRouterContext.Provider></InteractionLayersProvider></ServerEventsProvider>);
		});
		await pausa();
		assert.equal(dialogo(), null);
		falla = false;
		await act(async () => { emitir["estudio-changed"]!("{}"); });
		await esperar(dialogo);
		globalThis.fetch = anterior;
	});
});

describe("reabrir desde la línea de la barra lateral", () => {
	const reabrir = () => act(async () => { window.dispatchEvent(new window.CustomEvent("estudio-reabrir-recomendacion", { detail: { id: "r1" } })); });

	it("aplazada, no entra sola; al pulsar la línea reabre el spotlight sobre la evidencia, cada vez que se pida", async () => {
		vigente!.aplazadaEn = "2026-11-30T09:00:00.000Z";
		await pintarEvidencia();
		await pintarLinea();
		await montar("/plan/p1");
		await pausa();
		assert.equal(dialogo(), null);
		await reabrir();
		await esperar(dialogo);
		assert.ok(document.querySelector("[data-hueco]"));
		await clic(pildora("Más tarde"));
		await esperar(() => dialogo() === null);
		await reabrir();
		await esperar(dialogo);
	});

	it("al reabrir, mensajes y píldoras salen completos, sin «escribiendo»: la secuencia es solo de la primera vez", async () => {
		ventana.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
		await pintarLinea();
		await montar("/");
		await esperar(dialogo);
		assert.ok(document.querySelector("[data-escribiendo]"), "la primera vez, la secuencia");
		await clic(document.querySelector("[data-penumbra]")!.parentElement!.querySelector("[role=group]")!);
		await esperar(() => pildora("Más tarde"));
		await clic(pildora("Más tarde"));
		await esperar(() => dialogo() === null);
		await reabrir();
		await esperar(dialogo);
		assert.equal(document.querySelector("[data-escribiendo]"), null);
		assert.ok(document.querySelector("[data-mensaje=recomendado]"));
		assert.ok(pildora("Hablarlo"));
	});

	it("en la página del ancla, aunque su evidencia no esté a la vista, no ofrece «Ver»", async () => {
		vigente!.aplazadaEn = "2026-11-30T09:00:00.000Z";
		await pintarLinea();
		await montar("/plan/p1");
		await reabrir();
		await esperar(dialogo);
		await esperar(() => pildora("Más tarde"));
		assert.equal(Array.from(document.querySelectorAll("button")).some((b) => b.textContent?.startsWith("Ver ")), false);
	});

	it("desde otra página ofrece «Ver <objeto>» sobre la línea, sin esperar a nada ni anotar otra vez", async () => {
		vigente!.aplazadaEn = vigente!.mostradaEn = "2026-11-30T09:00:00.000Z";
		await pintarLinea();
		await montar("/");
		await reabrir();
		await esperar(dialogo);
		await esperar(() => pildora("Ver Dominar grafos"));
		assert.equal(llamadas.filter((l) => l.operation === "mostrada-recomendacion").length, 0);
	});
});

describe("«Cambiar de enfoque»: el ancla es una unidad", () => {
	const UNIDAD = { id: "r2", tipo: "cambiar-enfoque", ancla: { tipo: "unidad" as const, id: "u1" }, elementoId: null, aplazadaEn: null as string | null, mostradaEn: null as string | null, titulo: "Vectores", objeto: "Vectores" };
	const pintarIntentos = async () => {
		await act(async () => {
			const ul = document.createElement("ul");
			ul.setAttribute("data-evidencia-del-tutor", "u1");
			document.body.append(ul);
		});
	};

	it("entra en la página de la unidad cuando están pintados sus intentos, iluminándolos", async () => {
		vigente = { ...UNIDAD } as never;
		await montar("/unidad/u1");
		await pausa();
		assert.equal(dialogo(), null, "espera a que la página pinte sus intentos");
		await pintarIntentos();
		await esperar(dialogo);
		assert.ok(document.querySelector("[data-hueco]"));
		assert.equal(Array.from(document.querySelectorAll("button")).some((b) => b.textContent?.startsWith("Ver ")), false);
	});

	it("en la página de la unidad, en otra pestaña, ofrece «Ver intentos»: pide abrir la pestaña y, al aparecer la lista, la ilumina", async () => {
		vigente = { ...UNIDAD } as never;
		await pintarLinea();
		await act(async () => {
			const panel = document.createElement("div");
			panel.setAttribute("data-pestana", "orientar");
			document.body.append(panel);
		});
		let pedidos = 0;
		const contar = () => { pedidos++; };
		window.addEventListener("estudio-ver-intentos", contar);
		try {
			await montar("/unidad/u1");
			await esperar(dialogo);
			await esperar(() => pildora("Ver intentos"));
			assert.equal(document.querySelector("[data-hueco]") !== null, true, "ilumina la línea mientras tanto");
			await clic(pildora("Ver intentos"));
			assert.equal(pedidos, 1);
			assert.ok(dialogo(), "el spotlight sigue abierto");
			await pintarIntentos();
			await esperar(() => !pildora("Ver intentos"));
			assert.ok(dialogo());
		} finally {
			window.removeEventListener("estudio-ver-intentos", contar);
			document.querySelectorAll("[data-pestana]").forEach((e) => e.remove());
		}
	});

	it("fuera de la unidad ilumina la línea y «Ver <unidad>» lleva a su página", async () => {
		vigente = { ...UNIDAD } as never;
		await pintarLinea();
		const m = await montar("/");
		await esperar(dialogo);
		await clic(pildora("Ver Vectores"));
		assert.deepEqual(m.rutas, ["/unidad/u1"]);
	});
});
