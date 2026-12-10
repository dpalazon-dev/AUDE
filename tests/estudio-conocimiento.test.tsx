/**
 * Vista «Conocimiento»: la traducción pura de la lectura `kb-grafo` a datos del lienzo y el estado vacío.
 */
import React from "react";
(globalThis as Record<string, unknown>).React = React;

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { aCanvas, coincide, detalleDe, disponer, entradaDe, filtrarNodos, textBandsPorDefecto, textoEtapa, ConocimientoEstudio, DependientesLista, FormularioEdicion, PanelArea, PanelNodo } from "../components/estudio/conocimiento.tsx";
import { RUTA_CONOCIMIENTO } from "../components/estudio/conocimiento-ruta.ts";
import type { AreaLectura, DetalleNodo, LecturaGrafo, LecturaPlanes, NodoGrafo, Peldano, PruebaGrafo } from "../components/estudio/tipos.ts";

const COLORES = { node: "#111111", edge: "#222222", label: "#333333", hoverText: "#444444", clusterLightness: { ring: 42, label: 30 } };
const nodo = (id: string, peldano: Peldano = "capturado", extra: Partial<NodoGrafo> = {}): NodoGrafo =>
	({ id, tipo: "hecho", titulo: `Título ${id}`, texto: `Texto ${id}`, citas: [], anteriores: [], apoyaEn: [], discutidoPor: [], discutidoAntes: [], peldano, unidades: [], cuadernoId: null, ...extra });
const cero = { capturado: 0, producido: 0, consolidado: 0 };
const area = (id: string, miembros: string[], profundidad: number, hijas: AreaLectura[] = [], unidades: AreaLectura["unidades"] = []): AreaLectura =>
	({ id, nombre: `Área ${id}`, profundidad, miembros, hijas, recuento: cero, unidades });
const SIN_RED = { leerDetalle: async () => null, navegar: () => {} };
const POS = new Map([["a", { x: 0, y: 0 }], ["b", { x: 10, y: 5 }]]);

describe("aCanvas", () => {
	it("aplana la jerarquía: un área con una hija da dos regiones con su profundidad", () => {
		const lectura: LecturaGrafo = {
			nodos: [nodo("a"), nodo("b")], aristas: [],
			areas: [area("raiz", ["a", "b"], 0, [area("hija", ["b"], 1, [], [{ unidadId: "u1", titulo: "U", registrosAqui: 1, etapa: { kind: "nueva", label: "Sin practicar", days: null }, pruebasSinRegistro: 1 }])]), area("otra", ["a"], 0, [], [{ unidadId: "u2", titulo: "V", registrosAqui: 1, etapa: { kind: "nueva", label: "Sin practicar", days: null }, pruebasSinRegistro: 0 }])],
		};
		const datos = aCanvas(lectura, POS, COLORES, "sans");
		assert.deepEqual(datos.clusters.map(c => [c.id, c.depth, c.label, c.members, c.dashed]), [
			["raiz", 0, "Área raiz", ["a", "b"], false],
			["hija", 1, "Área hija", ["b"], true],
			["otra", 0, "Área otra", ["a"], false],
		]);
	});

	it("marca por peldaño: capturado contorno, producido relleno suave, consolidado relleno completo", () => {
		const lectura: LecturaGrafo = {
			nodos: [nodo("a", "capturado"), nodo("b", "producido"), nodo("c", "consolidado")], aristas: [], areas: [],
		};
		const datos = aCanvas(lectura, new Map(), COLORES, "sans");
		assert.deepEqual(datos.nodes.map(n => n.mark), ["outline", "light", "solid"]);
	});

	it("el nodo lleva título, detalle y posición; las aristas solo entre nodos presentes", () => {
		const lectura: LecturaGrafo = {
			nodos: [nodo("a"), nodo("b")],
			aristas: [{ desde: "a", hacia: "b", campo: "basada_en" }, { desde: "a", hacia: "fuera", campo: "afecta_a" }],
			areas: [],
		};
		const datos = aCanvas(lectura, POS, COLORES, "sans");
		assert.deepEqual(datos.nodes[1], { id: "b", x: 10, y: 5, label: "Título b", detail: "hecho\nTexto b", mark: "outline" });
		assert.deepEqual(datos.edges, [{ from: "a", to: "b" }]);
		assert.equal(datos.fontFamily, "sans");
	});
});

describe("detalleDe", () => {
	it("empieza por el tipo en minúscula, un salto de línea y el texto", () => {
		assert.equal(detalleDe({ tipo: "sintesis", texto: "Una afirmación." }), "síntesis\nUna afirmación.");
		assert.ok(!detalleDe({ tipo: "hecho", texto: "x" }).includes("·"));
	});
	it("recorta el texto largo en una palabra entera y con puntos suspensivos", () => {
		const d = detalleDe({ tipo: "pregunta", texto: "palabra ".repeat(60) });
		const [tipo, texto] = d.split("\n");
		assert.equal(tipo, "pregunta");
		assert.ok(texto!.endsWith("palabra…") && texto!.length <= 111);
	});
	it("junta los saltos de línea del texto", () => {
		assert.equal(detalleDe({ tipo: "entidad", texto: "a\n\nb" }), "entidad\na b");
	});
});

describe("textBandsPorDefecto", () => {
	it("tiene una banda por profundidad de área más título y detalle, descendentes", () => {
		for (const profundidades of [1, 2, 3]) {
			const b = textBandsPorDefecto(profundidades);
			assert.equal(b.length, profundidades + 2);
			assert.deepEqual(b, [...b].sort((x, y) => y - x));
			assert.equal(new Set(b).size, b.length);
		}
	});
});

describe("coincide", () => {
	it("busca en título y texto sin distinguir mayúsculas ni acentos", () => {
		const n = nodo("a", "capturado", { titulo: "Árboles de expansión", texto: "Conexión mínima" });
		assert.ok(coincide(n, "arboles"));
		assert.ok(coincide(n, "CONEXION"));
		assert.ok(coincide(n, "  "));
		assert.ok(!coincide(n, "flujo"));
	});
});

describe("ConocimientoEstudio", () => {
	it("vacío: dice que no hay conocimiento y no pinta lienzo", () => {
		const html = renderToStaticMarkup(<ConocimientoEstudio lectura={{ nodos: [], aristas: [], areas: [] }} {...SIN_RED} />);
		assert.ok(html.includes("Aún no hay conocimiento en tu base"));
		assert.ok(!html.includes("<canvas"));
	});

	it("con nodos pinta el lienzo y los filtros", () => {
		const html = renderToStaticMarkup(<ConocimientoEstudio lectura={{ nodos: [nodo("a")], aristas: [], areas: [] }} {...SIN_RED} />);
		assert.ok(html.includes("<canvas"));
		assert.ok(html.includes("Buscar"));
		assert.ok(html.includes("Evidencia"));
		assert.ok(!html.includes("Aún no hay conocimiento"));
	});

	it("la ruta es /conocimiento", () => {
		assert.equal(RUTA_CONOCIMIENTO, "/conocimiento");
	});
});

const prueba = (extra: Partial<PruebaGrafo> = {}): PruebaGrafo => ({
	fecha: "2026-11-12T10:00:00.000Z", tipo: "intento", attemptId: "A1", unidadId: "U1", nota: 3, notaModelo: 3, pista: 0, exito: true,
	discrepancia: false, sobreAnterior: false, ...extra,
});
const detalle = (peldano: Peldano, pruebas: PruebaGrafo[], extra: Partial<DetalleNodo> = {}): DetalleNodo => ({
	nodo: { id: "HE-1", tipo: "hecho", titulo: "Un hecho", texto: "Su afirmación.", citas: [], anteriores: [], apoyaEn: [], discutidoPor: [], discutidoAntes: [] },
	anteriores: [], apoyaEn: [], discutidoPor: [], discutidoAntes: [],
	peldano, pruebas, nacimiento: null, unidades: [], cita: null, siguiente: null, ...extra,
});
const panel = (d: DetalleNodo, navegar: (r: string) => void = () => {}) =>
	renderToStaticMarkup(<PanelNodo detalle={d} hoy="2026-12-01" navegar={navegar} cerrar={() => {}} />);

describe("disponer", () => {
	const lectura = (ids: string[]): LecturaGrafo => ({
		nodos: ids.map(i => nodo(i)),
		aristas: ids.slice(1).map((i, k) => ({ desde: ids[k]!, hacia: i, tipo: "relacion" }) as unknown as LecturaGrafo["aristas"][number]),
		areas: [],
	});

	it("un registro nuevo no reordena los nodos que ya estaban", () => {
		const primera = disponer(lectura(["a", "b", "c", "d"]), new Map());
		const segunda = disponer(lectura(["a", "b", "c", "d", "e"]), primera);
		assert.equal(segunda.size, 5);
		for (const id of ["a", "b", "c", "d"]) {
			const antes = primera.get(id)!;
			const despues = segunda.get(id)!;
			const desplazamiento = Math.hypot(antes.x - despues.x, antes.y - despues.y);
			assert.ok(desplazamiento < 1, `${id} se movió ${desplazamiento}`);
		}
	});

	it("sin nodos no hay posiciones", () => {
		assert.equal(disponer({ nodos: [], aristas: [], areas: [] }, new Map()).size, 0);
	});
});

describe("PanelNodo", () => {
	it("el panel enseña el peldaño y las pruebas con fecha", () => {
		const html = panel(detalle("producido", [prueba(), prueba({ fecha: "2026-11-20T10:00:00.000Z", nota: 2, notaModelo: 1, pista: 1 })]));
		assert.ok(html.includes("Producido"));
		assert.ok(html.includes("repetirlo sin pistas pasados al menos dos días"));
		assert.ok(html.includes("12/11/2026") && html.includes("20/11/2026"));
		assert.ok(html.includes("Tu nota 3") && html.includes("modelo 3"));
		assert.ok(html.includes("Tu nota 2") && html.includes("modelo 1"));
		assert.ok(html.includes("sin pistas") && html.includes("con pistas"));
	});

	it("consolidado describe la evidencia con la regla de dos éxitos y nunca dice sabes", () => {
		const html = panel(detalle("consolidado", [prueba(), prueba({ fecha: "2026-11-20T10:00:00.000Z" })]));
		assert.ok(html.includes("Consolidado") && html.includes("Dos éxitos sin pistas"));
		for (const d of [detalle("capturado", []), detalle("producido", [prueba()]), detalle("consolidado", [prueba()])]) {
			assert.ok(!/sabes|sabe|se sabe/i.test(panel(d)), "la vista no dice sabe");
			assert.ok(!panel(d).includes("·"), "sin punto medio como separador");
		}
	});

	it("sin evidencia dice no demostrado", () => {
		const html = panel(detalle("capturado", []));
		assert.ok(html.includes("Sin demostrar todavía"));
		assert.ok(html.includes("Ninguna prueba todavía"));
	});

	it("discrepancia visible", () => {
		const con = panel(detalle("producido", [prueba({ nota: 3, notaModelo: 1, discrepancia: true })]));
		assert.ok(con.includes("difieren") && con.includes('role="status"'));
		assert.ok(!panel(detalle("producido", [prueba()])).includes("difieren"));
	});

	it("prueba sobre la versión anterior rotulada", () => {
		const html = panel(detalle("capturado", [prueba({ sobreAnterior: true })]));
		assert.ok(html.includes("Sobre la versión anterior") && html.includes("no cuenta para el peldaño"));
		assert.ok(!panel(detalle("producido", [prueba()])).includes("Sobre la versión anterior"));
	});

	it("dice «sustituido el …» de lo anterior y «se apoya en un hecho sustituido el …» de lo que cita un hecho sustituido, sin juzgarlo", () => {
		const html = panel(detalle("capturado", [], {
			anteriores: [{ id: "HE-0", titulo: "Umbral fijo", sustituidoEl: "2026-11-12T10:00:00.000Z" }],
			apoyaEn: [{ id: "HE-9", titulo: "Otro hecho", sustituidoEl: "2026-11-20T10:00:00.000Z" }, { id: "HE-8", titulo: "Sin fecha", sustituidoEl: null }],
		}));
		assert.ok(html.includes("Umbral fijo") && html.includes("sustituido el 12/11/2026"));
		assert.ok(html.includes("Se apoya en un hecho sustituido el 20/11/2026") && html.includes("Otro hecho"));
		assert.ok(html.includes("Se apoya en un hecho sustituido") && html.includes("Sin fecha"));
		assert.ok(!/err[oó]ne|falso/i.test(html), "la vista no juzga cuál es la verdadera");
		const limpio = panel(detalle("capturado", []));
		assert.ok(!limpio.includes("sustituido"));
	});

	it("enlaza a la conversación, el cuaderno, la unidad y la cita, y propone la siguiente prueba", () => {
		const ir: string[] = [];
		const html = panel(detalle("producido", [prueba()], {
			nacimiento: { chatId: "C1", cuadernoId: "N1", unidadId: "U1" }, unidades: [{ id: "U1", titulo: "Vectores" }],
			cita: { documentoId: "D1", pagina: 7 }, siguiente: "2026-12-03",
		}), r => ir.push(r));
		for (const ruta of ["/chat/C1", "/cuadernos/N1", "/unidad/U1", "/biblioteca/D1?pagina=7"]) assert.ok(html.includes(`href="${ruta}`), ruta);
		assert.ok(html.includes("Vectores") && html.includes("página 7") && html.includes("03/12/2026"));
	});
});

describe("filtros de entrada", () => {
	const nodos = [
		nodo("a", "capturado", { unidades: ["U1"], cuadernoId: "N1" }),
		nodo("b", "producido", { unidades: ["U1", "U2"] }),
		nodo("c", "capturado", { unidades: ["U2"], cuadernoId: "N1" }),
		nodo("d", "consolidado"),
	];
	const planes: LecturaPlanes = {
		planes: [{
			id: "P1", revision: 1, objetivo: "Plan", estado: "activo", origen: "manual", hechos: 0, total: 2, cambios: [],
			elementos: [
				{ id: "t1", tipo: "tema", titulo: "T1", hecho: false, fecha: null, unidad: { id: "U2", titulo: "U", estado: "activa", ciclo: {} as never } },
				{ id: "t2", tipo: "tarea", titulo: "T2", hecho: false, fecha: null, unidad: null },
			],
		}],
		sinPlan: [],
	};
	const ids = (v: ReadonlySet<string> | null) => (v === null ? null : [...v].sort());

	it("?unidad=U1 filtra a sus registros", () => {
		const entrada = entradaDe({ unidad: "U1" }, null);
		assert.deepEqual(ids(filtrarNodos(nodos, { consulta: "", peldano: "todos", entrada })), ["a", "b"]);
	});

	it("?cuaderno=N1 filtra a los registros nacidos en él", () => {
		const entrada = entradaDe({ cuaderno: "N1" }, null);
		assert.deepEqual(ids(filtrarNodos(nodos, { consulta: "", peldano: "todos", entrada })), ["a", "c"]);
	});

	it("filtro por plan: quedan los nodos de las unidades del plan", () => {
		const entrada = entradaDe({ plan: "P1" }, planes);
		assert.deepEqual(ids(filtrarNodos(nodos, { consulta: "", peldano: "todos", entrada })), ["b", "c"]);
		assert.equal(entradaDe({ plan: "otro" }, planes), null, "un plan desconocido no filtra");
	});

	it("se combina con la búsqueda y el peldaño; sin nada no filtra", () => {
		const entrada = entradaDe({ unidad: "U1" }, null);
		assert.deepEqual(ids(filtrarNodos(nodos, { consulta: "", peldano: "producido", entrada })), ["b"]);
		assert.deepEqual(ids(filtrarNodos(nodos, { consulta: "Título a", peldano: "todos", entrada })), ["a"]);
		assert.equal(filtrarNodos(nodos, { consulta: "", peldano: "todos", entrada: null }), null);
	});

	it("un renderer simulado recibe solo esos nodos", () => {
		const recibidos: (string[] | null)[] = [];
		const renderer = { setVisible: (v: ReadonlySet<string> | null) => recibidos.push(ids(v)) };
		renderer.setVisible(filtrarNodos(nodos, { consulta: "", peldano: "todos", entrada: entradaDe({ unidad: "U1" }, null) }));
		assert.deepEqual(recibidos, [["a", "b"]]);
	});
});

describe("Retirar un registro", () => {
	it("el panel ofrece retirar el registro abierto, también sin detalle", () => {
		assert.ok(panel(detalle("capturado", [])).includes("Retirar de la base"));
		assert.ok(renderToStaticMarkup(<PanelNodo detalle={detalle("producido", [])} sinDetalle hoy="2026-12-01" navegar={() => {}} cerrar={() => {}} />).includes("Retirar de la base"));
		assert.ok(!panel(detalle("capturado", [])).includes("role=\"alert\""), "sin error no se pinta ninguno");
	});

	it("lo que impide retirar se lista: registros que lo citan y borradores pendientes", () => {
		const html = renderToStaticMarkup(<DependientesLista dependientes={{
			registro: { id: "HE-1", tipo: "hecho", titulo: "Un hecho" },
			registros: [{ id: "S-1", tipo: "sintesis", titulo: "Una síntesis" }, { id: "Q-1", tipo: "pregunta", titulo: "Una duda" }],
			borradores: [{ id: "d1", resumen: "Otra síntesis" }], tareas: [], retirable: false,
		}} />);
		assert.ok(html.includes("No se puede retirar mientras lo cita"));
		assert.ok(html.includes("Síntesis: «Una síntesis»") && html.includes("Pregunta: «Una duda»"));
		assert.ok(html.includes("Borrador pendiente: «Otra síntesis»"));
		assert.ok(html.includes("vuelve a intentarlo"));
	});
});

describe("Discutido", () => {
	const q = { id: "Q-1", titulo: "¿Qué umbral vale?" };

	it("un registro afectado por una pregunta de discrepancia abierta se dice discutido, con la pregunta, y sin dar la razón a ninguna fuente", () => {
		const html = panel(detalle("capturado", [], { discutidoPor: [q] }));
		assert.ok(html.includes("aria-label=\"Discutido\"") && html.includes("Discutido"));
		assert.ok(html.includes("¿Qué umbral vale?"));
		assert.ok(!/err[oó]ne|falso|incorrecto/i.test(html));
		assert.ok(!panel(detalle("capturado", [])).includes("Discutido"), "sin pregunta no se dice");
	});

	it("un hecho que sustituye a uno discutido ofrece retirar la pregunta que lo discutía, y no se dice discutido por ella", () => {
		const html = panel(detalle("capturado", [], { discutidoAntes: [q] }));
		assert.ok(html.includes("¿Qué umbral vale?") && html.includes("Retirar la pregunta"));
		assert.ok(html.includes("aria-label=\"Discusión anterior\""));
		assert.ok(!html.includes("aria-label=\"Discutido\""));
		assert.ok(!panel(detalle("capturado", [])).includes("Retirar la pregunta"));
	});
});

describe("Editar un registro", () => {
	const conTipo = (tipo: NodoGrafo["tipo"]) => detalle("capturado", [], { nodo: { id: "R-1", tipo, titulo: "Un registro", texto: "Su texto.", citas: [], anteriores: [], apoyaEn: [], discutidoPor: [], discutidoAntes: [] } });

	it("el panel ofrece editar una entidad, una pregunta o una síntesis, pero nunca un hecho", () => {
		for (const tipo of ["entidad", "pregunta", "sintesis"] as const) assert.ok(panel(conTipo(tipo)).includes(">Editar<"), tipo);
		assert.ok(!panel(conTipo("hecho")).includes(">Editar<"), "un hecho confirmado no se edita");
		assert.ok(!panel(conTipo("hecho")).includes("Editar registro"));
	});

	it("el formulario de una entidad trae su nombre, los alias uno por línea y la clase", () => {
		const html = renderToStaticMarkup(<FormularioEdicion editable={{ id: "E-1", tipo: "entidad", nombre: "AlphaSet", alias: ["alfa", "Alfa Dos"], clase: "dataset" }} guardar={async () => {}} cancelar={() => {}} />);
		assert.ok(html.includes("Nombre") && html.includes("value=\"AlphaSet\""));
		assert.ok(html.includes(">alfa\nAlfa Dos</textarea>"));
		assert.ok(html.includes("Clase") && html.includes("value=\"dataset\""));
		assert.ok(html.includes("Guardar") && html.includes("Cancelar"));
		assert.ok(/<button[^>]*disabled=""[^>]*>Guardar/.test(html), "sin cambios no se guarda");
		assert.ok(!html.includes("role=\"alert\""));
	});

	it("el formulario de una pregunta o síntesis trae su título y su texto", () => {
		const html = renderToStaticMarkup(<FormularioEdicion editable={{ id: "S-1", tipo: "sintesis", titulo: "Tráfico", texto: "Lo que entiendo." }} guardar={async () => {}} cancelar={() => {}} />);
		assert.ok(html.includes("Título") && html.includes("value=\"Tráfico\""));
		assert.ok(html.includes(">Lo que entiendo.</textarea>"));
		assert.ok(!html.includes("Alias") && !html.includes("Clase"));
	});
});

describe("detalle ausente y fecha pasada", () => {
	it("si el detalle no se pudo leer no dice que no haya pruebas", () => {
		const html = renderToStaticMarkup(<PanelNodo detalle={detalle("producido", [])} sinDetalle hoy="2026-12-01" navegar={() => {}} cerrar={() => {}} />);
		assert.ok(html.includes("No se pudo cargar el detalle"));
		assert.ok(!html.includes("Ninguna prueba todavía"));
		assert.ok(html.includes("Producido"), "el peldaño de la lectura se mantiene");
	});

	it("la próxima prueba ya pasada se dice pendiente desde esa fecha", () => {
		const con = (siguiente: string) => panel(detalle("producido", [prueba()], { siguiente }));
		assert.ok(con("2026-11-25").includes("Prueba pendiente desde el 25/11/2026"));
		assert.ok(con("2026-12-03").includes("Próxima prueba propuesta el 03/12/2026"));
	});

	it("la regla de consolidado se dice igual en el panel y en la leyenda", () => {
		const html = renderToStaticMarkup(<ConocimientoEstudio lectura={{ nodos: [nodo("a")], aristas: [], areas: [] }} {...SIN_RED} />);
		assert.ok(html.includes("separados al menos dos días"));
		assert.ok(!html.includes("días distintos"));
	});
});

describe("PanelArea", () => {
	const etapas = [
		{ kind: "nueva", days: null, texto: "Sin practicar" },
		{ kind: "practicada", days: null, texto: "Solo práctica en sesión" },
		{ kind: "reaprendiendo", days: null, texto: "Reaprendiendo" },
		{ kind: "intervalo", days: 7, texto: "Recuperada, intervalo de 7 días" },
		{ kind: "mantenimiento", days: null, texto: "Mantenimiento por uso" },
		{ kind: "fuera", days: null, texto: "Sin repaso" },
	] as const;

	it("la etapa se redacta en el cliente, sin punto medio", () => {
		for (const e of etapas) {
			assert.equal(textoEtapa(e), e.texto);
			assert.ok(!textoEtapa(e).includes("·"));
		}
	});

	it("enseña el recuento por peldaño y cada unidad con sus registros, su etapa y las pruebas sin registro", () => {
		const a = {
			...area("x", ["a", "b"], 0), nombre: "Bombas", recuento: { capturado: 3, producido: 2, consolidado: 1 },
			unidades: [
				{ unidadId: "U1", titulo: "Hidráulica", registrosAqui: 2, etapa: { kind: "intervalo" as const, label: "x", days: 7 }, pruebasSinRegistro: 1 },
				{ unidadId: "U2", titulo: "Otra", registrosAqui: 1, etapa: { kind: "nueva" as const, label: "x", days: null }, pruebasSinRegistro: 0 },
			],
		};
		const html = renderToStaticMarkup(<PanelArea area={a} navegar={() => {}} cerrar={() => {}} />);
		for (const t of ["Bombas", "Hidráulica", "2 registros aquí", "Recuperada, intervalo de 7 días", "1 prueba sin registro declarado", "1 registro aquí", "Sin practicar"]) assert.ok(html.includes(t), t);
		assert.ok(html.includes('href="/unidad/U1"'));
		assert.ok(!html.includes("·") && !/sabe/i.test(html));
	});

	it("sin unidades lo dice", () => {
		const html = renderToStaticMarkup(<PanelArea area={area("x", ["a"], 0)} navegar={() => {}} cerrar={() => {}} />);
		assert.ok(html.includes("Ninguna unidad se relaciona"));
	});
});
