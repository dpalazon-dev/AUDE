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
	it("ya no es un botón de la cabecera: vive en el menú «…» (se prueba montado en unidad-montada-estudio.test.tsx)", () => {
		assert.doesNotMatch(pagina(), />Ver en Conocimiento</);
		assert.match(pagina(), /aria-label="Más acciones de la unidad"/);
		assert.match(pagina({ estado: "archivada" }), /aria-label="Más acciones de la unidad"/);
	});
});

describe("el Requisito en la página de la unidad (ticket 27)", () => {
	const ANTES = [{ id: "u0", titulo: "Grafos básicos", estado: "activa" as const }];
	it("sin nada anotado no se pinta (ni «Nada anotado»): se ofrece desde el menú «…»", () => {
		for (const estado of ["activa", "propuesta", "archivada"] as const) assert.doesNotMatch(pagina({ estado }), /data-testid="requisito"|Conviene trabajar antes|Nada anotado/, estado);
	});

	it("con requisito anotado aparece en una unidad activa y propuesta, y no en una archivada", () => {
		assert.match(pagina({ requiere: ANTES }), /data-testid="requisito"[\s\S]*Conviene trabajar antes[\s\S]*Grafos básicos/);
		assert.match(pagina({ estado: "propuesta", requiere: ANTES }), /data-testid="requisito"/);
		assert.doesNotMatch(pagina({ estado: "archivada", requiere: ANTES }), /data-testid="requisito"/);
	});

	it("una propuesta del tutor sobre el requisito se ve aunque no haya nada anotado, con su autoría", () => {
		const html = pagina({ propuestaRequisito: { requiere: ANTES, motivo: "Parte de ahí" } });
		assert.match(html, /data-testid="propuesta-requisito"[\s\S]*Grafos básicos[\s\S]*Lectura del modelo · del tutor/);
	});
});

describe("Origen de cada bloque de la Unidad: solo lo que dedujo el modelo lleva etiqueta", () => {
	it("ningún bloque de la persona lleva «Tuyo» ni «Calculado», en ninguna parte de la página ni del panel", () => {
		for (const pestana of ["orientar", "exponer", "reconstruir", "mantener"] as const) {
			const html = en(pestana, { volcado: { texto: "Sé", fecha: "2026-11-12T09:00:00.000Z", origen: "pagina" }, paso: { tipo: "reconstruir", accion: "Reconstruye sin mirar", motivo: "Capturaste 4 notas", boton: "Empezar reconstrucción" } });
			assert.doesNotMatch(html, /data-origen="(tuyo|calculado)"|>Tuyo<|>Calculado</, pestana);
		}
	});

	it("«Cómo se calcula» sigue plegado donde algo se calcula, sin etiqueta", () => {
		assert.match(en("reconstruir"), /Pendiente de reconstruir<\/h2>[\s\S]*data-como-se-calcula/);
		assert.match(en("mantener"), /Evidencia<\/h2>[\s\S]*data-como-se-calcula/);
	});

	it("la sugerencia y la propuesta del tutor son lectura del modelo, con su autoría", () => {
		const html = pagina({ sugerencia: { capacidad: "Resolver caminos", criterio: "Lo hago sin mirar" } });
		assert.match(html, /data-testid="sugerencia"[\s\S]*?data-origen="lectura-del-modelo"[^>]*>Lectura del modelo · del tutor</);
		assert.match(pagina({ estado: "propuesta" }), /El tutor propuso esta unidad[\s\S]*?data-origen="lectura-del-modelo"[^>]*>Lectura del modelo · del tutor</);
	});

	it("el resumen de una conversación es lectura del modelo; la conversación en sí, no", () => {
		const html = panel(pagina());
		assert.match(html, /data-chat-id="c1"[\s\S]*?data-origen="lectura-del-modelo"[^>]*>Lectura del modelo · del tutor<\/span><\/span>\s*<span[^>]*>Dijkstra con pesos negativos/);
		const sinResumen = panel(pagina({ conversaciones: [{ ...BASE.conversaciones[0]!, resumen: null }] }));
		assert.doesNotMatch(sinResumen, /data-origen/);
	});
});

describe("PaginaUnidadEstudio", () => {
	it("pinta título en serifa, «Qué podrás hacer» y «Cómo lo sabrás», sin «Objetivo» y sin pastilla de estado", () => {
		const html = pagina();
		assert.match(html, /<h1[^>]*font-title[^>]*>Caminos mínimos<\/h1>/);
		assert.match(html, /<b[^>]*>Qué podrás hacer:<\/b> Explicar por qué Dijkstra encuentra el camino más corto/);
		assert.match(html, /<b[^>]*>Cómo lo sabrás:<\/b>[^<]*<\/b>?[\s\S]*?Lo demuestro sin mirar sobre un grafo nuevo|Cómo lo sabrás:<\/b> Lo demuestro sin mirar sobre un grafo nuevo/);
		assert.doesNotMatch(html, /Objetivo|Sabrás que puedes cuando|sin escribir/, "«Objetivo» es del Plan");
		assert.doesNotMatch(html, /estado-unidad|Estado de la unidad|En progreso|Sin empezar/, "«Estudiar» ya dice si hay algo en marcha");
		assert.doesNotMatch(html, /subtitulo-unidad/, "sin «:» no hay subtítulo");
		// Lo que aún no está escrito no se pinta.
		const sinCapacidad = pagina({ capacidad: "", criterio: "" });
		assert.doesNotMatch(sinCapacidad, /Qué podrás hacer|Cómo lo sabrás/);
		assert.match(pagina({ capacidad: "", criterio: "Lo demuestro" }), /Cómo lo sabrás/);
		assert.doesNotMatch(pagina({ capacidad: "", criterio: "Lo demuestro" }), /Qué podrás hacer/);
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

	it("del ciclo solo se ve la parte en curso, sin números, con su estado como texto accesible; las demás se despliegan a petición", () => {
		const html = pagina();
		assert.match(html, /data-ciclo-plegado[\s\S]*<h2 id="parte-orientar" data-grupo="orientar" data-estado="pendiente"[^>]*>Orientar<span class="sr-only">, Pendiente<\/span><\/h2>/);
		assert.match(html, /<button[^>]*aria-expanded="false"[^>]*>Ver otras partes de la unidad<\/button>/);
		assert.doesNotMatch(html, /role="tab"|role="tablist"/, "las cuatro, solo al desplegar");
		assert.doesNotMatch(html, /Exponer y capturar<\/h2>|Reconstruir y contrastar|Mantener y usar/);
		assert.doesNotMatch(html, />[1-4]<\/span><span>/, "sin números que sugieran orden");
		assert.match(en("mantener"), /<h2 id="parte-mantener"[^>]*>Mantener y usar<span class="sr-only">, Hecho<\/span>/);
		assert.match(html, /aria-labelledby="parte-orientar"/);
	});

	it("se abre en la pestaña del paso propuesto; sin paso, en la primera pendiente o sin empezar", () => {
		const paso = (tipo: "volcado" | "reconstruir" | "repasar" | "tutor" | "decidir") => ({ tipo, accion: "", motivo: "", boton: "" });
		assert.equal(pestanaInicial({ ciclo: BASE.ciclo, paso: paso("repasar") }), "mantener");
		assert.equal(pestanaInicial({ ciclo: BASE.ciclo, paso: paso("reconstruir") }), "reconstruir");
		assert.equal(pestanaInicial({ ciclo: BASE.ciclo, paso: paso("tutor") }), "exponer");
		assert.equal(pestanaInicial({ ciclo: BASE.ciclo, paso: paso("volcado") }), "orientar");
		assert.equal(pestanaInicial({ ciclo: { orientar: "hecho", exponer: "hecho", reconstruir: "pendiente", mantener: "vacio" }, paso: null }), "reconstruir");
		assert.equal(pestanaInicial({ ciclo: { orientar: "hecho", exponer: "hecho", reconstruir: "hecho", mantener: "vacio" }, paso: null }), "mantener");
		assert.match(pagina({ paso: paso("repasar") }), /data-pestana="mantener"/);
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

	it("exponer: sus cuadernos con enlace a su editor; sin cuadernos no hay sección (se crean desde el panel)", () => {
		const html = en("exponer");
		assert.match(html, /Cuadernos<\/h2>/);
		assert.match(html, /href="\/cuadernos\/nb1"[^>]*>[\s\S]*?Dijkstra[\s\S]*?1 nota, 1 pregunta/);
		assert.match(html, /href="\/cuadernos\/nb2"[^>]*>[\s\S]*?Cuaderno sin título[\s\S]*?0 notas</);
		assert.doesNotMatch(html, /Cuaderno libre|Nota de fuente|Síntesis/);
		const sin = en("exponer", { cuadernos: [] });
		assert.doesNotMatch(sin, /Cuadernos<\/h2>|Ningún cuaderno vinculado/);
		assert.match(panel(sin), /aria-label="Nuevo cuaderno"/);
		assert.doesNotMatch(panel(en("exponer", { cuadernos: [], estado: "archivada" })), /aria-label="Nuevo cuaderno"/);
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

	it("mantener: la etapa como descripción de la evidencia, con su regla plegada y el próximo repaso, sin etiqueta", () => {
		const html = en("mantener");
		const bloque = html.slice(html.indexOf('data-bloque="evidencia"'), html.indexOf('data-bloque="practica"'));
		assert.doesNotMatch(bloque, /data-origen/);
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

	it("mantener: sin intentos valorados pero con repaso fijado dice «sin evidencia» y no un nivel", () => {
		const html = en("mantener", { intentos: [], preguntas: [], etapa: { kind: "nueva", label: "Sin practicar", days: null }, proximoRepaso: "2026-11-20", traza: [] });
		const bloque = html.slice(html.indexOf('data-bloque="evidencia"'), html.indexOf('data-bloque="practica"'));
		assert.match(bloque, /data-testid="etapa-unidad">Sin evidencia</);
		assert.doesNotMatch(bloque, /Sin practicar|data-traza/);
		assert.match(bloque, /Sin intentos valorados todavía/);
	});

	it("mantener: sin nada que enseñar se dice una sola vez, sin bloques vacíos ni contadores a cero", () => {
		const html = en("mantener", { intentos: [], preguntas: [], etapa: { kind: "nueva", label: "Sin practicar", days: null }, proximoRepaso: null, traza: [], cobertura: BASE.cobertura.map(c => ({ ...c, intentos: 0 })), ayuda: [] });
		assert.match(html, /Aquí verás tu próximo repaso, tus preguntas de recuperación y tus intentos cuando practiques\./);
		assert.doesNotMatch(html, /data-bloque="(evidencia|cobertura|ayuda)"|Preguntas de recuperación<|Intentos<\/h2>|Sin intentos|Sin programar|Ninguna pregunta/);
	});

	describe("actividad y ayuda (ticket 33)", () => {
		const bloque = (html: string, id: string) => {
			const desde = html.indexOf(`data-bloque="${id}"`);
			assert.ok(desde >= 0, `falta el bloque ${id}`);
			const fin = html.indexOf("</section>", desde);
			return html.slice(desde, fin);
		};
		const texto = (html: string) => html.replace(/<[^>]+>/g, "").replace(/\s+/g, " ");

		it("la cobertura dice qué se ha practicado, como actividad y con su regla plegada", () => {
			const html = bloque(en("mantener"), "cobertura");
			assert.match(html, /^[\s\S]*Tipos de tarea practicados<\/h2>/);
			assert.doesNotMatch(html, /data-origen/);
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

		it("sin intentos terminados la cobertura no se pinta (ni seis «sin practicar» ni un aviso de vacío)", () => {
			const cero = BASE.cobertura.map(c => ({ ...c, intentos: 0 }));
			const html = en("mantener", { cobertura: cero, ayuda: [] });
			assert.doesNotMatch(html, /data-bloque="cobertura"|data-tarea=|Sin intentos terminados/);
		});

		it("la ayuda describe cada intento, del más reciente al más antiguo, y resume sin puntuar", () => {
			const html = bloque(en("mantener"), "ayuda");
			assert.match(html, /^[\s\S]*Ayuda en tus intentos<\/h2>/);
			assert.doesNotMatch(html, /data-origen/);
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

		it("sin intentos terminados la ayuda no se pinta", () => {
			const html = en("mantener", { cobertura: BASE.cobertura.map(c => ({ ...c, intentos: 0 })), ayuda: [] });
			assert.doesNotMatch(html, /data-bloque="ayuda"|Ayuda en tus intentos/);
		});
	});

	it("mantener: forma de practicar e intentos, sin etiqueta de origen", () => {
		const html = en("mantener");
		assert.match(html, /Se practica<\/dt><dd[^>]*>Según el tipo: ejecutar/);
		assert.doesNotMatch(html.slice(html.indexOf('data-bloque="practica"'), html.indexOf("Intentos</h2>")), /data-origen/);
		assert.match(html, /Intentos<\/h2>/);
		assert.match(html, /Reconstrucción libre, <span[^>]*>Completo/);
		assert.match(html, /Caso aplicado, <span[^>]*>Abandonado/);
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
		assert.doesNotMatch(en("reconstruir", { fuentes: [] }), /Pendiente de reconstruir|Nada capturado pendiente/, "sin nada pendiente no hay sección");
	});

	it("tipo, práctica, Conocimiento, espacio y archivar viven en «…»; no hay pastilla de estado ni selectores a la vista", () => {
		const html = pagina({}, { espacios: [{ id: "a1", name: "Grafos" }] });
		assert.match(html, /aria-label="Más acciones de la unidad"/);
		assert.doesNotMatch(html, /Estado de la unidad|data-testid="estado-unidad"/);
		assert.doesNotMatch(html, /<select/);
		assert.doesNotMatch(html, /Archivar unidad/);
	});

	it("una unidad propuesta se puede confirmar o archivar", () => {
		const html = pagina({ estado: "propuesta" });
		assert.match(html, /El tutor propuso esta unidad/);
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

	it("una sola acción principal: el paso propuesto hasta que se hace; después, estudiar con el tutor (o practicar, en las partes de práctica)", () => {
		const primaria = /bg-primary text-primary-foreground[^"]*"[^>]*>(?:<svg[\s\S]*?<\/svg>)?([^<]+)</g;
		const dominantes = (html: string) => [...html.slice(0, html.indexOf('data-pestana='))
			.matchAll(primaria)].map(m => m[1]);
		const volcado = { tipo: "volcado" as const, accion: "Escribe lo que ya sabes", motivo: "Sin volcado", boton: "Empezar a escribir" };
		// Sin paso: el tutor, también en Orientar.
		assert.deepEqual(dominantes(en("exponer")), ["Estudiar con el tutor"]);
		assert.deepEqual(dominantes(en("orientar")), ["Estudiar con el tutor"]);
		assert.deepEqual(dominantes(en("mantener")), ["Practicar"]);
		// Con paso: el paso manda y el tutor pasa a secundario.
		assert.deepEqual(dominantes(en("exponer", { paso: { tipo: "repasar", accion: "Repasa", motivo: "Toca", boton: "Repasar" } })), ["Repasar"]);
		assert.deepEqual(dominantes(en("exponer", { paso: volcado })), ["Empezar a escribir"]);
		// Escribir lo que ya sabes, con el editor a la vista: su «Confirmar y continuar» es el primario, no el tutor.
		const orientar = en("orientar", { paso: volcado });
		assert.deepEqual(dominantes(orientar), []);
		assert.match(orientar, /bg-primary[^>]*>Confirmar y continuar<\/button>/);
		assert.match(orientar, /data-variant="outline"[^>]*>(?:<svg[\s\S]*?<\/svg>)Estudiar con el tutor</);
		// El paso de hablar con el tutor es el botón de la cabecera: no se repite en una tarjeta.
		const tutor = en("exponer", { paso: { tipo: "tutor", accion: "Estudia con el tutor", motivo: "Tienes el volcado pero ninguna fuente", boton: "Estudiar con el tutor" } });
		assert.deepEqual(dominantes(tutor), ["Estudiar con el tutor"]);
		assert.doesNotMatch(tutor, /data-paso=/);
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
		assert.match(html, /<div id="volcado" role="textbox" aria-multiline="true" aria-label="Volcado inicial"/);
		assert.doesNotMatch(html, /<textarea/);
		assert.match(html, />Lo que ya sabes</, "el nombre llano del volcado, sin número");
		assert.doesNotMatch(html, /Lo que sabía antes|1\. /);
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
		// Plegada hasta que se enfoca el editor (o mientras un menú suyo está abierto): los controles, a la periferia.
		assert.match(barra, /role="toolbar"[^>]*class="hidden [^"]*group-focus-within\/volcado:flex[^"]*has-\[\[data-state=open\]\]:flex"/);
		for (const nombre of ["Negrita", "Cursiva", "Subrayado", "Tachado", "Código", "Lista con viñetas", "Lista numerada", "Enlace", "Deshacer", "Rehacer", "Estilo del párrafo"]) {
			assert.match(barra, new RegExp(`aria-label="${nombre}" title="${nombre}"`), nombre);
		}
	});

	it("orientar con volcado: lo muestra con su fecha y su origen, sin campo para reescribirlo", () => {
		const html = en("orientar", { volcado: { texto: "Sé que usa una cola.\n¿Y con pesos negativos?", fecha: "2026-11-12T09:00:00.000Z", origen: "sondeo" } });
		assert.match(html, />Lo que ya sabes</);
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
		const volcado = { tipo: "volcado" as const, accion: "Escribe lo que ya sabes", motivo: "Sin volcado", boton: "Empezar a escribir" };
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
			assert.doesNotMatch(pagina(SIN_DEFINIR, { panelAbierto: false }), /Siguiente paso|data-origen="calculado"/, "la tarjeta es el paso, sin rótulo ni etiqueta");
		});

		it("no bloquea nada: sigue pudiéndose practicar y estudiar con el tutor", () => {
			const html = pagina(SIN_DEFINIR);
			const practicar = [...html.matchAll(/<button([^>]*)>((?:(?!<button)[\s\S])*?)<\/button>/g)].find(b => b[2]!.endsWith("Practicar"));
			assert.ok(practicar, "el botón «Practicar» sigue ahí");
			assert.doesNotMatch(practicar[1]!, /(^|\s)disabled(=|\s|$)/);
			assert.match(html, /Estudiar con el tutor/);
		});

		it("sin definir no hay un aviso aparte ni «sin escribir»: la tarjeta del paso dice una vez lo de la rúbrica, con su acción", () => {
			const html = pagina(SIN_DEFINIR);
			assert.doesNotMatch(html, /sin-definir|sin criterio declarado|Objetivo|sin escribir|Qué podrás hacer|Cómo lo sabrás/);
			assert.equal(html.match(/la rúbrica del título/g)?.length, 1);
			// Aunque haya una Propuesta pendiente (y por eso no haya paso), no se avisa aparte.
			const conPropuesta = pagina({ sinDefinir: true, sugerencia: { capacidad: "Resolver caminos", criterio: "Lo hago sin mirar" } });
			assert.doesNotMatch(conPropuesta, /sin criterio declarado|data-paso=/);
		});

		it("la unidad se abre en Orientar, y el paso lleva desde Inicio y la agenda a la página de la unidad", () => {
			assert.equal(pestanaInicial({ ciclo: BASE.ciclo, paso: DEFINIR }), "orientar");
			assert.match(pagina(SIN_DEFINIR), /data-pestana="orientar"/);
			assert.deepEqual(destinoDelPaso(DEFINIR, "u1", "inicio"), { tipo: "ruta", ruta: "/unidad/u1" });
			assert.deepEqual(destinoDelPaso(DEFINIR, "u1", "unidad"), { tipo: "ruta", ruta: "/unidad/u1" });
		});
	});

	it("el panel de contexto es una sola lista: cada grupo con su recuento (solo si hay algo) y su «+»; sin acciones rápidas aparte", () => {
		const html = panel(pagina());
		for (const [grupo, n] of [["Fuentes", 1], ["Cuadernos", 2], ["Notas", 1], ["Preguntas", 1], ["Conversaciones", 1]] as const) {
			assert.match(html, new RegExp(`data-grupo-panel="${grupo}"[\\s\\S]*?${grupo}</span><span[^>]*>${n}<`), grupo);
		}
		assert.match(html, /Relaja aristas por distancia/);
		for (const accion of ["Vincular fuente", "Nuevo cuaderno", "Nueva nota", "Nueva pregunta"]) assert.match(html, new RegExp(`<button[^>]*aria-label="${accion}"`), accion);
		assert.doesNotMatch(html, /Acciones rápidas|Abrir conversación/, "«Estudiar con el tutor» ya abre la conversación");
		assert.doesNotMatch(html, /data-origen="tuyo"|>Tuyo</);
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

	it("el panel no pinta contadores a cero ni textos de vacío: un grupo sin nada solo ofrece su «+», y las conversaciones sin nada no aparecen", () => {
		const html = panel(pagina({ fuentes: [], cuadernos: [], notas: [], preguntas: [], conversaciones: [] }));
		assert.doesNotMatch(html, /Sin notas vinculadas|Sin preguntas de recuperación|Ninguna conversación|Ninguna fuente|Ningún cuaderno/);
		assert.doesNotMatch(html, />0</);
		assert.doesNotMatch(html, /<details/, "nada que desplegar");
		for (const grupo of ["Fuentes", "Cuadernos", "Notas", "Preguntas"]) assert.match(html, new RegExp(`data-grupo-panel="${grupo}"`), grupo);
		assert.doesNotMatch(html, /data-grupo-panel="Conversaciones"/);
		for (const accion of ["Vincular fuente", "Nuevo cuaderno", "Nueva nota", "Nueva pregunta"]) assert.match(html, new RegExp(`aria-label="${accion}"`), accion);
		// Archivada: no se añade nada a lo que ya no se trabaja.
		assert.doesNotMatch(panel(pagina({ estado: "archivada", fuentes: [], cuadernos: [], notas: [], preguntas: [] })), /aria-label="(Vincular fuente|Nuevo cuaderno|Nueva nota|Nueva pregunta)"/);
	});

	it("«Abiertas» es el primer grupo del panel, con su número, y cada fila lleva símbolo, texto y, si es pasaje, fuente y página", () => {
		const abiertas: LecturaUnidad["abiertas"] = [
			{ notebookId: "nb1", blockId: "n1", symbol: "?", texto: "¿Por qué falla con pesos negativos?", cita: "", fuente: null, documentId: null, pagina: null },
			{ notebookId: "nb2", blockId: "n2", symbol: "⚠", texto: "Ojo con el empate", cita: "Relaja cada arista.", fuente: "Cormen", documentId: "d1", pagina: 4 },
		];
		const html = panel(pagina({ abiertas }));
		assert.ok(html.indexOf('data-grupo-panel="Abiertas"') < html.indexOf('data-grupo-panel="Fuentes"'), "va encima de Fuentes");
		assert.match(html, /data-grupo-panel="Abiertas"[\s\S]*?Abiertas<\/span><span[^>]*>2</);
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
