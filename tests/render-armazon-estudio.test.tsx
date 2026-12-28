/**
 * El armazón de estudio pintado (ticket 01): barra lateral e inicio son
 * piezas puras (datos dentro, marcado fuera), así que el render estático
 * fija qué secciones aparecen y que el grafo y el conmutador de práctica
 * del núcleo ya no están. Mismo arreglo de JSX clásico que render-sidebar.
 */
import React from "react";
(globalThis as Record<string, unknown>).React = React;

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { SidebarProvider } from "../components/ui/sidebar.tsx";
import { BarraLateralEstudio, MAXIMO_TEMAS_ARBOL, RUTA_PROGRESO, temasDelArbol, type DatosBarraLateral } from "../components/estudio/barra-lateral.tsx";
import { RUTA_CONOCIMIENTO } from "../components/estudio/conocimiento-ruta.ts";
import { RUTA_NUEVA_CONVERSACION } from "../components/estudio/conversaciones.ts";
import { contarNuevas } from "../components/estudio/recomendacion-vigente.ts";
import { pendiente as pendienteDe } from "../components/estudio/avisos-barra.ts";
import { planesDesplegados, recordarPlanesDesplegados, recordarPlegadas, seccionesPlegadas } from "../components/estudio/secciones.ts";
import { InicioEstudio } from "../components/estudio/inicio.tsx";
import { ActivitySection } from "../components/activity-dock.tsx";
import type { ElementoPlan, LecturaInicio, LecturaPlanes } from "../components/estudio/tipos.ts";

const AHORA = new Date("2026-11-12T18:00:00");
const nada = () => {};
const acciones = {
	elegirEspacio: nada, crearEspacio: nada, renombrarEspacio: nada, archivarEspacio: nada, recuperarEspacio: nada, traerSinEspacio: nada,
	abrirAjustes: nada, navegar: nada, abrirPaleta: nada, alternarSeccion: nada, alternarPlan: nada,
};
const ciclo = { orientar: "hecho", exponer: "pendiente", reconstruir: "vacio", mantener: "vacio" } as const;
/** Un tema de un plan; con `unidad`, ya trabajado en esa unidad. */
const tema = (id: string, titulo: string, unidad: string | null = null): ElementoPlan =>
	({ id: `e-${id}`, tipo: "tema", titulo, hecho: false, fecha: null, unidad: unidad ? { id: unidad, titulo, estado: "activa", ciclo } : null });
const PLANES: LecturaPlanes = {
	planes: [
		{ id: "p1", revision: 2, objetivo: "Dominar grafos", estado: "activo", origen: "manual", hechos: 1, total: 8, cambios: [], elementos: [
			tema("1", "Recorridos", "u1"), tema("2", "Caminos mínimos", "u2"), tema("3", "Árboles", "u3"), tema("4", "Flujos"),
			tema("5", "Emparejamientos", "u5"), tema("6", "Planaridad", "u6"),
			{ id: "t1", tipo: "tarea", titulo: "Leer el Cormen", hecho: true, fecha: null, unidad: null },
			{ id: "h1", tipo: "hito", titulo: "Parcial", hecho: false, fecha: "2027-01-20", unidad: null },
		] },
		{ id: "p2", revision: 1, objetivo: "Probabilidad", estado: "propuesto", origen: "tutor", hechos: 0, total: 1, cambios: [], elementos: [tema("k1", "Kolmogórov")] },
	],
	sinPlan: [{ id: "u9", titulo: "Flujo máximo", propuesta: true, ciclo }],
};

function barra(datos: Partial<DatosBarraLateral> = {}, abierta = true) {
	return renderToStaticMarkup(
		<SidebarProvider open={abierta} onOpenChange={nada}>
			<BarraLateralEstudio
				espacios={{ areas: [
					{ id: "a1", name: "Grafos", archived: false },
					{ id: "a2", name: "Viejo", archived: true },
				], activeAreaId: "a1" }}
				planes={PLANES}
				ruta="/"
				acciones={acciones}
				{...datos}
			/>
		</SidebarProvider>,
	);
}

/** La etiqueta de apertura del botón con ese data-testid. */
const boton = (html: string, testid: string) => html.match(new RegExp(`<button[^>]*data-testid="${testid}"[^>]*>`))?.[0] ?? "";
/** El botón con ese texto está marcado como activo. */
const activo = (html: string, texto: string) => new RegExp(`data-active="true"[^>]*>(?:(?!<\\/button>)[\\s\\S])*${texto}`).test(html);

describe("BarraLateralEstudio", () => {
	it("la cabecera lleva el espacio activo como menú, con su inicial y su nombre, y ya no la campana de «Por decidir»", () => {
		const html = barra();
		assert.match(html, /<button[^>]*data-testid="menu-espacio"[^>]*>[\s\S]*?>G<\/span><span[^>]*>Grafos<\/span><svg[^>]*lucide-chevron-down/);
		assert.match(boton(html, "menu-espacio"), /\btext-base\b/);
		assert.match(boton(html, "menu-espacio"), /font-semibold/);
		assert.doesNotMatch(html, /data-testid="campana"/, "la campana se fundió con las Recomendaciones en «Pendiente»");
		// La inicial va en un cuadrado redondeado de 32 px.
		assert.match(html, /size-8[^"]*rounded-\[10px\][^"]*bg-primary[^"]*text-primary-foreground[^"]*">G</);
	});

	it("con «Todos» activo lo dice en la cabecera, y mientras cargan los espacios, «Estudio»", () => {
		assert.match(barra({ espacios: { areas: [{ id: "a1", name: "Grafos", archived: false }], activeAreaId: null } }), /Todos los espacios/);
		assert.match(barra({ espacios: null }), />Estudio</);
	});

	it("lleva botón de plegar junto al espacio (también ⌘B o el asa del borde), y plegada sigue a iconos", () => {
		assert.match(barra(), /data-testid="menu-espacio"[\s\S]*?data-sidebar="trigger"[^>]*aria-label="Plegar o desplegar la barra lateral"|data-testid="menu-espacio"[\s\S]*?aria-label="Plegar o desplegar la barra lateral"[^>]*data-sidebar="trigger"/);
		assert.match(barra({}, false), /data-collapsible="icon"/);
	});

	it("el buscador abre la paleta: lupa, «Buscar...» y el atajo, con borde y radio de 10 px", () => {
		const html = barra({ atajoPaleta: "Ctrl+K" });
		const b = boton(html, "abrir-paleta");
		assert.match(b, /rounded-\[10px\]/);
		assert.match(b, /border/);
		assert.match(html, /data-testid="abrir-paleta"[^>]*>[\s\S]*?lucide-search[\s\S]*?>Buscar\.\.\.<\/span><kbd[^>]*>Ctrl\+K<\/kbd>/);
		assert.match(barra({ atajoPaleta: "⌘K" }), /<kbd[^>]*>⌘K<\/kbd>/);
	});

	it("«Nueva conversación» es la primera acción, antes del buscador, y lleva a la conversación vacía", () => {
		const html = barra();
		const b = boton(html, "nueva-conversacion");
		assert.match(b, /aria-label="Nueva conversación"/);
		assert.match(html, /data-testid="nueva-conversacion"[^>]*>(?:(?!<\/button>)[\s\S])*lucide-square-pen[\s\S]*?>Nueva conversación<\/span>/);
		assert.ok(html.indexOf('data-testid="nueva-conversacion"') < html.indexOf('data-testid="abrir-paleta"'), "antes del buscador");
		assert.ok(html.indexOf('data-testid="nueva-conversacion"') < html.indexOf('data-testid="inicio"'), "antes de la navegación");
		assert.equal(RUTA_NUEVA_CONVERSACION, "/chat/new", "la conversación vacía: no se crea ninguna hasta enviar el primer mensaje");
	});

	it("la navegación diaria va en orden: Inicio, Planes con su árbol, Biblioteca y Cuadernos; después Recientes, Más y, abajo, Ajustes", () => {
		const html = barra({
			recientes: { filas: [{ id: "c1", titulo: "Dudas de Dijkstra", espera: false }], hayMas: false },
			conProgreso: true, conConocimiento: true, favoritos: [{ tipo: "plan", id: "p1", titulo: "Dominar grafos" }],
		});
		const orden = [
			'data-testid="inicio"', 'data-testid="planes"', 'data-testid="arbol-planes"', 'data-testid="biblioteca"', 'data-testid="cuadernos"',
			'data-testid="recientes"', 'data-testid="mas"', 'data-testid="progreso"', 'data-testid="conocimiento"', 'data-seccion="favoritos"', 'data-testid="settings-entry"',
		].map(m => html.indexOf(m));
		assert.ok(orden.every(n => n > 0), "todas las entradas están");
		assert.deepEqual(orden, [...orden].sort((a, b) => a - b), "orden de la barra");
		for (const [testid, icono] of [["inicio", "house"], ["planes", "layers"], ["biblioteca", "library-big"], ["cuadernos", "notebook"], ["conocimiento", "network"], ["progreso", "chart-line"], ["settings-entry", "settings"]]) {
			assert.match(html, new RegExp(`data-testid="${testid}"[^>]*>(?:(?!</button>)[\\s\\S])*?lucide-${icono}`), testid);
		}
		assert.doesNotMatch(html, /lucide-calendar/, "Cuadernos ya no lleva el icono de calendario (el de la fecha)");
		assert.doesNotMatch(html, /data-testid="conversaciones-nav"|>Conversaciones<|data-seccion="plan"|data-seccion="conversaciones"|data-seccion="materiales"|>Materiales</);
		const pie = html.slice(html.indexOf('data-slot="sidebar-footer"'));
		assert.doesNotMatch(pie, /Progreso/);
		assert.match(pie, /Ajustes/);
	});

	it("las filas de navegación son las de la referencia (32 px, texto de 14 px, iconos de 16 px) y el activo, un fondo gris redondeado", () => {
		const html = barra({ conProgreso: true, conConocimiento: true });
		for (const testid of ["inicio", "planes", "biblioteca", "cuadernos", "conocimiento", "progreso", "settings-entry"]) {
			const b = boton(html, testid);
			assert.match(b, /\bh-8\b/, testid);
			assert.match(b, /\btext-base\b/, testid);
			assert.match(b, /\[&amp;&gt;svg\]:size-4\b/, testid);
			assert.match(b, /\brounded-md\b/, testid);
			assert.match(b, /data-\[active=true\]:bg-foreground\/\[0\.06\]/, testid);
		}
	});

	it("«Recientes»: las últimas conversaciones en texto de 14 px, sin icono por fila, con «Ver más» si hay más; sin ninguna, no se pinta", () => {
		assert.doesNotMatch(barra(), /data-testid="recientes"|>Recientes</);
		const filas = [{ id: "c1", titulo: "Dudas de Dijkstra", espera: false }, { id: "c2", titulo: "Planaridad", espera: true }];
		const html = barra({ recientes: { filas, hayMas: false }, ruta: "/chat/c2" });
		const grupo = html.match(/<div[^>]*data-testid="recientes"[\s\S]*?<\/ul>/)?.[0] ?? "";
		assert.match(grupo, /<p[^>]*>Recientes<\/p>/);
		assert.deepEqual([...grupo.matchAll(/data-reciente="([^"]+)"/g)].map(m => m[1]), ["c1", "c2"]);
		assert.match(grupo, /Dudas de Dijkstra/);
		assert.doesNotMatch(grupo, /<svg/, "sin icono por fila");
		assert.match(grupo, /data-reciente="c1"[\s\S]*?\btext-base\b/);
		assert.match(grupo, /data-reciente="c2"[\s\S]*?data-active="true"/, "la conversación abierta se marca");
		assert.equal((grupo.match(/data-testid="reciente-espera"/g) ?? []).length, 1, "solo la que espera lleva punto");
		assert.match(grupo, /data-reciente="c2"[\s\S]*?data-testid="reciente-espera"[\s\S]*?espera tu respuesta/);
		assert.doesNotMatch(html, /Ver más/);
		const mas = barra({ recientes: { filas, hayMas: true } });
		assert.match(mas, /data-testid="ver-mas-conversaciones"[^>]*>(?:(?!<\/button>)[\s\S])*Ver más/);
	});

	it("«Más» agrupa Progreso y Conocimiento y solo con contenido; sin ninguno, ni el rótulo; la página abierta no desaparece", () => {
		const vacia = barra();
		assert.doesNotMatch(vacia, /data-testid="mas"|data-testid="progreso"|data-testid="conocimiento"|>Más</);
		const soloProgreso = barra({ conProgreso: true });
		assert.match(soloProgreso, /data-testid="mas"/);
		assert.match(soloProgreso, /data-testid="progreso"/);
		assert.doesNotMatch(soloProgreso, /data-testid="conocimiento"/);
		const soloConocimiento = barra({ conConocimiento: true });
		assert.match(soloConocimiento, /data-testid="conocimiento"/);
		assert.doesNotMatch(soloConocimiento, /data-testid="progreso"/);
		assert.match(barra({ ruta: "/progreso" }), /data-testid="progreso"/);
		assert.match(barra({ ruta: "/conocimiento" }), /data-testid="conocimiento"/);
	});

	it("Inicio avisa con un punto si hay repasos para hoy, y con cero no dice nada", () => {
		const con = barra({ repasosHoy: 2 });
		assert.match(boton(con, "inicio"), /aria-label="Inicio: 2 repasos para hoy"/);
		assert.match(con, /data-testid="inicio-aviso"/);
		assert.match(boton(barra({ repasosHoy: 1 }), "inicio"), /aria-label="Inicio: 1 repaso para hoy"/);
		assert.doesNotMatch(barra({ repasosHoy: 0 }), /inicio-aviso|aria-label="Inicio:/);
	});

	it("ya no lista conversaciones, ni «Por decidir» como fila, ni el «+» de planes, ni las unidades sin plan", () => {
		const html = barra({ pendiente: { visible: true, avisos: 3 } });
		assert.doesNotMatch(html, /data-testid="conversacion"|data-testid="por-decidir"|nuevo-plan-barra|Más acciones de «/);
		assert.doesNotMatch(html, /Unidades sin plan|Flujo máximo/);
	});

	it("la barra no tiene línea del tutor ni su cara: las recomendaciones tienen su propia página", () => {
		assert.doesNotMatch(barra(), /linea-del-tutor|profesor-cara|Recomendación del tutor/);
	});

	it("la actividad en segundo plano solo aparece mientras hay procesos, encima de Ajustes, y se oculta con la barra plegada", () => {
		assert.doesNotMatch(barra(), /data-testid="activity-section"/);
		const feed = { jobs: [], extractions: [{ id: "x1", chatId: "c1", title: "Qué es un grafo", phase: "extracting", startedAt: Date.now() - 5000 }] };
		const html = barra({ actividad: feed });
		const actividad = html.indexOf('data-testid="activity-section"');
		assert.ok(actividad > html.indexOf('data-testid="cuadernos"') && actividad < html.indexOf('data-testid="settings-entry"'), "entre la navegación y Ajustes");
		assert.match(html, /<div class="-mx-5 group-data-\[collapsible=icon\]:hidden"><section data-testid="activity-section"/);
		assert.match(html, /data-testid="activity-blob-extraction"/);
		assert.match(barra({ actividad: feed }, false), /group-data-\[collapsible=icon\]:hidden"><section data-testid="activity-section"/);
	});

	it("la actividad se llena con los procesos en marcha", () => {
		const html = renderToStaticMarkup(
			<ActivitySection feed={{
				jobs: [],
				extractions: [{ id: "x1", chatId: "c1", title: "Qué es un grafo", phase: "extracting", startedAt: Date.now() - 5000 }],
			}} />,
		);
		assert.match(html, /data-testid="activity-blob-extraction"/);
		assert.match(html, /Qué es un grafo/);
	});

	it("no ofrece las puertas del núcleo: ni grafo, ni enseñar ni practicar", () => {
		const html = barra();
		for (const fuera of ["new-session-practice", "Practice", "Teaching", "session-kind-filter", "Graph", "Chains"]) {
			assert.doesNotMatch(html, new RegExp(fuera), fuera);
		}
	});

	it("«Planes» lleva a /planes y se marca ahí; «Inicio», «Progreso» y «Conocimiento» también se marcan en su ruta", () => {
		assert.equal(activo(barra(), "Planes"), false);
		assert.ok(activo(barra({ ruta: "/planes" }), "Planes"));
		assert.ok(activo(barra({ ruta: "/" }), "Inicio"));
		assert.equal(activo(barra({ ruta: "/planes" }), "Inicio"), false);
		assert.equal(RUTA_CONOCIMIENTO, "/conocimiento");
		assert.equal(activo(barra({ conConocimiento: true }), "Conocimiento"), false);
		assert.ok(activo(barra({ ruta: "/conocimiento" }), "Conocimiento"));
		assert.equal(RUTA_PROGRESO, "/progreso");
		assert.equal(activo(barra({ conProgreso: true }), "Progreso"), false);
		assert.ok(activo(barra({ ruta: "/progreso" }), "Progreso"));
	});

	it("lleva a Biblioteca y la marca también con el lector abierto (ticket 05)", () => {
		assert.match(barra(), />Biblioteca</);
		assert.equal(activo(barra(), "Biblioteca"), false);
		for (const ruta of ["/biblioteca", "/biblioteca/d1?unidad=u1"]) assert.ok(activo(barra({ ruta }), "Biblioteca"), ruta);
	});

	it("lleva a Cuadernos y la marca también con un cuaderno abierto (ticket 09)", () => {
		assert.match(barra(), />Cuadernos</);
		assert.equal(activo(barra(), "Cuadernos"), false);
		for (const ruta of ["/cuadernos", "/cuadernos/nb1?nuevo=1"]) assert.ok(activo(barra({ ruta }), "Cuadernos"), ruta);
	});

	it("usa la letra de lectura, el fondo de la barra y un borde derecho fino", () => {
		const html = barra();
		assert.match(html, /font-prose/);
		assert.match(html, /border-r border-sidebar-border/);
		assert.match(html, /data-slot=sidebar-inner\]\]:bg-\[color-mix\(in_oklab,var\(--foreground\)_2\.5%,var\(--background\)\)\]/);
	});
});

describe("BarraLateralEstudio: árbol de planes", () => {
	/** El `li` de un plan del árbol, hasta el siguiente plan o el final del árbol. */
	const plan = (html: string, id: string) => html.match(new RegExp(`<li[^>]*data-plan="${id}"[\\s\\S]*?(?=<li[^>]*data-plan=|</ul></li></ul>|$)`))?.[0] ?? "";

	it("bajo «Planes», cada plan es un subelemento plegable: el primero (el más reciente) desplegado y el resto plegados", () => {
		const html = barra();
		const p1 = plan(html, "p1");
		const p2 = plan(html, "p2");
		assert.match(p1, /aria-expanded="true"/);
		assert.match(p1, /aria-controls="arbol-p1"/);
		assert.match(p2, /aria-expanded="false"/);
		assert.match(p1, /aria-label="Plegar los temas de «Dominar grafos»"/);
		assert.match(p2, /aria-label="Desplegar los temas de «Probabilidad»"/);
		assert.match(p1, /lucide-chevron-down/);
		assert.match(p2, /-rotate-90/);
		assert.doesNotMatch(p2, /Kolmogórov/, "un plan plegado no pinta sus temas");
		assert.match(p2, /italic/, "el plan propuesto va en cursiva");
	});

	it("el plan abre su página al pulsar su título (y se marca ahí); el chevrón es lo que pliega", () => {
		const html = barra({ ruta: "/plan/p1" });
		assert.ok(activo(html, "Dominar grafos"));
		assert.match(plan(html, "p1"), /aria-current="page"/);
		assert.match(plan(html, "p1"), /data-testid="plan-arbol-alternar"/);
	});

	it("muestra los temas en orden con icono de documento de 14 px, no las tareas ni los hitos", () => {
		const p1 = plan(barra(), "p1");
		assert.deepEqual([...p1.matchAll(/data-tema="([^"]+)"/g)].map(m => m[1]), ["e-1", "e-2", "e-3", "e-4"]);
		assert.match(p1, /Recorridos[\s\S]*Caminos mínimos[\s\S]*Árboles[\s\S]*Flujos/);
		assert.doesNotMatch(p1, /Leer el Cormen|Parcial/);
		assert.equal(p1.match(/lucide-file-text/g)?.length, MAXIMO_TEMAS_ARBOL);
		assert.match(p1, /\[&amp;&gt;svg\]:size-3\.5/);
		assert.match(p1, /\bh-8\b/);
	});

	it("con más de cuatro temas, «Ver todo» lleva a la página del plan; con cuatro o menos, no aparece", () => {
		const html = barra();
		assert.match(plan(html, "p1"), /data-testid="ver-todo"[^>]*>(?:(?!<\/button>)[\s\S])*lucide-ellipsis[\s\S]*?>Ver todo</);
		const corto = barra({ planes: { planes: [{ ...PLANES.planes[0]!, elementos: PLANES.planes[0]!.elementos.slice(0, 4) }], sinPlan: [] } });
		assert.doesNotMatch(corto, /Ver todo/);
		assert.equal(temasDelArbol(PLANES.planes[0]!, "/").masTemas, true);
	});

	it("marca la unidad abierta con el fondo gris", () => {
		const html = barra({ ruta: "/unidad/u2" });
		assert.ok(activo(html, "Caminos mínimos"));
		assert.equal(activo(html, "Recorridos"), false);
	});

	it("si la unidad abierta es posterior al cuarto tema, ocupa el último sitio; el plan que la contiene se despliega aunque no sea el primero", () => {
		assert.deepEqual(temasDelArbol(PLANES.planes[0]!, "/unidad/u6").visibles.map(t => t.titulo), ["Recorridos", "Caminos mínimos", "Árboles", "Planaridad"]);
		assert.deepEqual(temasDelArbol(PLANES.planes[0]!, "/unidad/u1").visibles.map(t => t.titulo), ["Recorridos", "Caminos mínimos", "Árboles", "Flujos"]);
		const html = barra({ ruta: "/unidad/k", planes: { planes: [PLANES.planes[1]!, { ...PLANES.planes[0]!, elementos: [tema("k", "Abierto", "k")] }], sinPlan: [] } });
		assert.match(plan(html, "p1"), /aria-expanded="true"/);
	});

	it("un tema sin unidad lleva a la página del plan, donde se trabaja", () => {
		assert.deepEqual(temasDelArbol(PLANES.planes[0]!, "/").visibles.map(t => t.unidad?.id ?? null), ["u1", "u2", "u3", null]);
	});

	it("lo que quien estudia desplegó o plegó a mano manda sobre el valor por defecto", () => {
		const html = barra({ desplegados: { p1: false, p2: true } });
		assert.match(plan(html, "p1"), /aria-expanded="false"/);
		assert.match(plan(html, "p2"), /aria-expanded="true"/);
		assert.match(plan(html, "p2"), /Kolmogórov/);
	});

	it("un plan sin temas no pinta nada dentro, ni «Sin temas todavía.»", () => {
		const html = barra({ planes: { planes: [{ ...PLANES.planes[0]!, elementos: [] }], sinPlan: [] } });
		assert.doesNotMatch(html, /Sin temas todavía/);
		assert.doesNotMatch(plan(html, "p1"), /data-tema=/);
	});

	it("sin planes, o mientras se leen, no hay árbol ni texto de vacío", () => {
		assert.doesNotMatch(barra({ planes: { planes: [], sinPlan: [] } }), /data-testid="arbol-planes"|data-testid="sin-planes"|Aún no hay planes/);
		assert.doesNotMatch(barra({ planes: null }), /data-testid="arbol-planes"|data-testid="sin-planes"/);
	});

	it("plegada la barra a iconos, el árbol no se ve y quedan los iconos con su etiqueta oculta", () => {
		const html = barra({}, false);
		assert.match(html, /<ul[^>]*data-testid="arbol-planes"[^>]*group-data-\[collapsible=icon\]:hidden|<ul[^>]*group-data-\[collapsible=icon\]:hidden[^>]*data-testid="arbol-planes"/);
		assert.match(html, /data-testid="inicio"[^>]*>(?:(?!<\/button>)[\s\S])*<span class="truncate group-data-\[collapsible=icon\]:hidden">Inicio<\/span>/);
		assert.match(boton(html, "inicio"), /group-data-\[collapsible=icon\]:justify-center/);
	});
});

describe("BarraLateralEstudio: Favoritos", () => {
	const seccion = (html: string) => html.match(/<div[^>]*data-elementos="favoritos"[\s\S]*?<\/div>/)?.[0] ?? "";
	const cabecera = (html: string) => html.match(/<button[^>]*data-seccion="favoritos"[^>]*>[\s\S]*?<\/button>/)?.[0] ?? "";
	const FAVORITOS = [
		{ tipo: "plan", id: "p1", titulo: "Dominar grafos" },
		{ tipo: "cuaderno", id: "nb1", titulo: "Tesis – WP1" },
		{ tipo: "documento", id: "d1", titulo: "Cormen, cap. 22" },
	] as const;

	it("va tras la navegación, bajo un filete fino, con la etiqueta gris de 14 px y su chevrón arriba si está desplegada", () => {
		const html = barra({ favoritos: FAVORITOS });
		const grupo = html.match(/<div[^>]*data-testid="favoritos"[^>]*>/)?.[0] ?? "";
		assert.match(grupo, /border-t border-sidebar-border/);
		const c = cabecera(html);
		assert.match(c, /type="button"/);
		assert.match(c, /aria-expanded="true"/);
		assert.match(c, /aria-controls="seccion-favoritos"/);
		assert.match(c, /\btext-base\b/);
		assert.match(c, /\btext-muted-foreground\b/);
		assert.doesNotMatch(c, /font-bold|font-medium|font-semibold/);
		assert.match(c, />Favoritos<svg[^>]*lucide-chevron-up/);
	});

	it("sin favoritos no se pinta la sección: ni cabecera ni la línea que decía cómo marcarlos", () => {
		const html = barra();
		assert.doesNotMatch(html, /data-testid="favoritos"|data-seccion="favoritos"|Favoritos|Marca planes con la estrella/);
	});

	it("cada favorito, con su icono: estrella para los planes, documento para documentos y cuadernos", () => {
		const html = barra({ favoritos: FAVORITOS });
		assert.deepEqual([...html.matchAll(/data-favorito="([^"]+)"/g)].map(m => m[1]), ["plan:p1", "cuaderno:nb1", "documento:d1"]);
		assert.match(html, /data-favorito="plan:p1"[\s\S]*?lucide-star[\s\S]*?Dominar grafos/);
		assert.match(html, /data-favorito="cuaderno:nb1"[\s\S]*?lucide-file-text[\s\S]*?Tesis – WP1/);
		assert.match(html, /data-favorito="documento:d1"[\s\S]*?lucide-file-text[\s\S]*?Cormen, cap\. 22/);
		assert.doesNotMatch(html, /Marca planes con la estrella/);
	});

	it("marca el favorito de la página abierta", () => {
		assert.match(barra({ favoritos: FAVORITOS, ruta: "/plan/p1" }), /data-favorito="plan:p1"[\s\S]*?data-active="true"/);
		assert.match(barra({ favoritos: FAVORITOS, ruta: "/cuadernos/nb1" }), /data-favorito="cuaderno:nb1"[\s\S]*?data-active="true"/);
		assert.match(barra({ favoritos: FAVORITOS, ruta: "/biblioteca/d1" }), /data-favorito="documento:d1"[\s\S]*?data-active="true"/);
	});

	it("plegada la sección, oculta sus elementos, lo dice en aria-expanded y cambia el chevrón", () => {
		const html = barra({ favoritos: FAVORITOS, plegadas: ["favoritos"] });
		assert.match(cabecera(html), /aria-expanded="false"/);
		assert.match(cabecera(html), /lucide-chevron-down/);
		assert.match(html, /<div id="seccion-favoritos"[^>]*class="[^"]*(?<![:\w-])hidden\b/);
	});

	it("plegada la barra a iconos, no hay cabecera y los favoritos siguen a la vista con su tooltip", () => {
		const html = barra({ favoritos: FAVORITOS, plegadas: ["favoritos"] }, false);
		assert.match(cabecera(html), /group-data-\[collapsible=icon\]:hidden/);
		assert.match(html, /<div id="seccion-favoritos"[^>]*class="[^"]*group-data-\[collapsible=icon\]:block/);
		assert.match(html, /Dominar grafos/);
	});
});

describe("BarraLateralEstudio: «Pendiente» (D5: Por decidir y Recomendaciones, fundidas)", () => {
	it("con algo que espera, lleva el total en una insignia de acento y lo dice en su etiqueta", () => {
		const html = barra({ pendiente: { visible: true, avisos: 3 } });
		assert.match(boton(html, "pendiente"), /aria-label="Pendiente: 3 cosas esperan tu decisión"/);
		assert.match(html, /data-testid="pendiente-aviso"[^>]*>3</);
		assert.match(html, /data-testid="pendiente-aviso"[^>]*class="[^"]*bg-primary[^"]*text-primary-foreground|class="[^"]*bg-primary[^"]*text-primary-foreground[^"]*"[^>]*data-testid="pendiente-aviso"/);
		assert.match(html, /data-testid="pendiente"[^>]*>(?:(?!<\/button>)[\s\S])*lucide-bell[\s\S]*?>Pendiente</);
		assert.match(barra({ pendiente: { visible: true, avisos: 1 } }), /aria-label="Pendiente: 1 cosa espera tu decisión"/);
		assert.match(barra({ pendiente: { visible: true, avisos: 12 } }), /data-testid="pendiente-aviso"[^>]*>9\+</);
	});

	it("va entre Inicio y Planes, y lleva a la página de Pendiente, que se marca activa en su ruta", () => {
		const html = barra({ pendiente: { visible: true, avisos: 1 } });
		assert.ok(html.indexOf('data-testid="inicio"') < html.indexOf('data-testid="pendiente"') && html.indexOf('data-testid="pendiente"') < html.indexOf('data-testid="planes"'));
		assert.ok(activo(barra({ pendiente: { visible: true, avisos: 1 }, ruta: "/recomendaciones" }), "Pendiente"));
		assert.equal(activo(html, "Pendiente"), false);
	});

	it("con recomendaciones ya vistas sigue ahí, pero sin número ni insignia", () => {
		const html = barra({ pendiente: { visible: true, avisos: 0 } });
		assert.match(html, /data-testid="pendiente"/);
		assert.doesNotMatch(html, /pendiente-aviso|aria-label="Pendiente:/);
	});

	it("sin nada pendiente, la entrada no existe: ni campana ni «Recomendaciones» permanentes", () => {
		for (const html of [barra(), barra({ pendiente: { visible: false, avisos: 0 } })]) {
			assert.doesNotMatch(html, /data-testid="pendiente"|data-testid="recomendaciones"|data-testid="campana"|>Pendiente<|>Recomendaciones<|lucide-lightbulb|lucide-bell/);
		}
	});

	it("plegada la barra a iconos, el aviso sigue a la vista", () => {
		assert.match(barra({ pendiente: { visible: true, avisos: 2 } }, false), /data-testid="pendiente-aviso"/);
	});
});

describe("secciones plegadas recordadas entre sesiones (ticket 01 de la segunda ronda)", () => {
	/** El almacenamiento del navegador, la frontera externa: un mapa en memoria o uno que falla. */
	function conAlmacen<T>(almacen: Pick<Storage, "getItem" | "setItem">, cuerpo: () => T): T {
		const previo = Object.getOwnPropertyDescriptor(globalThis, "window");
		Object.defineProperty(globalThis, "window", { value: { localStorage: almacen }, configurable: true, writable: true });
		try { return cuerpo(); } finally {
			if (previo) Object.defineProperty(globalThis, "window", previo); else Reflect.deleteProperty(globalThis, "window");
		}
	}
	const enMemoria = () => {
		const m = new Map<string, string>();
		return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
	};

	it("sin nada guardado, todas desplegadas", () => {
		assert.deepEqual(conAlmacen(enMemoria(), seccionesPlegadas), []);
	});

	it("lo que se recuerda se lee al volver", () => {
		const almacen = enMemoria();
		conAlmacen(almacen, () => recordarPlegadas(["favoritos"]));
		assert.deepEqual(conAlmacen(almacen, seccionesPlegadas), ["favoritos"]);
		conAlmacen(almacen, () => recordarPlegadas([]));
		assert.deepEqual(conAlmacen(almacen, seccionesPlegadas), []);
	});

	it("ignora lo guardado que no son secciones, también las que ya no lo son (planes, conversaciones, materiales)", () => {
		const casos: [string, string[]][] = [["no es json", []], ['{"favoritos":true}', []], ['["favoritos","grafo",3]', ["favoritos"]], ['["materiales","conversaciones","plan"]', []]];
		for (const [guardado, esperado] of casos) {
			const almacen = enMemoria();
			almacen.setItem("estudio:barra:plegadas", guardado);
			assert.deepEqual(conAlmacen(almacen, seccionesPlegadas), esperado, guardado);
		}
	});

	it("los planes del árbol, desplegados o plegados a mano, se recuerdan; lo roto o ausente, sin decisiones", () => {
		const almacen = enMemoria();
		assert.deepEqual(conAlmacen(almacen, planesDesplegados), {});
		conAlmacen(almacen, () => recordarPlanesDesplegados({ p1: false, p2: true }));
		assert.deepEqual(conAlmacen(almacen, planesDesplegados), { p1: false, p2: true });
		for (const roto of ["no es json", "[true]", '{"p1":"si","p2":true}']) {
			almacen.setItem("estudio:barra:planes", roto);
			assert.deepEqual(conAlmacen(almacen, planesDesplegados), roto.includes("p2") ? { p2: true } : {}, roto);
		}
	});

	it("sin almacenamiento disponible, no recuerda pero no falla", () => {
		const roto = { getItem: () => { throw new Error("bloqueado"); }, setItem: () => { throw new Error("bloqueado"); } };
		assert.deepEqual(conAlmacen(roto, seccionesPlegadas), []);
		assert.doesNotThrow(() => conAlmacen(roto, () => recordarPlegadas(["favoritos"])));
		assert.deepEqual(conAlmacen(roto, planesDesplegados), {});
		assert.doesNotThrow(() => conAlmacen(roto, () => recordarPlanesDesplegados({ p1: true })));
	});
});

describe("InicioEstudio", () => {
	const accionesInicio = {
		enviar: nada, paso: nada, repasar: nada, retomar: nada, abrirUnidad: nada, crearPlan: nada,
		ponerAPrueba: nada, anadirMaterial: nada, abrirVolcado: nada, preguntarTutor: nada,
	};
	const VACIA: LecturaInicio = { paso: null, pasos: [], repasos: [], proximos: [], abierto: null };
	const COMPLETA: LecturaInicio = {
		paso: { unitId: "u2", titulo: "Árboles de expansión", tipo: "volcado", accion: "Escribe lo que ya sabes", motivo: "Sin volcado inicial no podrás ver después qué cambió.", boton: "Escribir volcado" },
		pasos: [{ unitId: "u3", titulo: "Caminos mínimos", tipo: "reconstruir", accion: "Reconstruye sin mirar", motivo: "Capturaste 5 notas.", boton: "Empezar reconstrucción" }],
		repasos: [
			{ unitId: "u4", titulo: "Flujo máximo", tarea: "libre", intentoId: "a1", fecha: null },
			{ unitId: "u1", titulo: "Recorridos BFS y DFS", tarea: "guiada", intentoId: null, fecha: "2026-11-10" },
		],
		proximos: [{ dia: "2026-11-13", unidades: [{ unitId: "u5", titulo: "Coloreado", tarea: "libre" }] }, { dia: "2026-11-16", unidades: [{ unitId: "u6", titulo: "Emparejamientos", tarea: "aplicada" }] }],
		abierto: { chatId: "c1", titulo: "Dudas de Dijkstra", fecha: "2026-11-12T10:00:00.000Z", abierto: ["¿Por qué falla con pesos negativos?"], siguiente: "Probar Bellman-Ford" },
	};
	const RITMO = { hoy: "2026-11-12", diasEstudiados: 4, racha: 2, repasos: { total: 2, aTiempo: 1 }, intentosPorSemana: [1, 0, 2, 3], tendencia: "sube" as const, actividad: [] };
	const inicio = (props: Partial<React.ComponentProps<typeof InicioEstudio>> = {}) =>
		renderToStaticMarkup(<InicioEstudio espacio="Grafos" lectura={COMPLETA} ocupado={false} error={null} acciones={accionesInicio} {...props} />);

	it("cabecera con la pregunta en la letra de títulos y sugerencias, sin cuadro de mensaje ni acciones rápidas", () => {
		const html = inicio();
		assert.match(html, /<h1[^>]*font-title[^>]*>¿Qué quieres aprender hoy\?<\/h1>/);
		assert.doesNotMatch(html, /<textarea|Empezar conversación|Acciones rápidas|data-ficha="(tutor|material|nota|practicar|prueba)"/);
		assert.match(html, /data-sugerencia="tutor"[^>]*>.*Preguntar una duda al tutor<\/button>/);
	});

	it("no pinta la bandeja «Pendiente» sin datos: va en la barra lateral", () => {
		for (const html of [inicio(), inicio({ lectura: VACIA })]) {
			assert.doesNotMatch(html, /Por decidir|Pendiente|Nada pendiente de tu decisión/);
			assert.doesNotMatch(html, />(Confirmar|Descartar|Aplicar|Rechazar)</);
		}
	});

	it("sin planes, «Crear plan» sin formulario fijo; con planes, otro se crea desde la barra", () => {
		const html = inicio({ lectura: VACIA, sinPlanes: true });
		assert.match(html, /<button[^>]*data-ficha="crear-plan"[^>]*>.*Crear plan.*<\/button>/);
		assert.doesNotMatch(html, /nuevo-plan/, "el campo del objetivo solo aparece al pulsar la ficha");
		assert.doesNotMatch(inicio(), /data-ficha="crear-plan"/);
	});

	it("enseña el error cuando lo hay", () => {
		assert.match(inicio({ error: "No se pudo" }), /role="alert"[^>]*>No se pudo</);
	});

	it("no muestra el grafo, sus cadenas, su coste, la importación de notas ni el conmutador", () => {
		const html = inicio();
		for (const fuera of ["home-mode-switch", "home-mode-practice", "open-chain-table", "knowledge-summary", "Import", "Chains", "graph"]) {
			assert.doesNotMatch(html, new RegExp(fuera), fuera);
		}
	});
});

describe("Recomendaciones en la barra", () => {
	it("ya no hay entrada «Recomendaciones»: viven en «Pendiente», que las cuenta junto a las decisiones", () => {
		const html = barra({ pendiente: pendienteDe({ porDecidir: 1, recomendaciones: [{ mostradaEn: null }, { mostradaEn: null }] }) });
		assert.doesNotMatch(html, /data-testid="recomendaciones"|>Recomendaciones</);
		assert.match(html, /aria-label="Pendiente: 3 cosas esperan tu decisión"/);
	});

	it("contarNuevas: null y lista vacía dan 0; cuenta las que no se han mostrado", () => {
		assert.equal(contarNuevas(null), 0);
		assert.equal(contarNuevas([]), 0);
		assert.equal(contarNuevas([{ mostradaEn: null }, { mostradaEn: "2026-11-30T10:00:00.000Z" }, { mostradaEn: null }]), 2);
	});
});
