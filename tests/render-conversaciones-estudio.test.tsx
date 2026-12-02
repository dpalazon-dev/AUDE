/**
 * Conversaciones en su página (`/conversaciones`; ticket 03 de la segunda ronda, antes en la barra lateral): siempre
 * anidadas (plan, unidad, sesión), con la fecha de la sesión; filtros por actividad y por fecha, el icono de cada
 * actividad y los selectores y los grupos plegados recordados entre sesiones. El árbol y la fecha son funciones
 * puras; la página, render estático.
 */
import React from "react";
(globalThis as Record<string, unknown>).React = React;

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { ConversacionesEstudio, type DatosConversaciones } from "../components/estudio/conversaciones-pagina.tsx";
import {
	arbolConversaciones, fechaDeSesion, fechaSesion, FILTROS_INICIALES, filtrosConversaciones, plegadosGuardados, recordarFiltros, recordarPlegados,
	textosDeSesion, type ConversacionLista, type FiltrosConversaciones,
} from "../components/estudio/conversaciones.ts";
import type { LecturaPlanes } from "../components/estudio/tipos.ts";

const AHORA = new Date("2026-11-12T18:00:00");
const nada = () => {};
const acciones = {
	navegar: nada, renombrarConversacion: nada, exportarConversacion: nada, resumirConversacion: nada, borrarConversacion: nada, cambiarFiltros: nada,
};

const ciclo = { orientar: "hecho", exponer: "vacio", reconstruir: "vacio", mantener: "vacio" } as const;
const tema = (id: string, titulo: string) => ({ id: `e-${id}`, tipo: "tema" as const, titulo, hecho: false, fecha: null, unidad: { id, titulo, estado: "activa" as const, ciclo } });
const plan = (id: string, objetivo: string, temas: ReturnType<typeof tema>[]): LecturaPlanes["planes"][number] =>
	({ id, revision: 1, objetivo, estado: "activo", origen: "manual", hechos: 0, total: temas.length, cambios: [], elementos: temas });
const PLAN: LecturaPlanes = {
	planes: [plan("p1", "Dominar grafos", [tema("u1", "Recorridos"), tema("u2", "Caminos mínimos")])],
	sinPlan: [{ id: "u3", titulo: "Flujo máximo", propuesta: false, ciclo }],
};
const P1 = { id: "p1", objetivo: "Dominar grafos" };
const P2 = { id: "p2", objetivo: "Mecánica clásica" };

const conv = (id: string, updatedAt: string, origen: ConversacionLista["origen"], unidad: { id: string; titulo: string } | null = null, plan: { id: string; objetivo: string } | null = null, extra: Partial<ConversacionLista> = {}): ConversacionLista =>
	({ id, title: unidad && origen === "unidad" ? unidad.titulo : `Conversación ${id}`, updatedAt, origen, unidad, plan, ...extra });

const LISTA: ConversacionLista[] = [
	conv("hoy-libre", "2026-11-12T10:00:00", "libre"),
	conv("ayer-u2", "2026-11-11T10:00:00", "unidad", { id: "u2", titulo: "Caminos mínimos" }, P1),
	conv("semana-pasaje-u1", "2026-11-08T10:00:00", "pasaje", { id: "u1", titulo: "Recorridos" }, P1),
	// Se abrió el 9, después de la anterior, aunque se tocó por última vez el 12: manda cuándo se abrió.
	conv("semana-u1-abierta-despues", "2026-11-12T08:00:00", "pasaje", { id: "u1", titulo: "Recorridos" }, P1, { createdAt: "2026-11-09T08:00:00" }),
	conv("mes-intento-u1", "2026-10-20T10:00:00", "intento", { id: "u1", titulo: "Recorridos" }, P1),
	conv("viejo-fuera", "2026-09-01T10:00:00", "unidad", { id: "u3", titulo: "Flujo máximo" }, P1),
	conv("plan-suelta", "2026-11-10T10:00:00", "libre", null, P1),
	conv("mecanica", "2026-11-12T12:00:00", "unidad", { id: "m1", titulo: "Newton" }, P2),
	conv("otra-unidad", "2026-11-05T10:00:00", "unidad", { id: "u9", titulo: "Unidad archivada" }, null),
	conv("pasaje-suelto", "2026-11-12T09:00:00", "pasaje"),
];

const filtros = (cambios: Partial<FiltrosConversaciones> = {}): FiltrosConversaciones => ({ ...FILTROS_INICIALES, ...cambios });
const arbol = (f = filtros(), planes: LecturaPlanes | null = PLAN, lista = LISTA) => arbolConversaciones(lista, f, { ahora: AHORA, planes });
const ids = (l: ConversacionLista[]) => l.map(c => c.id);

describe("fechaSesion", () => {
	it("«Hoy», «Ayer» o la fecha con el mes abreviado, siempre con la hora local", () => {
		assert.equal(fechaSesion("2026-11-12T16:40:00", AHORA), "Hoy, 16:40");
		assert.equal(fechaSesion("2026-11-12T00:05:00", AHORA), "Hoy, 00:05");
		assert.equal(fechaSesion("2026-11-11T09:05:00", AHORA), "Ayer, 09:05");
		assert.equal(fechaSesion("2026-11-10T16:40:00", AHORA), "10 nov 2026, 16:40");
		assert.equal(fechaSesion("2026-09-03T08:00:00", AHORA), "3 sept 2026, 08:00");
		assert.equal(fechaSesion("2025-01-27T23:59:00", AHORA), "27 ene 2025, 23:59");
	});

	it("ayer lo es por día natural, también al cambiar de mes o de año", () => {
		assert.equal(fechaSesion("2026-11-30T23:59:00", new Date("2026-12-01T00:10:00")), "Ayer, 23:59");
		assert.equal(fechaSesion("2026-12-31T20:00:00", new Date("2027-01-01T09:00:00")), "Ayer, 20:00");
		assert.equal(fechaSesion("2026-11-29T20:00:00", new Date("2026-12-01T09:00:00")), "29 nov 2026, 20:00");
	});

	it("una fecha en el futuro o ilegible no se hace pasar por hoy", () => {
		assert.equal(fechaSesion("2026-11-13T10:00:00", AHORA), "13 nov 2026, 10:00");
		assert.equal(fechaSesion("sin fecha", AHORA), "sin fecha");
	});

	it("la fecha de la sesión es cuándo se abrió y, si falta, su última actividad", () => {
		assert.equal(fechaDeSesion({ createdAt: "2026-11-01T10:00:00", updatedAt: "2026-11-12T10:00:00" }), "2026-11-01T10:00:00");
		assert.equal(fechaDeSesion({ updatedAt: "2026-11-12T10:00:00" }), "2026-11-12T10:00:00");
	});
});

describe("textosDeSesion", () => {
	const u = { id: "u2", titulo: "Caminos mínimos" };
	it("si el título es el de la unidad, la línea principal es la fecha", () => {
		const t = textosDeSesion(conv("a", "2026-11-11T10:00:00", "unidad", u, P1), AHORA);
		assert.deepEqual(t, { principal: "Ayer, 10:00", fecha: "Ayer, 10:00", fechaEsPrincipal: true });
		// Sin distinguir mayúsculas ni espacios de los extremos.
		assert.equal(textosDeSesion(conv("a", "2026-11-11T10:00:00", "unidad", u, P1, { title: "  caminos MÍNIMOS " }), AHORA).fechaEsPrincipal, true);
	});

	it("si quien estudia la renombró, el título y debajo la fecha; las libres, igual", () => {
		const renombrada = textosDeSesion(conv("a", "2026-11-11T10:00:00", "unidad", u, P1, { title: "Dijkstra paso a paso" }), AHORA);
		assert.deepEqual(renombrada, { principal: "Dijkstra paso a paso", fecha: "Ayer, 10:00", fechaEsPrincipal: false });
		assert.equal(textosDeSesion(conv("l", "2026-11-12T10:00:00", "libre"), AHORA).principal, "Conversación l");
		assert.equal(textosDeSesion(conv("p", "2026-11-12T10:00:00", "libre", null, P1), AHORA).fechaEsPrincipal, false);
	});
});

describe("arbolConversaciones", () => {
	it("planes en el orden de la barra y luego los que solo salen en las conversaciones; sus unidades en el orden del plan y las demás detrás", () => {
		const a = arbol();
		assert.deepEqual(a.planes.map(p => [p.id, p.unidades.map(u => u.id)]), [["p1", ["u1", "u2", "u3"]], ["p2", ["m1"]]]);
		// u2 tiene una sesión más reciente que u1, y aun así u1 va antes: el orden es el del plan.
		assert.equal(a.planes[0]!.objetivo, "Dominar grafos");
		assert.equal(a.planes[1]!.objetivo, "Mecánica clásica");
	});

	it("el orden de los planes es el de la sección «Planes», no el de actividad", () => {
		const dos: LecturaPlanes = { planes: [plan("p2", "Mecánica clásica", [tema("m1", "Newton")]), plan("p1", "Dominar grafos", [])], sinPlan: [] };
		assert.deepEqual(arbol(filtros(), dos).planes.map(p => p.id), ["p2", "p1"]);
	});

	it("dentro de cada unidad, las sesiones de la más reciente a la más antigua por la fecha de la sesión", () => {
		const u1 = arbol().planes[0]!.unidades[0]!;
		assert.deepEqual(ids(u1.sesiones), ["semana-u1-abierta-despues", "semana-pasaje-u1", "mes-intento-u1"]);
	});

	it("las sesiones de un plan sin unidad van en el plan, no en una unidad", () => {
		assert.deepEqual(ids(arbol().planes[0]!.sesiones), ["plan-suelta"]);
	});

	it("las unidades sin plan, en el orden de la barra y luego por actividad; las que no tienen ni unidad ni plan, de la más reciente a la más antigua", () => {
		const lista = [
			...LISTA,
			conv("flujo-sin-plan", "2026-11-06T10:00:00", "unidad", { id: "u3", titulo: "Flujo máximo" }, null),
			conv("nueva-sin-plan", "2026-11-12T11:00:00", "unidad", { id: "u10", titulo: "Unidad nueva" }, null),
		];
		const a = arbol(filtros(), PLAN, lista);
		assert.deepEqual(a.unidadesSinPlan.map(u => [u.id, ids(u.sesiones)]), [["u3", ["flujo-sin-plan"]], ["u10", ["nueva-sin-plan"]], ["u9", ["otra-unidad"]]]);
		assert.deepEqual(ids(a.otras), ["hoy-libre", "pasaje-suelto"]);
	});

	it("sin los planes cargados, por actividad: el plan y la unidad con la sesión más reciente primero", () => {
		const a = arbol(filtros(), null);
		assert.deepEqual(a.planes.map(p => [p.id, p.unidades.map(u => u.id)]), [["p2", ["m1"]], ["p1", ["u2", "u1", "u3"]]]);
	});

	it("los filtros de actividad y fecha se combinan y lo que se queda sin sesiones no sale", () => {
		const a = arbol(filtros({ actividad: "pasaje", fecha: "7" }));
		assert.deepEqual(a.planes.map(p => [p.id, p.unidades.map(u => [u.id, ids(u.sesiones)])]), [["p1", [["u1", ["semana-u1-abierta-despues", "semana-pasaje-u1"]]]]]);
		assert.deepEqual(a.unidadesSinPlan, []);
		assert.deepEqual(ids(a.otras), ["pasaje-suelto"]);
		const vacio = arbol(filtros({ actividad: "intento", fecha: "7" }));
		assert.deepEqual([vacio.planes, vacio.unidadesSinPlan, vacio.otras], [[], [], []]);
	});
});

describe("filtros y grupos plegados recordados entre sesiones", () => {
	const conAlmacen = <T,>(almacen: Map<string, string>, fn: () => T): T => {
		const previo = Object.getOwnPropertyDescriptor(globalThis, "window");
		Object.defineProperty(globalThis, "window", { configurable: true, value: { localStorage: {
			getItem: (k: string) => almacen.get(k) ?? null, setItem: (k: string, v: string) => { almacen.set(k, v); },
		} } });
		try { return fn(); } finally { if (previo) Object.defineProperty(globalThis, "window", previo); else Reflect.deleteProperty(globalThis, "window"); }
	};

	it("sin nada guardado, los iniciales; lo guardado vuelve tal cual", () => {
		const almacen = new Map<string, string>();
		assert.deepEqual(conAlmacen(almacen, filtrosConversaciones), FILTROS_INICIALES);
		assert.deepEqual(FILTROS_INICIALES, { actividad: "toda", fecha: "siempre" });
		conAlmacen(almacen, () => recordarFiltros({ actividad: "intento", fecha: "30" }));
		assert.deepEqual(conAlmacen(almacen, filtrosConversaciones), { actividad: "intento", fecha: "30" });
	});

	it("la antigua agrupación guardada se ignora, y un valor desconocido o un almacén roto vuelve a su valor inicial", () => {
		const almacen = new Map([["estudio:barra:conversaciones", JSON.stringify({ agrupar: "unidad", actividad: "pasaje", fecha: 3 })]]);
		assert.deepEqual(conAlmacen(almacen, filtrosConversaciones), { actividad: "pasaje", fecha: "siempre" });
		almacen.set("estudio:barra:conversaciones", "{roto");
		assert.deepEqual(conAlmacen(almacen, filtrosConversaciones), FILTROS_INICIALES);
	});

	it("los grupos plegados se recuerdan en «estudio:conversaciones:plegados»; por defecto, ninguno, y lo roto no rompe", () => {
		const almacen = new Map<string, string>();
		assert.deepEqual([...conAlmacen(almacen, plegadosGuardados)], []);
		conAlmacen(almacen, () => recordarPlegados(new Set(["p:p1", "u:p1/u2"])));
		assert.deepEqual(JSON.parse(almacen.get("estudio:conversaciones:plegados")!), ["p:p1", "u:p1/u2"]);
		assert.deepEqual([...conAlmacen(almacen, plegadosGuardados)], ["p:p1", "u:p1/u2"]);
		almacen.set("estudio:conversaciones:plegados", JSON.stringify([1, "otras", null]));
		assert.deepEqual([...conAlmacen(almacen, plegadosGuardados)], ["otras"]);
		almacen.set("estudio:conversaciones:plegados", "{roto");
		assert.deepEqual([...conAlmacen(almacen, plegadosGuardados)], []);
	});
});

function pagina(datos: Partial<DatosConversaciones> & Partial<Pick<React.ComponentProps<typeof ConversacionesEstudio>, "ruta" | "meta">> = {}) {
	return renderToStaticMarkup(
		<ConversacionesEstudio conversaciones={LISTA} planes={PLAN} ahora={AHORA} acciones={acciones} {...datos} />,
	);
}

/** El texto visible de la fila de esa conversación, sin etiquetas. */
const textoFila = (html: string, id: string) =>
	(html.match(new RegExp(`<button[^>]*data-testid="conversacion"[^>]*data-conversacion="${id}"[\\s\\S]*?</button>`))?.[0] ?? "").replace(/<span class="sr-only">[^<]*<\/span>/g, "").replace(/<[^>]+>/g, "|").replace(/\|+/g, "|");

describe("ConversacionesEstudio: el árbol", () => {
	// Variante A (24-nov-2026): lupa y filtro en la cabecera; ni buscador fijo ni selectores nativos.
	it("junto al título de «Conversaciones», la lupa y el filtro; sin filtros, ni fichas ni punto", () => {
		const html = pagina();
		assert.match(html, /data-testid="lupa-conversaciones"[^>]*>|aria-label="Buscar conversaciones"/);
		assert.match(html, /data-testid="filtro-conversaciones"/);
		assert.doesNotMatch(html, /<select/);
		assert.doesNotMatch(html, /data-testid="buscar-conversaciones"/, "el buscador solo sale al pulsar la lupa");
		assert.doesNotMatch(html, /data-filtros-activos/);
		assert.doesNotMatch(html, /data-testid="fichas-filtros"/);
	});

	it("con filtros puestos, el punto en el filtro y una ficha por filtro que se quita con ✕", () => {
		const html = pagina({ filtros: filtros({ actividad: "pasaje", fecha: "7" }) });
		assert.match(html, /data-testid="filtro-conversaciones"[^>]*data-filtros-activos="true"|data-filtros-activos="true"[^>]*data-testid="filtro-conversaciones"/);
		const fichas = [...html.matchAll(/data-ficha-filtro="([^"]+)"[^>]*>([^<]*)</g)].map(m => [m[1], m[2]]);
		assert.deepEqual(fichas, [["actividad", "Pasaje"], ["fecha", "7 días"]]);
		assert.match(html, /aria-label="Quitar el filtro Pasaje"/);
	});

	it("siempre anidada: plan, sus unidades, «Unidades sin plan» y «Otras conversaciones», en ese orden", () => {
		const html = pagina();
		const claves = [...html.matchAll(/data-pliegue="([^"]+)"/g)].map(m => m[1]);
		assert.deepEqual(claves, ["p:p1", "u:p1/u1", "u:p1/u2", "u:p1/u3", "p:p2", "u:p2/m1", "sin-plan", "u:-/u9", "otras"]);
		const cabecera = (clave: string) => html.match(new RegExp(`data-pliegue="${clave}"[^>]*>\\s*(<button[\\s\\S]*?</button>)`))?.[1]?.replace(/<[^>]+>/g, "|").replace(/\|+/g, "|") ?? "";
		assert.equal(cabecera("p:p1"), "|Dominar grafos|6 sesiones|");
		assert.equal(cabecera("u:p1/u1"), "|Recorridos|3 sesiones|");
		assert.equal(cabecera("u:p1/u2"), "|Caminos mínimos|1 sesión|");
		assert.equal(cabecera("sin-plan"), "|Unidades sin plan|1 sesión|");
		assert.equal(cabecera("otras"), "|Otras conversaciones|2 sesiones|");
		assert.doesNotMatch(html, /data-grupo-conversaciones/);
	});

	it("cada grupo es un botón plegable con aria-expanded y aria-controls hacia su contenido, desplegado por defecto", () => {
		const html = pagina();
		const botones = [...html.matchAll(/<button[^>]*aria-expanded="(true|false)"[^>]*aria-controls="([^"]+)"[^>]*>/g)];
		assert.equal(botones.length, 9);
		for (const [, expandido, controla] of botones) {
			assert.equal(expandido, "true");
			assert.match(html, new RegExp(`<div id="${controla!.replace(/[:]/g, "\\:")}"(?![^>]*hidden)[^>]*border-l`));
		}
	});

	it("los filtros recortan el árbol: lo que se queda sin sesiones no se pinta", () => {
		const html = pagina({ filtros: filtros({ actividad: "intento" }) });
		assert.deepEqual([...html.matchAll(/data-pliegue="([^"]+)"/g)].map(m => m[1]), ["p:p1", "u:p1/u1"]);
		assert.equal(html.match(/data-testid="conversacion"/g)?.length, 1);
	});

	it("cada fila lleva el icono y el nombre de su actividad", () => {
		const html = pagina();
		const fila = (id: string) => html.match(new RegExp(`<button[^>]*data-testid="conversacion"[^>]*data-conversacion="${id}"[\\s\\S]*?</button>`))?.[0] ?? "";
		assert.match(fila("hoy-libre"), /data-actividad="libre"/);
		assert.match(fila("hoy-libre"), /<span class="sr-only">Libre: <\/span>/);
		assert.match(fila("ayer-u2"), /data-actividad="unidad"/);
		assert.match(fila("ayer-u2"), /title="Estudio de unidad: Caminos mínimos"/);
		assert.match(fila("semana-pasaje-u1"), /data-actividad="pasaje"/);
		assert.match(fila("mes-intento-u1"), /data-actividad="intento"/);
	});

	it("la sesión de una unidad con el título de la unidad tiene la fecha como línea principal, sin repetir el título", () => {
		const t = textoFila(pagina(), "ayer-u2");
		assert.equal(t, "|Ayer, 10:00|");
	});

	it("una sesión renombrada (o libre) enseña su título y, debajo, la fecha en gris", () => {
		const html = pagina();
		assert.equal(textoFila(html, "semana-pasaje-u1"), "|Conversación semana-pasaje-u1|8 nov 2026, 10:00|");
		assert.equal(textoFila(html, "hoy-libre"), "|Conversación hoy-libre|Hoy, 10:00|");
		assert.match(html, /<time dateTime="2026-11-12T10:00:00">Hoy, 10:00<\/time>/);
		// La fecha es la de apertura, no la de la última actividad.
		assert.match(textoFila(html, "semana-u1-abierta-despues"), /9 nov 2026, 08:00/);
	});

	it("sin resultados con los filtros lo dice y deja el filtro y las fichas para cambiarlos", () => {
		const html = pagina({ filtros: filtros({ actividad: "intento", fecha: "7" }) });
		assert.match(html, /Ninguna conversación con estos filtros\./);
		assert.match(html, /data-testid="filtro-conversaciones"/);
		assert.match(html, /data-testid="fichas-filtros"/);
		assert.doesNotMatch(html, /data-testid="conversacion"/);
		assert.doesNotMatch(html, /data-pliegue/);
	});

	it("sin ninguna conversación en el espacio, ni lupa ni filtro", () => {
		const html = pagina({ conversaciones: [] });
		assert.match(html, /Aún no hay conversaciones en este espacio/);
		assert.doesNotMatch(html, /data-testid="(lupa|filtro)-conversaciones"/);
	});

	it("cada fila conserva su menú de acciones", () => {
		assert.equal(pagina().match(/data-testid="conversacion-mas"/g)?.length, LISTA.length);
	});
});

describe("ConversacionesEstudio: lo que antes comprobaba la barra lateral", () => {
	it("pinta el título de la página y la lista anidada, sin barra lateral", () => {
		const html = pagina();
		assert.match(html, /data-testid="conversaciones-pagina"/);
		assert.match(html, /<h1[^>]*>Conversaciones<\/h1>/);
		assert.match(html, /Dominar grafos[\s\S]*Recorridos[\s\S]*Otras conversaciones[\s\S]*Conversación hoy-libre/);
		assert.doesNotMatch(html, /data-sidebar=/);
	});

	it("cada conversación lleva su botón de «más» para el menú (ticket 12)", () => {
		const html = pagina();
		assert.match(html, /aria-label="Más acciones de «Conversación hoy-libre»"/);
		assert.equal(html.match(/data-testid="conversacion-mas"/g)?.length, LISTA.length);
		// El menú solo existe abierto: cerrado no se pinta.
		assert.doesNotMatch(html, /data-testid="menu-conversacion"/);
	});

	it("marca la conversación abierta", () => {
		assert.match(pagina({ ruta: "/chat/ayer-u2" }), /data-active="true"[^>]*data-testid="conversacion"[^>]*data-conversacion="ayer-u2"/);
		assert.doesNotMatch(pagina(), /data-active="true"/);
	});

	it("sin conversaciones en el espacio lo dice; mientras carga, también", () => {
		assert.match(pagina({ conversaciones: [] }), /Aún no hay conversaciones en este espacio/);
		assert.match(pagina({ conversaciones: null }), /Cargando…/);
	});

	it("enseña el error de la última operación", () => {
		assert.match(pagina({ error: "No se pudo cambiar la conversación." }), /role="alert"[^>]*>No se pudo cambiar la conversación\./);
	});

	it("con las marcas del núcleo, separa Activas, Fijadas y Archivadas, y el resto sigue en el árbol", () => {
		const meta = (id: string) => ({
			estado: id === "hoy-libre" ? "trabajando" as const : "terminada" as const,
			fijada: id === "ayer-u2", archivada: id === "viejo-fuera", bifurcadaDe: null,
		});
		const html = pagina({ meta });
		assert.match(html, /data-testid="conversaciones-activas"[\s\S]*Conversación hoy-libre/);
		assert.match(html, /data-testid="conversaciones-fijadas"[\s\S]*Ayer, 10:00/);
		assert.match(html, /data-testid="conversaciones-archivadas"[\s\S]*Archivadas \(1\)/);
		assert.match(html, /data-estado="trabajando"/);
		// Las que salen arriba o abajo no se repiten en el árbol.
		assert.equal(html.match(/data-conversacion="ayer-u2"/g)?.length, 1);
		assert.doesNotMatch(html, /data-pliegue="u:p1\/u2"/);
	});

	it("en Fijadas, cada fila muestra debajo su ruta «Plan › Unidad» y su fecha", () => {
		const meta = (id: string) => ({ estado: "terminada" as const, fijada: id === "ayer-u2" || id === "hoy-libre", archivada: false, bifurcadaDe: null });
		const html = pagina({ meta });
		assert.equal(textoFila(html, "ayer-u2"), "|Ayer, 10:00|Dominar grafos › Caminos mínimos|");
		// Libre: título y fecha, sin ruta.
		assert.equal(textoFila(html, "hoy-libre"), "|Conversación hoy-libre|Hoy, 10:00|");
	});
});
