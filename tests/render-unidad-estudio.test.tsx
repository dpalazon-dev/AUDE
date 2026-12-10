/**
 * La página de unidad del armazón de estudio (ticket 02; rediseño `.scratch/rediseno-ux`), pintada en estático:
 * datos de la lectura del plugin dentro, marcado fuera. El ciclo son cuatro pestañas; cada prueba elige la que mira.
 */
import React from "react";
(globalThis as Record<string, unknown>).React = React;

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { PaginaUnidadEstudio, migasDeUnidad, partirTitulo, pestanaInicial } from "../components/estudio/unidad.tsx";
import { destinoDelPaso } from "../components/estudio/paso.ts";
import type { LecturaUnidad } from "../components/estudio/tipos.ts";

const nada = () => {};
const acciones = { definir: nada, pedirPropuesta: nada, guardarRequisito: nada, decidirRequisito: nada, ajustar: nada, confirmar: nada, archivar: nada, moverAEspacio: nada, estudiar: nada, discutir: nada, guardarVolcado: nada, paso: nada, nuevoCuaderno: nada, nuevaNota: nada, nuevaPregunta: nada, generarPreguntas: nada, navegar: nada };
const AHORA = new Date("2026-11-13T10:00:00");

const BASE: LecturaUnidad = {
	id: "u1", revision: 3, titulo: "Caminos mínimos", estado: "activa", areaId: "a1",
	plan: { id: "p1", objetivo: "Dominar grafos" }, sugerencia: null,
	capacidad: "Explicar por qué Dijkstra encuentra el camino más corto",
	criterio: "Lo demuestro sin mirar sobre un grafo nuevo",
	tipo: "procedimiento", practica: null, practicaEfectiva: "ejecutar",
	etapa: { kind: "intervalo", label: "Recuperada · intervalo de 7 días", days: 7 },
	ciclo: { orientar: "pendiente", exponer: "hecho", reconstruir: "pendiente", mantener: "hecho" },
	volcado: null,
	fuentes: [{ path: "documento:d1", documentoId: "d1", titulo: "Cormen", paginas: 1300, localizador: "cap. 24", capturas: 4, ultimaCaptura: "2026-11-10T09:00:00.000Z", reconstruida: false }],
	notas: [{ cuadernoId: "nb1", cuaderno: "Dijkstra", id: "n1", simbolo: "→", texto: "Relaja aristas por distancia", cita: "", localizador: "p. 3" }],
	preguntas: [{ cuadernoId: "nb1", cuaderno: "Dijkstra", id: "q1", pregunta: "¿Por qué falla con pesos negativos?" }],
	abiertas: [],
	cuadernos: [
		{ id: "nb1", titulo: "Dijkstra", tipo: "libre", notas: 1, preguntas: 1, actualizado: "2026-11-12T09:00:00.000Z" },
		{ id: "nb2", titulo: "Cuaderno sin título", tipo: "fuente", notas: 0, preguntas: 0, actualizado: "2026-11-11T09:00:00.000Z" },
	],
	intentos: [
		{ id: "a2", fecha: "2026-11-12T09:00:00.000Z", tarea: "libre", estado: "graded", fidelidad: 3 },
		{ id: "a1", fecha: "2026-11-05T09:00:00.000Z", tarea: "aplicada", estado: "abandoned", fidelidad: null },
	],
	proximoRepaso: "2026-11-19",
	traza: [
		{ attemptId: "a2", at: "2026-11-12T09:00:00.000Z", day: "2026-11-12", taskKind: "libre", confidence: 60, access: 3, fidelity: 3, modelFidelity: null, failureType: null, corrected: false, eligible: true, success: true, effect: "intervalo", days: 7, horizon: null, nextTaskKind: "libre" },
		{ attemptId: "a0", at: "2026-11-05T09:00:00.000Z", day: "2026-11-05", taskKind: "guiada", confidence: 80, access: 3, fidelity: 3, modelFidelity: null, failureType: null, corrected: false, eligible: false, success: true, effect: "practica", days: null, horizon: null, nextTaskKind: "libre" },
	],
	cobertura: [
		{ tarea: "guiada", intentos: 1 }, { tarea: "libre", intentos: 2 }, { tarea: "estructural", intentos: 0 },
		{ tarea: "aplicada", intentos: 0 }, { tarea: "comparacion", intentos: 0 }, { tarea: "transferencia", intentos: 0 },
	],
	ayuda: [
		{ attemptId: "a2", dia: "2026-11-12", tarea: "libre", pistas: 0, fuenteAbierta: false, trasExposicion: false },
		{ attemptId: "a1", dia: "2026-11-08", tarea: "libre", pistas: 2, fuenteAbierta: false, trasExposicion: false },
		{ attemptId: "a0", dia: "2026-11-05", tarea: "guiada", pistas: null, fuenteAbierta: true, trasExposicion: true },
	],
	conversaciones: [{
		id: "c1", title: "Dudas de Dijkstra", updatedAt: "2026-11-12T10:00:00.000Z",
		resumen: { tema: "Dijkstra con pesos negativos", abierto: ["¿Y Bellman-Ford?"], siguiente: "Probarlo con pesos negativos" }, resumenAntiguo: false, resumenError: null,
	}],
	sinDefinir: false,
	requiere: [], candidatas: [], propuestaRequisito: null,
	paso: null,
};

type Props = Partial<React.ComponentProps<typeof PaginaUnidadEstudio>>;
const pagina = (cambios: Partial<LecturaUnidad> = {}, extra: Props = {}) =>
	renderToStaticMarkup(<PaginaUnidadEstudio unidad={{ ...BASE, ...cambios }} ahora={AHORA} ocupado={false} error={null} acciones={acciones} {...extra} />);
const en = (pestana: NonNullable<Props["pestana"]>, cambios: Partial<LecturaUnidad> = {}, extra: Props = {}) => pagina(cambios, { pestana, ...extra });
const panel = (html: string) => html.slice(html.indexOf('data-testid="panel-contexto"'));

describe("entrada a Conocimiento", () => {
	it("la página de la unidad ofrece verla en Conocimiento, también archivada", () => {
		assert.ok(pagina().includes("Ver en Conocimiento"));
		assert.ok(pagina({ estado: "archivada" }).includes("Ver en Conocimiento"));
	});
});

describe("el Requisito en la página de la unidad (ticket 27)", () => {
	it("aparece en una unidad activa y propuesta, y no en una archivada", () => {
		assert.match(pagina(), /data-testid="requisito"/);
		assert.match(pagina({ estado: "propuesta" }), /data-testid="requisito"/);
		assert.doesNotMatch(pagina({ estado: "archivada" }), /data-testid="requisito"/);
	});
});

describe("Origen de cada bloque de la Unidad", () => {
	const origenes = (html: string) => [...html.matchAll(/<h2[^>]*>([^<]+)<\/h2>\s*<span[^>]*data-origen="([^"]+)"[^>]*>([^<]+)<\/span>/g)].map(m => [m[1], m[2], m[3]]);

	it("cabecera: el objetivo y el criterio son tuyos", () => {
		assert.match(pagina(), /<b[^>]*>Objetivo:<\/b>[\s\S]*?data-origen="tuyo"[^>]*>Tuyo</);
	});

	it("orientar, exponer y mantener rotulan cada bloque", () => {
		assert.deepEqual(origenes(en("orientar", { volcado: { texto: "Sé", fecha: "2026-11-12T09:00:00.000Z", origen: "pagina" } })), [["1. Lo que sabía antes", "tuyo", "Tuyo"]]);
		assert.deepEqual(origenes(en("orientar")), [["1. Lo que sabía antes", "tuyo", "Tuyo"]]);
		assert.deepEqual(origenes(en("exponer")), [["Fuentes", "tuyo", "Tuyo"], ["Cuadernos", "tuyo", "Tuyo"]]);
		assert.deepEqual(origenes(en("reconstruir")), [["Pendiente de reconstruir", "calculado", "Calculado"]]);
		assert.deepEqual(origenes(en("mantener")), [["Evidencia", "calculado", "Calculado"], ["Preguntas de recuperación", "tuyo", "Tuyo"], ["Intentos", "tuyo", "Tuyo"], ["Tipos de tarea practicados", "calculado", "Calculado"], ["Ayuda en tus intentos", "calculado", "Calculado"]]);
	});

	it("lo calculado fuera de la evidencia lleva también su regla plegada", () => {
		assert.match(en("reconstruir"), /Pendiente de reconstruir<\/h2>\s*<span[^>]*data-origen="calculado"[\s\S]*data-como-se-calcula/);
	});

	it("la sugerencia y la propuesta del tutor son lectura del modelo, con su autoría", () => {
		const html = pagina({ sugerencia: { capacidad: "Resolver caminos", criterio: "Lo hago sin mirar" } });
		assert.match(html, /data-testid="sugerencia"[\s\S]*?data-origen="lectura-del-modelo"[^>]*>Lectura del modelo · del tutor</);
		assert.match(pagina({ estado: "propuesta" }), /El tutor propuso esta unidad[\s\S]*?data-origen="lectura-del-modelo"[^>]*>Lectura del modelo · del tutor</);
	});

	it("el siguiente paso es calculado", () => {
		const paso = { tipo: "reconstruir" as const, accion: "Reconstruye sin mirar", motivo: "Capturaste 4 notas", boton: "Empezar reconstrucción" };
		assert.match(pagina({ paso }), /data-paso="reconstruir"[\s\S]*?data-origen="calculado"/);
	});

	it("el panel de contexto rotula sus grupos: lo tuyo y el resumen de las conversaciones, del tutor", () => {
		const html = panel(pagina());
		for (const grupo of ["Fuentes", "Cuadernos", "Notas", "Preguntas"]) {
			assert.match(html, new RegExp(`data-grupo-panel="${grupo}"[^>]*>[\\s\\S]*?<span[^>]*data-origen="tuyo"`), grupo);
		}
		assert.match(html, /data-grupo-panel="Conversaciones"[^>]*>[\s\S]*?<span[^>]*data-origen="lectura-del-modelo"[^>]*>Lectura del modelo · del tutor</);
	});
});

describe("PaginaUnidadEstudio", () => {
	it("pinta título en serifa, objetivo, criterio y estado (con el tipo en la píldora)", () => {
		const html = pagina();
		assert.match(html, /<h1[^>]*font-title[^>]*>Caminos mínimos<\/h1>/);
		assert.match(html, /<b[^>]*>Objetivo:<\/b> Explicar por qué Dijkstra encuentra el camino más corto/);
		assert.match(html, /Lo demuestro sin mirar sobre un grafo nuevo/);
		assert.match(html, /aria-label="Estado de la unidad: En progreso\. Procedimiento"/);
		assert.match(html, /data-testid="estado-unidad"[^>]*>En progreso</, "con alguna fase con evidencia; la etapa va en el desplegable");
		assert.doesNotMatch(html, /subtitulo-unidad/, "sin «:» no hay subtítulo");
		assert.match(pagina({ capacidad: "" }), /<b[^>]*>Objetivo:<\/b> <span[^>]*>sin escribir<\/span>/);
	});

	it("el título se parte en el primer «:»: título corto y subtítulo con mayúscula", () => {
		assert.deepEqual(partirTitulo("Vectores: suma, producto por escalar, norma y ángulo"), { titulo: "Vectores", subtitulo: "Suma, producto por escalar, norma y ángulo" });
		assert.deepEqual(partirTitulo("Caminos mínimos"), { titulo: "Caminos mínimos", subtitulo: null });
		assert.deepEqual(partirTitulo("A: b: c"), { titulo: "A", subtitulo: "B: c" });
		assert.deepEqual(partirTitulo("Vectores:"), { titulo: "Vectores:", subtitulo: null });
		assert.deepEqual(partirTitulo(": algo"), { titulo: ": algo", subtitulo: null });
		const html = pagina({ titulo: "Vectores: suma y norma" });
		assert.match(html, /<h1[^>]*>Vectores<\/h1>/);
		assert.match(html, /data-testid="subtitulo-unidad"[^>]*>Suma y norma</);
	});

	it("el ciclo son cuatro pestañas numeradas del 1 al 4, con el estado que sale de la evidencia como texto accesible", () => {
		const html = pagina();
		assert.match(html, /role="tablist" aria-label="Ciclo de la unidad"/);
		assert.equal(html.match(/role="tab"/g)?.length, 4);
		const estados = [["orientar", "1", "Orientar", "Pendiente"], ["exponer", "2", "Exponer y capturar", "Hecho"], ["reconstruir", "3", "Reconstruir y contrastar", "Pendiente"], ["mantener", "4", "Mantener y usar", "Hecho"]];
		for (const [grupo, n, nombre, estado] of estados) {
			assert.match(html, new RegExp(`data-grupo="${grupo}"[^>]*>[^]*?>${n}</span><span>${nombre}<span class="sr-only">, ${estado}</span>`), grupo);
		}
		assert.doesNotMatch(html, />(Pendiente|Sin empezar)<\/span><\/button>/, "sin segunda línea visible");
		assert.doesNotMatch(html, /Completar/, "nada marca un grupo a mano");
	});

	it("se abre en la pestaña del paso propuesto; sin paso, en la primera pendiente o sin empezar", () => {
		const paso = (tipo: "volcado" | "reconstruir" | "repasar" | "tutor" | "decidir") => ({ tipo, accion: "", motivo: "", boton: "" });
		assert.equal(pestanaInicial({ ciclo: BASE.ciclo, paso: paso("repasar") }), "mantener");
		assert.equal(pestanaInicial({ ciclo: BASE.ciclo, paso: paso("reconstruir") }), "reconstruir");
		assert.equal(pestanaInicial({ ciclo: BASE.ciclo, paso: paso("tutor") }), "exponer");
		assert.equal(pestanaInicial({ ciclo: BASE.ciclo, paso: paso("volcado") }), "orientar");
		assert.equal(pestanaInicial({ ciclo: { orientar: "hecho", exponer: "hecho", reconstruir: "pendiente", mantener: "vacio" }, paso: null }), "reconstruir");
		assert.equal(pestanaInicial({ ciclo: { orientar: "hecho", exponer: "hecho", reconstruir: "hecho", mantener: "vacio" }, paso: null }), "mantener");
		assert.match(pagina({ paso: paso("repasar") }), /aria-selected="true"[^>]*data-grupo="mantener"/);
	});

	it("exponer: fuentes con capturas y reconstrucción, que abren el lector con la unidad (ticket 05)", () => {
		const html = en("exponer");
		assert.match(html, /data-pestana="exponer"/);
		assert.match(html, /<a href="\/biblioteca\/d1\?unidad=u1"[^>]*>[\s\S]*?Cormen[\s\S]*?cap\. 24[\s\S]*?4 notas, sin reconstruir/);
	});

	it("exponer: cada fuente que es un documento ofrece generar sus preguntas, en un botón aparte del enlace al lector", () => {
		const html = en("exponer", { fuentes: [{ ...BASE.fuentes[0]!, reconstruida: true }] });
		assert.match(html, /<li[^>]*class="flex items-center"[^>]*><a href="\/biblioteca\/d1\?unidad=u1"[^>]*>[\s\S]*?<\/a><div[^>]*><button[^>]*aria-label="Generar preguntas de Cormen"[^>]*>Generar preguntas<\/button><\/div><\/li>/);
		assert.doesNotMatch(html, /disabled=""|Reconstruye sin mirar/);
		assert.doesNotMatch(html, /<a (?:(?!<\/a>)[\s\S])*<button/, "ningún botón dentro de un enlace");
		assert.doesNotMatch(en("exponer", { estado: "archivada" }), /Generar preguntas/);
		assert.doesNotMatch(en("exponer", { fuentes: [{ ...BASE.fuentes[0]!, documentoId: null, path: "libro.pdf" }] }), /Generar preguntas/);
		assert.doesNotMatch(en("reconstruir"), /Generar preguntas/);
		assert.doesNotMatch(en("mantener"), /Generar preguntas/);
	});

	it("exponer: sin reconstruir, el botón sigue visible pero desactivado y con el motivo a la vista", () => {
		const html = en("exponer");
		assert.match(html, /<button[^>]*disabled=""[^>]*aria-describedby="motivo-d1"[^>]*>Generar preguntas<\/button><span id="motivo-d1"[^>]*>Reconstruye sin mirar antes de generar preguntas<\/span>/);
		const sinCapturas = en("exponer", { fuentes: [{ ...BASE.fuentes[0]!, capturas: 0, ultimaCaptura: null }] });
		assert.match(sinCapturas, /disabled=""[^>]*aria-describedby="motivo-d1"/);
	});

	it("exponer: un documento con varias fuentes (localizadores) tiene un solo botón, y un solo Generando…", () => {
		const fuentes = [BASE.fuentes[0]!, { ...BASE.fuentes[0]!, localizador: "cap. 25" }];
		assert.equal((en("exponer", { fuentes }).match(/>Generar preguntas</g) ?? []).length, 1);
		const html = en("exponer", { fuentes }, { ocupado: true, generando: "d1" });
		assert.equal((html.match(/Generando…/g) ?? []).length, 1);
		assert.match(html, /aria-busy="true"/);
	});

	it("exponer: mientras genera, su botón dice Generando… y todo espera", () => {
		const html = en("exponer", { fuentes: [{ ...BASE.fuentes[0]!, reconstruida: true }] }, { ocupado: true, generando: "d1" });
		assert.match(html, /<button[^>]*disabled=""[^>]*aria-label="Generar preguntas de Cormen"[^>]*>(?:<svg[^>]*animate-spin[^>]*>[\s\S]*?<\/svg>)Generando…<\/button>/);
		assert.doesNotMatch(html, />Generar preguntas</);
	});

	it("exponer: el fallo de generar sale en el aviso de la página", () => {
		const html = en("exponer", {}, { error: "No se pudieron generar las preguntas de «Cormen»: el modelo caído" });
		assert.match(html, /role="alert"[^>]*>No se pudieron generar las preguntas de «Cormen»: el modelo caído</);
		assert.match(html, />Generar preguntas</);
	});

	it("exponer: sus cuadernos, también vacíos, con enlace a su editor, y crear uno (ticket 09)", () => {
		const html = en("exponer");
		assert.match(html, /Cuadernos<\/h2>/);
		assert.match(html, /href="\/cuadernos\/nb1"[^>]*>[\s\S]*?Dijkstra[\s\S]*?1 nota, 1 pregunta/);
		assert.match(html, /href="\/cuadernos\/nb2"[^>]*>[\s\S]*?Cuaderno sin título[\s\S]*?0 notas</);
		assert.doesNotMatch(html, /Cuaderno libre|Nota de fuente|Síntesis/);
		assert.match(html, />Nuevo cuaderno</);
		assert.match(en("exponer", { cuadernos: [] }), /Ningún cuaderno vinculado a esta unidad/);
		assert.doesNotMatch(en("exponer", { estado: "archivada" }), /<button[^>]*>.{0,200}Nuevo cuaderno</);
	});

	it("exponer: sin fuentes dice qué hacer a continuación", () => {
		const html = en("exponer", { fuentes: [] });
		assert.match(html, /Ninguna fuente todavía[\s\S]*Ir a la Biblioteca/);
	});

	it("mantener: preguntas que se practican, salvo con un intento a medias (ticket 09)", () => {
		assert.match(en("mantener"), /¿Por qué falla con pesos negativos\?<\/span><button[^>]*>Practicar</);
		const enCurso = en("mantener", { intentos: [{ id: "a3", fecha: "2026-11-13T09:00:00.000Z", tarea: "libre", estado: "open", fidelidad: null }] });
		assert.doesNotMatch(enCurso, /pesos negativos\?<\/span><button/);
	});

	it("mantener: la etapa como descripción de la evidencia, con su Origen, su regla y el próximo repaso", () => {
		const html = en("mantener");
		const bloque = html.slice(html.indexOf('data-bloque="evidencia"'), html.indexOf('data-bloque="practica"'));
		assert.match(bloque, /Evidencia<\/h2>\s*<span[^>]*data-origen="calculado"[^>]*>Calculado<\/span>/);
		assert.match(bloque, /data-testid="etapa-unidad">Recuperada · intervalo de 7 días/);
		assert.match(bloque, /data-testid="proximo-repaso">19 nov</);
		assert.match(bloque, /<details[^>]*data-como-se-calcula[^>]*><summary[^>]*>Cómo se calcula<\/summary>/);
		assert.doesNotMatch(bloque, /<details[^>]* open/, "plegado");
	});

	it("mantener: la traza del regulador dice el efecto de cada intento y la escalera es una hipótesis ajustable", () => {
		const html = en("mantener");
		const calculo = html.slice(html.indexOf("data-como-se-calcula"));
		assert.match(calculo, /12 nov · Reconstrucción libre<\/span>: contó como evidencia: sube a 7 días[\s\S]*5 nov · Pregunta guiada<\/span>: fue práctica: solo adelanta/);
		assert.match(calculo, /Escalera de intervalos 2 \/ 7 \/ 21 \/ 60 días: hipótesis ajustable/);
		assert.doesNotMatch(calculo.slice(0, calculo.indexOf("</details>")), /probabilidad|dominio|%/i, "ninguna cifra de dominio ni probabilidad de recuerdo");
	});

	it("mantener: sin intentos valorados dice «sin evidencia» y no un nivel ni una fecha", () => {
		const html = en("mantener", { intentos: [], preguntas: [], etapa: { kind: "nueva", label: "Sin practicar", days: null }, proximoRepaso: null, traza: [] });
		const bloque = html.slice(html.indexOf('data-bloque="evidencia"'), html.indexOf('data-bloque="practica"'));
		assert.match(bloque, /data-testid="etapa-unidad">Sin evidencia</);
		assert.doesNotMatch(bloque, /Sin practicar|proximo-repaso|data-traza/);
		assert.match(bloque, /Sin intentos valorados todavía/);
	});

	describe("actividad y ayuda (ticket 33)", () => {
		const bloque = (html: string, id: string) => {
			const desde = html.indexOf(`data-bloque="${id}"`);
			assert.ok(desde >= 0, `falta el bloque ${id}`);
			const fin = html.indexOf("</section>", desde);
			return html.slice(desde, fin);
		};
		const texto = (html: string) => html.replace(/<[^>]+>/g, "").replace(/\s+/g, " ");

		it("la cobertura dice qué se ha practicado, como actividad y con Origen Calculado y su regla plegada", () => {
			const html = bloque(en("mantener"), "cobertura");
			assert.match(html, /^[\s\S]*Tipos de tarea practicados<\/h2>\s*<span[^>]*data-origen="calculado"[^>]*>Calculado<\/span>/);
			assert.match(html, /<details[^>]*data-como-se-calcula[^>]*><summary[^>]*>Cómo se calcula<\/summary>/);
			assert.doesNotMatch(html, /<details[^>]* open/);
			const filas = [...html.matchAll(/<li[^>]*data-tarea="([^"]+)"[^>]*>([\s\S]*?)<\/li>/g)].map(m => [m[1], texto(m[2]!).trim()]);
			assert.deepEqual(filas, [
				["guiada", "Pregunta guiada: 1 intento"], ["libre", "Reconstrucción libre: 2 intentos"],
				["estructural", "sin reconstrucciones estructurales practicadas"], ["aplicada", "sin casos aplicados practicados"],
				["comparacion", "sin comparaciones practicadas"], ["transferencia", "sin transferencias practicadas"],
			]);
		});

		it("la cobertura nunca habla de lagunas, faltas ni niveles", () => {
			const dicho = texto(bloque(en("mantener"), "cobertura"));
			assert.doesNotMatch(dicho, /falta|laguna|pendiente|deber|debería|completa|cubiert|nivel|dominio|%/i);
		});

		it("sin intentos terminados no lista seis «sin practicar»: dice solo que no hay intentos", () => {
			const cero = BASE.cobertura.map(c => ({ ...c, intentos: 0 }));
			const html = bloque(en("mantener", { cobertura: cero, ayuda: [] }), "cobertura");
			assert.match(texto(html), /Sin intentos terminados todavía/);
			assert.doesNotMatch(html, /data-tarea=/);
		});

		it("la ayuda describe cada intento, del más reciente al más antiguo, y resume sin puntuar", () => {
			const html = bloque(en("mantener"), "ayuda");
			assert.match(html, /^[\s\S]*Ayuda en tus intentos<\/h2>\s*<span[^>]*data-origen="calculado"[^>]*>Calculado<\/span>/);
			assert.match(html, /<details[^>]*data-como-se-calcula/);
			const filas = [...html.matchAll(/<li[^>]*data-intento="([^"]+)"[^>]*>([\s\S]*?)<\/li>/g)].map(m => [m[1], texto(m[2]!).trim()]);
			assert.deepEqual(filas, [
				["a2", "12 nov · Reconstrucción libre: sin pistas"],
				["a1", "8 nov · Reconstrucción libre: 2 pistas"],
				["a0", "5 nov · Pregunta guiada: fuente abierta, tras ver la unidad en las 24 horas previas"],
			]);
			assert.match(texto(html), /3 intentos: 1 sin pistas, 1 con pistas, 1 con la fuente abierta; 1 hecho tras ver la unidad/);
		});

		it("una sola pista se dice en singular", () => {
			const html = bloque(en("mantener", { ayuda: [{ attemptId: "a9", dia: "2026-11-12", tarea: "libre", pistas: 1, fuenteAbierta: false, trasExposicion: false }] }), "ayuda");
			assert.match(texto(html), /Reconstrucción libre: 1 pista(?!s)/);
			assert.match(texto(html), /1 intento: 0 sin pistas, 1 con pistas, 0 con la fuente abierta/);
		});

		it("la ayuda no usa lenguaje de mérito, de nivel ni de autonomía ganada", () => {
			const html = bloque(en("mantener"), "ayuda");
			assert.doesNotMatch(texto(html), /autonom[ií]a (ganada|lograda|alcanzada)|mejora|progres|avanz|nivel|puntos?\b|bien|mal|domin|%/i);
		});

		it("sin intentos terminados la ayuda dice que no hay nada que describir", () => {
			const html = bloque(en("mantener", { cobertura: BASE.cobertura.map(c => ({ ...c, intentos: 0 })), ayuda: [] }), "ayuda");
			assert.match(texto(html), /Sin intentos terminados todavía/);
			assert.doesNotMatch(html, /data-intento=/);
		});
	});

	it("mantener: forma de practicar e intentos, con su Origen", () => {
		const html = en("mantener");
		assert.match(html, /Se practica<span[^>]*data-origen="tuyo"[^>]*>Tuyo<\/span><\/dt><dd[^>]*>Según el tipo: ejecutar/);
		assert.match(html, /data-bloque="practica"[\s\S]*data-origen="tuyo"/);
		assert.match(html, /Intentos<\/h2>\s*<span[^>]*data-origen="tuyo"/);
		assert.match(html, /Reconstrucción libre, <span[^>]*>Completo/);
		assert.match(html, /Caso aplicado, <span[^>]*>Abandonado/);
	});

	it("mantener: sin intentos ni repaso lo dice", () => {
		const html = en("mantener", { intentos: [], preguntas: [], proximoRepaso: null });
		assert.match(html, /Sin intentos todavía/);
		assert.match(html, /Sin programar/);
		assert.match(html, /Ninguna pregunta todavía/);
	});

	it("un intento terminado se puede discutir; uno abierto o abandonado, no", () => {
		const html = en("mantener", { intentos: [
			{ id: "a4", fecha: "2026-11-13T09:00:00.000Z", tarea: "guiada", estado: "frozen", fidelidad: null },
			{ id: "a3", fecha: "2026-11-13T08:00:00.000Z", tarea: "libre", estado: "open", fidelidad: null },
			...BASE.intentos,
		] });
		assert.equal(html.match(/>Discutir<\/button>/g)?.length, 2, "congelado y valorado");
	});

	it("reconstruir: lo capturado sin reconstruir, y ocultar fuentes, notas y tutor", () => {
		const html = en("reconstruir");
		assert.match(html, /Pendiente de reconstruir[\s\S]*Cormen[\s\S]*4 notas, sin reconstruir/);
		assert.match(html, /<button[^>]*aria-pressed="false"[^>]*>.*Ocultar ayudas/);
		assert.match(en("reconstruir", { fuentes: [] }), /Nada capturado pendiente de reconstruir/);
	});

	it("estado (con tipo y práctica) en su desplegable; espacio y archivar en «…»; nada compite con el ciclo", () => {
		const html = pagina({}, { espacios: [{ id: "a1", name: "Grafos" }] });
		assert.match(html, /aria-label="Más acciones de la unidad"/);
		assert.match(html, /<button[^>]*aria-label="Estado de la unidad[^>]*aria-haspopup="menu"/);
		assert.doesNotMatch(html, /<select/);
		assert.doesNotMatch(html, /Archivar unidad/);
	});

	it("una unidad propuesta se puede confirmar o archivar", () => {
		const html = pagina({ estado: "propuesta" });
		assert.match(html, /Propuesta del tutor/);
		assert.match(html, />Confirmar</);
		assert.match(html, />Archivar</);
	});

	it("una unidad activa no ofrece confirmar", () => {
		assert.doesNotMatch(pagina(), />Confirmar</);
	});

	it("una unidad activa ofrece estudiar con el tutor; una propuesta o archivada, no", () => {
		assert.match(pagina(), /<button[^>]*>.*Estudiar con el tutor<\/button>/);
		assert.match(pagina({}, { ocupado: true }), /<button[^>]*disabled=""[^>]*>.*Estudiar con el tutor/);
		for (const estado of ["propuesta", "archivada"] as const) assert.doesNotMatch(pagina({ estado }), /Estudiar con el tutor/, estado);
	});

	it("una acción dominante: la de la pestaña, salvo que haya paso propuesto", () => {
		const primaria = /bg-primary text-primary-foreground[^"]*"[^>]*>(?:<svg[\s\S]*?<\/svg>)?([^<]+)</g;
		const dominantes = (html: string) => [...html.slice(0, html.indexOf('role="tablist"')).matchAll(primaria)].map(m => m[1]);
		assert.deepEqual(dominantes(en("exponer")), ["Estudiar con el tutor"]);
		assert.deepEqual(dominantes(en("mantener")), ["Practicar"]);
		assert.deepEqual(dominantes(en("exponer", { paso: { tipo: "repasar", accion: "Repasa", motivo: "Toca", boton: "Repasar" } })), ["Repasar"]);
	});

	it("enseña el error de la última operación", () => {
		assert.match(pagina({}, { error: "Unit u1 changed" }), /role="alert"[^>]*>Unit u1 changed/);
	});

	it("no muestra el grafo ni el conmutador de práctica", () => {
		const html = pagina();
		for (const fuera of ["home-mode-switch", "Graph", "Chains", "new-session-practice"]) assert.doesNotMatch(html, new RegExp(fuera), fuera);
	});

	it("orientar sin volcado: editor amplio sin ayuda, borrador local y aviso de que no se cambia", () => {
		const html = en("orientar");
		assert.match(html, /Lo que sabía antes/);
		assert.match(html, /<div id="volcado" role="textbox" aria-multiline="true" aria-label="Volcado inicial"/);
		assert.doesNotMatch(html, /<textarea/);
		assert.match(html, />1\. Lo que sabía antes</);
		assert.match(html, /qué sabes, qué crees, qué no sabes y qué te preguntas sobre el tema/);
		assert.match(html, /Este volcado inicial se mantiene sin editar una vez confirmado/);
		assert.doesNotMatch(html, /<button[^>]*disabled=""[^>]*>Confirmar y continuar<\/button>/, "siempre activo: vacío avisa en vez de quedarse gris");
		assert.doesNotMatch(html, /<button[^>]*disabled=""[^>]*>Guardar borrador<\/button>/, "el borrador se puede guardar aunque esté vacío (lo borra)");
		assert.doesNotMatch(html, />Confirmar volcado</);
		// El editor aún no ha montado (servidor): la ayuda se ve en varias líneas, como saltos de línea reales.
		assert.match(html, /<p class="text-muted-foreground">Sé que…\n\nCreo que…\n\nNo sé…\n\nMe pregunto…<\/p>/);
	});

	it("orientar: barra de formato con botones nombrados que operan sobre el volcado", () => {
		const barra = en("orientar");
		assert.match(barra, /role="toolbar" aria-label="Formato del volcado"/);
		for (const nombre of ["Negrita", "Cursiva", "Subrayado", "Tachado", "Código", "Lista con viñetas", "Lista numerada", "Enlace", "Deshacer", "Rehacer", "Estilo del párrafo"]) {
			assert.match(barra, new RegExp(`aria-label="${nombre}" title="${nombre}"`), nombre);
		}
	});

	it("orientar con volcado: lo muestra con su fecha y su origen, sin campo para reescribirlo", () => {
		const html = en("orientar", { volcado: { texto: "Sé que usa una cola.\n¿Y con pesos negativos?", fecha: "2026-11-12T09:00:00.000Z", origen: "sondeo" } });
		assert.match(html, /Lo que sabía antes/);
		assert.match(html, /Sé que usa una cola\.[\s\S]*¿Y con pesos negativos\?/);
		assert.match(html, /Escrito el 12 de noviembre de 2026, al pedírtelo el tutor\./);
		assert.doesNotMatch(html, /<textarea/);
		assert.doesNotMatch(html, /Confirmar volcado/);
	});

	it("una unidad archivada sin volcado no ofrece escribirlo", () => {
		const html = en("orientar", { estado: "archivada" });
		assert.doesNotMatch(html, /Volcado inicial/);
		assert.match(html, /no tiene volcado inicial/);
	});

	it("una unidad activa sin intento a medias ofrece practicar; con uno a medias, retomarlo (ticket 06)", () => {
		assert.match(pagina(), /<button[^>]*>.*Practicar<\/button>/);
		assert.doesNotMatch(pagina(), /Retomar el intento/);
		const abierto = pagina({ intentos: [{ id: "a3", fecha: "2026-11-13T09:00:00.000Z", tarea: "guiada", estado: "open", fidelidad: null }, ...BASE.intentos] });
		assert.match(abierto, /<button[^>]*>.*Retomar el intento<\/button>/);
		assert.doesNotMatch(abierto, />Practicar</);
		const congelado = pagina({ intentos: [{ id: "a3", fecha: "2026-11-13T09:00:00.000Z", tarea: "guiada", estado: "frozen", fidelidad: null }] });
		assert.match(congelado, /Valorar el intento/);
		for (const estado of ["propuesta", "archivada"] as const) assert.doesNotMatch(pagina({ estado }), /Practicar<|Retomar el intento/, estado);
	});

	it("muestra su paso propuesto con motivo y botón (ticket 07); reconstruir es ese paso, no un botón por fuente", () => {
		const reconstruir = { tipo: "reconstruir" as const, accion: "Reconstruye sin mirar", motivo: "Capturaste 4 notas de «Cormen» y aún no lo has reconstruido.", boton: "Empezar reconstrucción" };
		const html = en("reconstruir", { paso: reconstruir });
		assert.match(html, /data-paso="reconstruir"/);
		assert.match(html, /Reconstruye sin mirar/);
		assert.match(html, /Capturaste 4 notas de «Cormen» y aún no lo has reconstruido\./);
		assert.match(html, />Empezar reconstrucción<\/button>/);
		assert.match(html, /4 notas, sin reconstruir/, "la fuente dice su estado");
		assert.doesNotMatch(html, /Reconstruir sin mirar/, "sin botón por fuente");
		assert.doesNotMatch(pagina(), /data-paso=/, "sin paso, nada");
	});

	it("el paso de escribir el volcado no se repite cuando su editor está a la vista", () => {
		const volcado = { tipo: "volcado" as const, accion: "Escribe lo que ya sabes", motivo: "Sin volcado", boton: "Escribir volcado" };
		assert.doesNotMatch(en("orientar", { paso: volcado }), /data-paso=/);
		assert.match(en("exponer", { paso: volcado }), /data-paso="volcado"/);
	});

	it("una propuesta se decide en su recuadro: su paso no se repite", () => {
		const html = pagina({ estado: "propuesta", paso: { tipo: "decidir", accion: "Decide si entra en tu plan", motivo: "El tutor la propuso.", boton: "Revisar propuesta" } });
		assert.match(html, /El tutor propuso esta unidad/);
		assert.doesNotMatch(html, /data-paso=/);
	});

	describe("unidad sin definir (ticket 28)", () => {
		const DEFINIR = { tipo: "definir" as const, accion: "Define qué quieres poder hacer y cómo lo comprobarás", motivo: "Esta unidad no dice qué persigues ni cómo lo reconocerías. Puedes practicar igualmente; el modelo deducirá la rúbrica del título.", boton: "Definir" };
		const SIN_DEFINIR = { capacidad: "", criterio: "", sinDefinir: true, paso: DEFINIR };

		it("el paso es una tarjeta con sus dos salidas, siempre a la vista, y sin el botón del paso (ese es de Inicio)", () => {
			for (const pestana of ["orientar", "exponer", "reconstruir", "mantener"] as const) {
				const html = en(pestana, SIN_DEFINIR);
				assert.match(html, /data-paso="definir"/, pestana);
				assert.match(html, /Define qué quieres poder hacer y cómo lo comprobarás/);
				assert.match(html, /Esta unidad no dice qué persigues ni cómo lo reconocerías\. Puedes practicar igualmente; el modelo deducirá la rúbrica del título\./);
				assert.match(html, />Escribirlo yo<\/button>/);
				assert.match(html, />Pedir una Propuesta al tutor<\/button>/);
				assert.doesNotMatch(html, />Definir<\/button>/);
			}
			assert.match(pagina(SIN_DEFINIR), /data-paso="definir"[\s\S]*?data-origen="calculado"/);
		});

		it("no bloquea nada: sigue pudiéndose practicar y estudiar con el tutor", () => {
			const html = pagina(SIN_DEFINIR);
			const practicar = [...html.matchAll(/<button([^>]*)>((?:(?!<button)[\s\S])*?)<\/button>/g)].find(b => b[2]!.endsWith("Practicar"));
			assert.ok(practicar, "el botón «Practicar» sigue ahí");
			assert.doesNotMatch(practicar[1]!, /(^|\s)disabled(=|\s|$)/);
			assert.match(html, /Estudiar con el tutor/);
		});

		it("mientras no esté definida, un aviso bajo la cabecera dice que la rúbrica la dedujo el modelo; definida, desaparece", () => {
			const html = pagina({ capacidad: "", sinDefinir: true });
			assert.match(html, /data-testid="sin-definir"[^>]*>[\s\S]*?sin criterio declarado: la rúbrica la dedujo el modelo del título/);
			assert.match(html.slice(html.indexOf('data-testid="sin-definir"')), /^[\s\S]{0,600}data-origen="calculado"/);
			assert.ok(html.indexOf("</header>") < html.indexOf('data-testid="sin-definir"'), "bajo la cabecera");
			assert.doesNotMatch(pagina(), /sin-definir|sin criterio declarado/);
			// Aunque haya una Propuesta pendiente (y por eso no haya paso), la unidad sigue sin definir.
			assert.match(pagina({ sinDefinir: true, sugerencia: { capacidad: "Resolver caminos", criterio: "Lo hago sin mirar" } }), /data-testid="sin-definir"/);
			assert.doesNotMatch(pagina({ sinDefinir: true, sugerencia: { capacidad: "Resolver caminos", criterio: "Lo hago sin mirar" } }), /data-paso=/);
		});

		it("la advertencia es de una unidad que se practica: ni propuesta ni archivada la enseñan", () => {
			assert.doesNotMatch(pagina({ sinDefinir: true, estado: "propuesta" }), /sin criterio declarado/);
			assert.doesNotMatch(pagina({ sinDefinir: true, estado: "archivada" }), /sin criterio declarado/);
		});

		it("la unidad se abre en Orientar, y el paso lleva desde Inicio y la agenda a la página de la unidad", () => {
			assert.equal(pestanaInicial({ ciclo: BASE.ciclo, paso: DEFINIR }), "orientar");
			assert.match(pagina(SIN_DEFINIR), /aria-selected="true"[^>]*data-grupo="orientar"/);
			assert.deepEqual(destinoDelPaso(DEFINIR, "u1", "inicio"), { tipo: "ruta", ruta: "/unidad/u1" });
			assert.deepEqual(destinoDelPaso(DEFINIR, "u1", "unidad"), { tipo: "ruta", ruta: "/unidad/u1" });
		});
	});

	it("el panel de contexto reúne fuentes, cuadernos, notas, preguntas y conversaciones, con su recuento", () => {
		const html = panel(pagina());
		for (const [grupo, n] of [["Fuentes", 1], ["Cuadernos", 2], ["Notas", 1], ["Preguntas", 1], ["Conversaciones", 1]] as const) {
			assert.match(html, new RegExp(`data-grupo-panel="${grupo}"[\\s\\S]*?${grupo}</span><span[^>]*data-origen[^>]*>[^<]*</span><span[^>]*>${n}<`), grupo);
		}
		assert.match(html, /Relaja aristas por distancia/);
		assert.match(html, /Vincular fuente[\s\S]*Nuevo cuaderno[\s\S]*Abrir conversación/);
		assert.doesNotMatch(pagina({}, { panelAbierto: false }), /data-testid="panel-contexto"/);
	});

	it("en el panel, cada conversación enseña la fecha de la sesión: principal si su título es el de la unidad, debajo si es otro", () => {
		const c = BASE.conversaciones[0]!;
		const html = panel(pagina({ conversaciones: [
			{ ...c, id: "c1", title: "Caminos mínimos", createdAt: "2026-11-13T08:30:00", updatedAt: "2026-11-13T09:00:00" },
			{ ...c, id: "c2", title: "Dudas de Dijkstra", updatedAt: "2026-11-12T16:40:00" },
		] }));
		const fila = (id: string) => html.match(new RegExp(`<button[^>]*data-chat-id="${id}"[\\s\\S]*?</button>`))?.[0].replace(/<[^>]+>/g, "|").replace(/\|+/g, "|") ?? "";
		// Hoy es el 13 de noviembre: se abrió a las 08:30, aunque se tocó a las 09:00.
		assert.match(fila("c1"), /^\|Hoy, 08:30\|/);
		assert.doesNotMatch(fila("c1"), /Caminos mínimos/);
		assert.match(fila("c2"), /^\|Dudas de Dijkstra\|Ayer, 16:40\|/);
	});

	it("el panel dice lo que falta cuando no hay nada", () => {
		const html = panel(pagina({ notas: [], preguntas: [], conversaciones: [] }));
		assert.match(html, /Sin notas vinculadas/);
		assert.match(html, /Sin preguntas de recuperación/);
		assert.match(html, /Ninguna conversación sobre esta unidad todavía/);
	});

	it("«Abiertas» es el primer grupo del panel, con su número, y cada fila lleva símbolo, texto y, si es pasaje, fuente y página", () => {
		const abiertas: LecturaUnidad["abiertas"] = [
			{ notebookId: "nb1", blockId: "n1", symbol: "?", texto: "¿Por qué falla con pesos negativos?", cita: "", fuente: null, documentId: null, pagina: null },
			{ notebookId: "nb2", blockId: "n2", symbol: "⚠", texto: "Ojo con el empate", cita: "Relaja cada arista.", fuente: "Cormen", documentId: "d1", pagina: 4 },
		];
		const html = panel(pagina({ abiertas }));
		assert.ok(html.indexOf('data-grupo-panel="Abiertas"') < html.indexOf('data-grupo-panel="Fuentes"'), "va encima de Fuentes");
		assert.match(html, /data-grupo-panel="Abiertas"[\s\S]*?Abiertas<\/span><span[^>]*data-origen[^>]*>[^<]*<\/span><span[^>]*>2</);
		const etiqueta = (grupo: string) => html.match(new RegExp(`<details[^>]*data-grupo-panel="${grupo}"[^>]*>`))?.[0] ?? "";
		assert.ok(/\sopen(=""|\s|>)/.test(etiqueta("Abiertas")), "«Abiertas» nace desplegado");
		assert.ok(!/\sopen(=""|\s|>)/.test(etiqueta("Fuentes")), "«Fuentes» sigue plegado");
		const fila = (id: string) => html.slice(html.indexOf(`data-abierta="${id}"`)).split("</li>")[0]!;
		assert.match(fila("nb1/n1"), /href="\/cuadernos\/nb1\?nota=n1"/);
		assert.match(fila("nb1/n1"), /text-\[var\(--lh-warning\)\][^>]*>\?</);
		assert.match(fila("nb1/n1"), /line-clamp-2[^>]*>¿Por qué falla con pesos negativos\?</);
		assert.doesNotMatch(fila("nb1/n1"), /Abrir en el lector|text-xs/, "sin pasaje no hay fuente ni libro");
		assert.match(fila("nb2/n2"), />Cormen<\/span><span[^>]*>, (<!-- -->)?p\. 4</);
		assert.match(fila("nb2/n2"), /aria-label="Abrir en el lector"/);
	});

	it("sin notas abiertas, el grupo «Abiertas» no aparece, ni vacío", () => {
		const html = panel(pagina({ abiertas: [] }));
		assert.doesNotMatch(html, /Abiertas/);
		assert.match(html, /data-grupo-panel="Fuentes"/);
	});

	it("una nota tomada de un pasaje enseña su cita aunque aún no tenga texto", () => {
		const html = panel(pagina({ notas: [{ cuadernoId: "nb2", cuaderno: "Cormen", id: "n2", simbolo: null, texto: "", cita: "Dijkstra relaja cada arista una vez.", localizador: "p. 4" }] }));
		assert.match(html, /<q[^>]*>Dijkstra relaja cada arista una vez\.<\/q>/);
		assert.match(html, /\(p\. 4\)/);
	});

	it("las migas dicen de qué plan es tema; sin plan no hay migas", () => {
		assert.deepEqual(migasDeUnidad(BASE), [{ etiqueta: "Planes", ruta: "/planes" }, { etiqueta: "Dominar grafos", ruta: "/plan/p1" }, { etiqueta: "Caminos mínimos" }]);
		assert.equal(migasDeUnidad({ ...BASE, titulo: "Vectores: suma y norma" }).at(-1)?.etiqueta, "Vectores", "la miga usa el título corto");
		assert.deepEqual(migasDeUnidad({ ...BASE, plan: null }), []);
		assert.doesNotMatch(pagina(), /Subir|Bajar|Añadir al plan|Quitar del plan/);
	});

	it("la capacidad y el criterio que sugirió el tutor son el componente de A2UI (ticket 23): su sitio en la página, sin botones propios", () => {
		const html = pagina({ sugerencia: { capacidad: "Relajar aristas", criterio: "Sin mirar" } });
		assert.match(html, /data-testid="sugerencia"[\s\S]*data-a2ui-esqueleto/);
		assert.doesNotMatch(html, /El tutor sugiere|>Aceptar<|>Descartar</);
		assert.doesNotMatch(pagina(), /data-testid="sugerencia"/);
		assert.doesNotMatch(pagina({ estado: "archivada", sugerencia: { capacidad: "x", criterio: "y" } }), /data-testid="sugerencia"/);
	});

	it("cada conversación enseña lo que dejó su resumen, o por qué no lo tiene (ticket 11)", () => {
		const html = panel(pagina());
		assert.match(html, /Dijkstra con pesos negativos/);
		assert.match(html, /Quedó abierto: ¿Y Bellman-Ford\?/);
		assert.match(html, /Siguiente paso: Probarlo con pesos negativos/);
		assert.doesNotMatch(html, /anterior a los últimos mensajes/);
		const c = BASE.conversaciones[0]!;
		assert.match(pagina({ conversaciones: [{ ...c, resumenAntiguo: true }] }), /El resumen es anterior a los últimos mensajes/);
		assert.match(pagina({ conversaciones: [{ ...c, resumen: null }] }), /Sin resumen todavía[^<]*«Resumir ahora»/);
		const fallo = pagina({ conversaciones: [{ ...c, resumen: null, resumenError: "El modelo no respondió" }] });
		assert.match(fallo, /El modelo no respondió/);
		assert.doesNotMatch(fallo, /Sin resumen todavía/);
	});
});
