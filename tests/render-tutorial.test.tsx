/**
 * Las piezas visibles del tutorial: el foco (que no bloquea el clic), el globo, las tarjetas centradas, la salida con
 * confirmación y la píldora de pausa. Son de presentación pura; la lógica de qué se enseña y cuándo está en tutorial.test.ts.
 */
import React, { act } from "react";
(globalThis as Record<string, unknown>).React = React;
(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { createRoot, type Root } from "react-dom/client";
import { parseHTML } from "linkedom";
import { Foco, Globo, Pildora, Recuperar, TarjetaCentral } from "../components/tutorial/piezas.tsx";
import { PASOS } from "../components/tutorial/pasos.ts";

const dom = parseHTML("<html><body></body></html>");
Object.assign(globalThis, { window: Object.assign(dom.window, { innerWidth: 1000, innerHeight: 700 }), document: dom.document, Element: dom.window.Element, HTMLElement: dom.window.HTMLElement });
(globalThis as Record<string, unknown>).ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };
const roots: { root: Root; host: HTMLElement }[] = [];
afterEach(async () => { for (const { root, host } of roots.splice(0)) { await act(async () => { root.unmount(); }); host.remove(); } });

const rect = { left: 100, top: 100, width: 120, height: 40, right: 220, bottom: 140, x: 100, y: 100, toJSON() { return {}; } } as DOMRect;
const nada = () => {};
const comun = { contador: "Paso 2 de 6", confirmando: false, descartar: nada, seguir: nada, pedirSalir: nada };
const texto = (html: string) => html.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();

async function montar(el: React.ReactElement) {
	const host = document.createElement("div"); document.body.append(host);
	const root = createRoot(host); roots.push({ root, host });
	await act(async () => { root.render(el); });
	return host;
}
const boton = (host: ParentNode, etiqueta: string) => [...host.querySelectorAll("button")].find(b => b.textContent!.trim() === etiqueta) as HTMLElement | undefined;

describe("foco", () => {
	it("atenúa el resto y resalta el elemento, sin bloquear el clic sobre nada", () => {
		const html = renderToStaticMarkup(<Foco rect={rect} dim />);
		assert.ok(/data-tutorial-dim/.test(html) && /data-tutorial-anillo/.test(html), "atenuado y anillo");
		for (const capa of html.match(/<div[^>]*>/g)!) assert.ok(/pointer-events-none/.test(capa), `no bloquea: ${capa}`);
		assert.ok(/left:94px;top:94px;width:132px;height:52px/.test(html), "el hueco rodea el elemento con margen");
	});
	it("con un cuadro delante no atenúa, pero el anillo se queda", () => {
		const html = renderToStaticMarkup(<Foco rect={rect} dim={false} />);
		assert.ok(!/data-tutorial-dim/.test(html) && /data-tutorial-anillo/.test(html));
	});
	it("usa los colores del tema, así que sirve en claro y en oscuro", () => {
		const html = renderToStaticMarkup(<Foco rect={rect} dim />) + renderToStaticMarkup(<Globo {...comun} ancla={rect} titulo="t" texto="x" />);
		assert.ok(/var\(--primary\)/.test(html) && /bg-popover/.test(html) && /text-popover-foreground/.test(html), "tokens del tema");
		assert.ok(!/bg-white|text-black|#fff/.test(html), "sin colores fijos en el globo ni en el anillo");
	});
});

describe("globo", () => {
	it("es una región con su título, el contador y el texto; con «Saltar este paso» y «Salir»", () => {
		const html = renderToStaticMarkup(<Globo {...comun} ancla={rect} lado="bottom" titulo="Crea un espacio" texto="Abre este menú." alOmitir={nada} />);
		assert.ok(/role="region"[^>]*aria-label="Tutorial"/.test(html), "región con nombre");
		assert.ok(texto(html).startsWith("Paso 2 de 6 Crea un espacio Abre este menú."), texto(html));
		assert.ok(/Saltar este paso/.test(html) && />Salir</.test(html), "salidas");
	});
	it("un paso opcional ofrece «Más tarde»", () => {
		assert.ok(/Más tarde/.test(renderToStaticMarkup(<Globo {...comun} ancla={rect} titulo="PDF" texto="x" opcional alOmitir={nada} />)));
	});
	it("al confirmar la salida pregunta, dice cómo repetirlo y ofrece seguir", () => {
		const html = renderToStaticMarkup(<Globo {...comun} confirmando ancla={rect} titulo="t" texto="x" />);
		assert.ok(/¿Salir del tutorial\?/.test(html) && /Repetir el tutorial/.test(html) && /Seguir con el tutorial/.test(html));
	});
	it("tras la acción felicita y no pide nada más", () => {
		const html = renderToStaticMarkup(<Globo {...comun} ancla={rect} titulo="¡Hecho!" texto="Vamos con el siguiente paso." hecho />);
		assert.ok(/¡Hecho!/.test(html) && !/Saltar|Salir/.test(html));
	});
	it("sin ancla va en la esquina de la ventana, sin flecha", () => {
		const html = renderToStaticMarkup(<Globo {...comun} ancla={null} titulo="t" texto="x" />);
		assert.ok(/left:664px;top:534px/.test(html), "esquina inferior derecha");
		assert.ok(!/rotate-45/.test(html), "sin flecha");
	});
});

describe("recorrido «Conoce la app»", () => {
	const pasos = () => {
		const llamadas: string[] = [];
		const r = (n: string) => () => { llamadas.push(n); };
		return { llamadas, recorrido: { anterior: r("anterior"), siguiente: r("siguiente"), etiquetaSiguiente: "Siguiente", saltar: r("saltar") } };
	};
	const contador = "Conoce la app · 3 de 16";

	it("el globo lleva la cuenta del bloque, «Siguiente», «Anterior» y «Saltar el recorrido»", async () => {
		const { llamadas, recorrido } = pasos();
		const host = await montar(<Globo {...comun} contador={contador} ancla={rect} titulo="Por decidir" texto="La campana." recorrido={recorrido} />);
		assert.ok(host.textContent!.includes(contador) && host.textContent!.includes("Por decidir"), "cuenta y título");
		for (const etiqueta of ["Anterior", "Siguiente", "Saltar el recorrido", "Salir"]) await act(async () => { boton(host, etiqueta)!.click(); });
		assert.deepEqual(llamadas, ["anterior", "siguiente", "saltar"], "cada botón hace lo suyo (Salir pide confirmar, que no es de aquí)");
		assert.ok(!/Saltar este paso|Más tarde/.test(host.textContent!), "no mezcla los botones de los pasos de hacer");
	});
	it("el primer paso no ofrece «Anterior» y el último puede decir «Terminar»", () => {
		const { recorrido } = pasos();
		const html = renderToStaticMarkup(<Globo {...comun} ancla={rect} titulo="t" texto="x" recorrido={{ ...recorrido, anterior: undefined, etiquetaSiguiente: "Terminar" }} />);
		assert.ok(!/Anterior/.test(html) && />Terminar</.test(html));
	});
	it("fuera de su pantalla ofrece volver a ella", async () => {
		const { recorrido } = pasos();
		let vuelto = 0;
		const host = await montar(<Globo {...comun} ancla={null} titulo="Planes" texto="x" recorrido={{ ...recorrido, irAqui: () => { vuelto++; } }} />);
		await act(async () => { boton(host, "Volver a esta sección")!.click(); });
		assert.ok(vuelto === 1 && host.textContent!.includes("Estás en otra pantalla"), "vuelve");
	});
	it("sin ancla se enseña centrado, como cuadro, con los mismos botones", async () => {
		const { llamadas, recorrido } = pasos();
		const host = await montar(<TarjetaCentral {...comun} contador={contador} def={PASOS["recorrido-progreso"]} alPrincipal={nada} recorrido={recorrido} />);
		assert.ok(host.querySelector('[role="dialog"]')!.getAttribute("aria-modal") === "true", "centrado y modal");
		assert.ok(host.textContent!.includes(PASOS["recorrido-progreso"].texto) && host.textContent!.includes(contador), "texto y cuenta");
		assert.ok(!!boton(host, "Siguiente") && !boton(host, "Anterior") === false, "«Siguiente» y «Anterior»");
		await act(async () => { boton(host, "Saltar el recorrido")!.click(); });
		assert.deepEqual(llamadas, ["saltar"]);
	});
});

describe("tarjetas", () => {
	it("la bienvenida es un cuadro modal con «Empezar» y «Ahora no», y dice dónde repetirlo", async () => {
		let empezado = 0; let descartado = 0;
		const host = await montar(<TarjetaCentral {...comun} contador={null} def={PASOS.bienvenida} alPrincipal={() => { empezado++; }} alSecundario={() => { descartado++; }} etiquetaSecundario="Ahora no" />);
		const cuadro = host.querySelector('[role="dialog"]')!;
		assert.ok(cuadro.getAttribute("aria-modal") === "true" && cuadro.getAttribute("aria-labelledby") === "tutorial-titulo", "modal con nombre");
		assert.ok(host.querySelector("#tutorial-titulo")!.textContent!.includes("bienvenida"), "título");
		assert.ok(host.textContent!.includes("Ajustes → General"), "dice dónde verlo después");
		await act(async () => { boton(host, "Empezar")!.click(); });
		await act(async () => { boton(host, "Ahora no")!.click(); });
		assert.ok(empezado === 1 && descartado === 1, `empezar=${empezado}, ahora no=${descartado}`);
	});
	it("el cierre dice qué viene después y dónde repetir el tutorial", () => {
		const html = renderToStaticMarkup(<TarjetaCentral {...comun} contador={null} def={PASOS.cierre} alPrincipal={nada} />);
		assert.ok(/Sigue desde Inicio/.test(html) && /Repetir el tutorial/.test(html) && />Terminar</.test(html));
	});
	it("la práctica sin unidades cae a una tarjeta que explica qué viene", () => {
		const html = renderToStaticMarkup(<TarjetaCentral {...comun} def={PASOS.practica} texto={PASOS.practica.textoSinAncla} alPrincipal={nada} />);
		assert.ok(/Cuando tengas una unidad/.test(html) && />Entendido</.test(html));
	});
});

describe("recuperación y pausa", () => {
	it("si el ancla no aparece ofrece reintentar o saltar, sin romper nada", async () => {
		let reintentos = 0; let saltos = 0;
		const host = await montar(<Recuperar {...comun} reintentar={() => { reintentos++; }} saltar={() => { saltos++; }} />);
		assert.ok(host.textContent!.includes("No encuentro lo que toca"));
		await act(async () => { boton(host, "Reintentar")!.click(); });
		await act(async () => { boton(host, "Saltar este paso")!.click(); });
		assert.ok(reintentos === 1 && saltos === 1);
	});
	it("la pausa ofrece «Seguir con el tutorial» y salir", async () => {
		let seguido = 0; let salido = 0;
		const host = await montar(<Pildora seguir={() => { seguido++; }} salir={() => { salido++; }} />);
		assert.ok(host.querySelector('[aria-label="Tutorial en pausa"]'), "región con nombre");
		await act(async () => { boton(host, "Seguir con el tutorial")!.click(); });
		await act(async () => { host.querySelector<HTMLElement>('[aria-label="Salir del tutorial"]')!.click(); });
		assert.ok(seguido === 1 && salido === 1);
	});
});
