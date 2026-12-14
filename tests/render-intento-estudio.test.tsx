/**
 * La pantalla de intento dedicada del armazón de estudio (ticket 06), pintada
 * en estático: el intento de la lectura del plugin dentro, marcado fuera.
 */
import React from "react";
(globalThis as Record<string, unknown>).React = React;

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { PantallaConfianzaEstudio, PantallaIntentoEstudio, destinoDeVuelta, rutaIntento, rutaPracticar } from "../components/estudio/intento.tsx";
import { sinBarraLateral } from "../components/estudio/barra-lateral.tsx";
import type { LecturaIntento } from "../components/estudio/tipos.ts";

const nada = () => {};
const acciones = { escribir: nada, congelar: nada, pista: nada, verReferencia: nada, pedirContraste: nada, abandonar: nada, autoevaluar: nada, discutir: nada, salir: nada };

const ABIERTO: LecturaIntento = {
	titulo: "Caminos mínimos", sinDefinir: false, registrosSinVigencia: [],
	attempt: { id: "a1", unitId: "u1", taskKind: "libre", status: "open", confidence: 60, cueLevel: 1, answer: "Usa una cola", judgments: [], grades: [] },
	prompt: "Explica por qué Dijkstra no admite pesos negativos.",
	cues: ["Piensa en cuándo se fija una distancia."],
	reference: null,
	rubric: null,
};
const CONGELADO: LecturaIntento = {
	...ABIERTO,
	attempt: { ...ABIERTO.attempt, status: "frozen", answer: "Porque no revisa distancias fijadas.", judgments: [{ fidelity: 2, failureType: "precision", rationale: "Le falta el porqué." }] },
	cues: ["c1", "c2", "c3", "c4", "c5"],
	reference: "Porque fija distancias definitivas y un peso negativo podría mejorarlas.",
	rubric: ["Distancias definitivas", "Contraejemplo"],
};

const intento = (i: LecturaIntento, extra: Partial<React.ComponentProps<typeof PantallaIntentoEstudio>> = {}) =>
	renderToStaticMarkup(<PantallaIntentoEstudio intento={i} borrador={i.attempt.answer} ocupado={false} mensaje={null} error={null} acciones={acciones} {...extra} />);

/** Nada que lleve a una fuente ni a otra parte de la app mientras dura el intento. */
function sinFuentes(html: string) {
	for (const fuera of ["Biblioteca", "Abrir la fuente", "/plugins/estudio", "Cuadernos", "data-sidebar", "<a "]) assert.doesNotMatch(html, new RegExp(fuera), fuera);
}

describe("PantallaIntentoEstudio", () => {
	it("la matemática de la consigna, las pistas y la referencia se pinta con KaTeX", () => {
		const mates = { ...ABIERTO, prompt: "Proyecta $b$ sobre $W \\subseteq \\mathbb{R}^n$.", cues: ["Piensa en $A^T A$."] };
		const html = intento(mates);
		assert.match(html, /class="katex"/);
		assert.doesNotMatch(html, /\$b\$/, "sin dólares a la vista");
	});

	it("la respuesta se escribe en un editor que pinta el Markdown al instante: ya no hay vista previa aparte", () => {
		for (const borrador of ["Sin fórmulas", "Sea $x \\in W$"]) {
			const html = intento(ABIERTO, { borrador });
			assert.doesNotMatch(html, /vista-previa-respuesta|Así se verá/);
			assert.match(html, /<div id="respuesta" role="textbox" aria-multiline="true" aria-label="Tu respuesta"/);
		}
	});

	it("las rutas de practicar e intento no pintan la barra lateral; el resto, sí", () => {
		assert.equal(sinBarraLateral("/practicar/u1"), true);
		assert.equal(sinBarraLateral("/intento/a1"), true);
		for (const ruta of ["/", "/unidad/u1", "/chat/c1", "/progreso", null]) assert.equal(sinBarraLateral(ruta), false, String(ruta));
	});

	it("la confianza se declara antes de ver la tarea", () => {
		const html = renderToStaticMarkup(<PantallaConfianzaEstudio titulo="Caminos mínimos" confianza={50} ocupado={false} mensaje={null} error={null} acciones={{ cambiar: nada, empezar: nada, salir: nada }} />);
		assert.match(html, /Caminos mínimos/);
		assert.match(html, /<input[^>]*type="range"[^>]*aria-label="Confianza antes de empezar"/);
		assert.match(html, /<li[^>]*aria-current="step"[^>]*>.*Confianza<\/li>/);
		assert.match(html, />Empezar<\/button>/);
		assert.doesNotMatch(html, /Dijkstra no admite/);
		sinFuentes(html);
	});

	it("mientras prepara la tarea, espera y lo dice", () => {
		const html = renderToStaticMarkup(<PantallaConfianzaEstudio titulo="X" confianza={50} ocupado mensaje="El modelo está preparando la tarea…" error={null} acciones={{ cambiar: nada, empezar: nada, salir: nada }} />);
		assert.match(html, /<button[^>]*disabled=""[^>]*>Empezar/);
		assert.match(html, /El modelo está preparando la tarea…/);
	});

	it("un intento abierto pide la respuesta sin fuente, con pistas y sin referencia", () => {
		const html = intento(ABIERTO);
		assert.match(html, /data-pantalla="intento"/);
		assert.match(html, /<li[^>]*aria-current="step"[^>]*>.*Respuesta<\/li>/);
		assert.match(html, /Confianza declarada: 60(<!-- -->)? %/);
		assert.match(html, /Explica por qué Dijkstra no admite pesos negativos\./);
		assert.match(html, /Piensa en cuándo se fija una distancia\./);
		assert.match(html, /<div id="respuesta" role="textbox" aria-multiline="true" aria-label="Tu respuesta"[^>]*><p>Usa una cola<\/p><\/div>/);
		assert.doesNotMatch(html, /<textarea/);
		for (const boton of ["Terminar y comparar", "Necesito una pista", "Me rindo: ver la referencia", "Abandonar", "Salir y seguir luego"]) assert.match(html, new RegExp(`>${boton}</button>`), boton);
		assert.doesNotMatch(html, /Referencia|Discutir/);
		sinFuentes(html);
	});

	it("con todas las pistas pedidas o tras ver la referencia, esos botones se apagan", () => {
		assert.match(intento({ ...ABIERTO, attempt: { ...ABIERTO.attempt, cueLevel: 5 } }), /disabled=""[^>]*>Necesito una pista/);
		assert.match(intento({ ...ABIERTO, attempt: { ...ABIERTO.attempt, cueLevel: 6 } }), /disabled=""[^>]*>Me rindo: ver la referencia/);
	});

	it("un intento congelado contrasta respuesta y referencia, muestra el fallo del modelo como lectura y pide la valoración", () => {
		const html = intento(CONGELADO);
		assert.match(html, /<li[^>]*aria-current="step"[^>]*>.*Valoración<\/li>/);
		assert.match(html, /Tu respuesta[\s\S]*Porque no revisa distancias fijadas\./);
		assert.match(html, /Referencia[\s\S]*Porque fija distancias definitivas/);
		assert.match(html, /Contraejemplo/);
		assert.match(html, /Contraste del modelo[\s\S]*Incompleto · fallo de precisión\.[\s\S]*Le falta el porqué\./);
		// El selector llega sin elegir; la lista y la elección se comprueban montado, en select-estudio.test.tsx.
		assert.match(html, /<button(?=[^>]*role="combobox")(?=[^>]*aria-label="Tipo de fallo")/);
		for (const f of ["No lo tenía", "Errores importantes", "Incompleto", "Completo"]) assert.match(html, new RegExp(`>${f}</button>`), f);
		assert.doesNotMatch(html, /¿Lo aplicaste\?/);
		assert.doesNotMatch(html, /<textarea/);
		assert.match(html, />.*Discutir con el tutor<\/button>/);
		sinFuentes(html);
	});

	it("en el intento congelado las dos columnas llevan min-w-0 y la referencia va envuelta, para que la rúbrica no se salga de su celda y el contraste no se solape", () => {
		const html = intento(CONGELADO);
		const secciones = html.match(/<section class="min-w-0">/g) ?? [];
		assert.equal(secciones.length, 2, "tu respuesta y referencia");
		assert.match(html, /Referencia<\/h2><div>(?!<h)/, "la referencia no cuelga directa de la celda");
		assert.doesNotMatch(html, /Referencia<\/h2><div class="size-full/);
	});

	it("junto a la rúbrica avisa de que el modelo la dedujo del título mientras la unidad esté sin definir, y no antes de verla ni después", () => {
		const aviso = /data-aviso="sin-definir"[^>]*><span>sin criterio declarado: la rúbrica la dedujo el modelo del título<\/span>/;
		const html = intento({ ...CONGELADO, sinDefinir: true });
		assert.match(html, /aria-label="Rúbrica"[\s\S]*Contraejemplo[\s\S]*data-aviso="sin-definir"/, "va tras la rúbrica, dentro de la referencia");
		assert.match(html, aviso);
		assert.match(html.slice(html.indexOf("data-aviso")), /data-origen="calculado"/);
		assert.doesNotMatch(intento(CONGELADO), /sin-definir|sin criterio declarado/, "con la unidad definida, nada");
		assert.doesNotMatch(intento({ ...ABIERTO, sinDefinir: true }), /sin criterio declarado/, "sin rúbrica a la vista, nada");
		assert.match(intento({ ...CONGELADO, sinDefinir: true }), /<h2[^>]*>Contraste del modelo<\/h2>\s*<span[^>]*data-origen="lectura-del-modelo"/, "el contraste sigue siendo lectura del modelo");
	});

	it("señala junto a la consigna, como Calculado y sin bloquear nada, que la tarea se generó sobre registros retirados o sustituidos", () => {
		const aviso = /data-aviso="sin-vigencia"[^>]*><span>([^<]*)<\/span><span[^>]*data-origen="calculado"/;
		assert.doesNotMatch(intento(ABIERTO), /sin-vigencia/, "con todo vigente, nada");
		const retirado = intento({ ...ABIERTO, registrosSinVigencia: [{ id: "H-1", estado: "retirado", sustituidoEl: null }] });
		assert.equal(aviso.exec(retirado)?.[1], "Esta tarea se generó sobre un registro que ya no está en la base (retirado).");
		assert.match(retirado, /Explica por qué Dijkstra[\s\S]*data-aviso="sin-vigencia"/, "va tras la consigna");
		const sustituido = intento({ ...CONGELADO, registrosSinVigencia: [{ id: "H-2", estado: "sustituido", sustituidoEl: "2026-12-03T10:00:00.000Z" }] });
		assert.equal(aviso.exec(sustituido)?.[1], "Esta tarea se generó sobre un hecho sustituido el 03/12/2026.");
		assert.equal(aviso.exec(intento({ ...ABIERTO, registrosSinVigencia: [{ id: "H-2", estado: "sustituido", sustituidoEl: null }] }))?.[1], "Esta tarea se generó sobre un hecho sustituido.");
		const varios = intento({ ...ABIERTO, registrosSinVigencia: [
			{ id: "H-1", estado: "retirado", sustituidoEl: null }, { id: "H-3", estado: "retirado", sustituidoEl: null }, { id: "H-2", estado: "sustituido", sustituidoEl: "2026-12-03T10:00:00.000Z" },
		] });
		assert.match(varios, /Esta tarea se generó sobre 2 registros que ya no están en la base \(retirados\)\./);
		assert.match(varios, /Esta tarea se generó sobre un hecho sustituido el 03\/12\/2026\./);
		assert.match(sustituido, /data-aviso="sin-vigencia"/, "también con el intento ya congelado");
	});

	it("indica el Origen de cada bloque y pone la lectura del modelo junto al selector, sin rellenarlo", () => {
		const html = intento(CONGELADO);
		assert.match(html, /<h2[^>]*>Contraste del modelo<\/h2>\s*<span[^>]*data-origen="lectura-del-modelo"[^>]*>Lectura del modelo<\/span>/);
		assert.match(html, /<h2[^>]*>Tu valoración<\/h2>\s*<span[^>]*data-origen="tuyo"[^>]*>Tuyo<\/span>/);
		assert.match(html, /Tipo de fallo[\s\S]*El modelo lee: fallo de precisión/);
		assert.match(html, /<button(?=[^>]*role="combobox")(?=[^>]*aria-label="Tipo de fallo")[^>]*>[\s\S]*?Sin elegir/);
		assert.doesNotMatch(html, /data-slot="select-value"[^>]*>Precisión/);
	});

	it("sin lectura de fallo del modelo, no hay nada junto al selector", () => {
		const html = intento({ ...CONGELADO, attempt: { ...CONGELADO.attempt, judgments: [{ fidelity: 2, failureType: null, rationale: "Bien." }] } });
		assert.doesNotMatch(html, /El modelo lee/);
	});

	it("un caso aplicado pide también si se aplicó", () => {
		assert.match(intento({ ...CONGELADO, attempt: { ...CONGELADO.attempt, taskKind: "aplicada" } }), /¿Lo aplicaste\?[\s\S]*Sin pistas/);
	});

	describe("sin contraste del modelo", () => {
		const SIN_CONTRASTE = { ...CONGELADO, attempt: { ...CONGELADO.attempt, judgments: [] } };

		it("avisa en el sitio del contraste, ofrece pedirlo y deja valorar igualmente", () => {
			const html = intento(SIN_CONTRASTE);
			assert.match(html, /role="alert"|data-aviso="sin-contraste"/);
			assert.match(html, /Este intento no tiene contraste del modelo\. Puedes pedirlo otra vez o valorarlo sin él\./);
			assert.match(html, /<button[^>]*>Pedir el contraste<\/button>/);
			assert.match(html, />Completo<\/button>/);
		});

		it("mientras se pide, el botón lo dice y está desactivado", () => {
			const html = intento(SIN_CONTRASTE, { pidiendoContraste: true });
			assert.match(html, /<button[^>]*disabled[^>]*>Pidiendo el contraste…<\/button>/);
			assert.doesNotMatch(html, />Pedir el contraste</);
		});

		it("con el contraste, o ya valorado, ni aviso ni botón", () => {
			for (const con of [CONGELADO, { ...SIN_CONTRASTE, attempt: { ...SIN_CONTRASTE.attempt, status: "graded" as const, grades: [{ fidelity: 3, use: null, failureType: null }] } }]) {
				const html = intento(con);
				assert.doesNotMatch(html, /sin-contraste|Pedir el contraste|Este intento no tiene contraste/);
			}
		});

		it("un intento abierto no lo ofrece", () => {
			assert.doesNotMatch(intento(ABIERTO), /Pedir el contraste/);
		});
	});

	it("un intento valorado muestra la valoración, vuelve a la unidad y se puede discutir", () => {
		const html = intento({ ...CONGELADO, attempt: { ...CONGELADO.attempt, status: "graded", grades: [{ fidelity: 3, use: null, failureType: null }] } });
		assert.match(html, /Tu valoración: Completo\.[\s\S]*data-origen="tuyo"[^>]*>Tuyo</);
		assert.match(html, />Volver a la unidad<\/button>/);
		assert.match(html, />.*Discutir con el tutor<\/button>/);
		assert.doesNotMatch(html, /aria-label="Fidelidad"/);
	});

	it("un intento valorado ofrece «Corregir mi valoración» sin abrir el formulario; uno congelado no", () => {
		const valorado = { ...CONGELADO, attempt: { ...CONGELADO.attempt, status: "graded" as const, grades: [{ fidelity: 3, use: null, failureType: null }] } };
		const html = intento(valorado);
		assert.match(html, />Corregir mi valoración<\/button>/);
		assert.doesNotMatch(html, /aria-label="Fidelidad"|Valoración anterior conservada|Valoración actual/);
		assert.doesNotMatch(intento(CONGELADO), /Corregir mi valoración/);
	});

	it("tras una Corrección, la valoración anterior sigue a la vista como tuya y el juicio del modelo, como lectura", () => {
		const grades = [{ fidelity: 1, use: null, failureType: "precision" as const }, { fidelity: 3, use: null, failureType: null }];
		const html = intento({ ...CONGELADO, attempt: { ...CONGELADO.attempt, status: "graded", grades } });
		assert.match(html, /Tu valoración: Completo\./);
		assert.match(html, /Valoración anterior conservada: Errores importantes · fallo de precisión\.[\s\S]*data-origen="tuyo"[^>]*>Tuyo</);
		assert.match(html, /Contraste del modelo[\s\S]*Incompleto · fallo de precisión\./);
		assert.doesNotMatch(html, /Valoración anterior conservada[\s\S]*Valoración anterior conservada/, "una sola anterior");
		assert.doesNotMatch(intento({ ...CONGELADO, attempt: { ...CONGELADO.attempt, status: "graded", grades: grades.slice(1) } }), /Valoración anterior conservada/);
	});

	it("lanzado desde el inicio, vuelve al inicio (ticket 07); el destino solo admite rutas de la app", () => {
		const valorado = { ...CONGELADO, attempt: { ...CONGELADO.attempt, status: "graded" as const, grades: [{ fidelity: 3, use: null, failureType: null }] } };
		assert.match(intento(valorado, { volver: "/" }), />Volver al inicio<\/button>/);
		const confianza = renderToStaticMarkup(<PantallaConfianzaEstudio titulo="x" confianza={50} ocupado={false} mensaje={null} error={null} volver="/" acciones={{ cambiar: nada, empezar: nada, salir: nada }} />);
		assert.match(confianza, />Volver al inicio<\/button>/);
		assert.equal(rutaPracticar("u1", { volver: "/" }), "/practicar/u1?volver=%2F");
		assert.equal(rutaIntento("a1", { volver: "/" }), "/intento/a1?volver=%2F");
		assert.equal(rutaIntento("a1"), "/intento/a1");
		for (const fuera of ["//ejemplo.com", "/\\ejemplo.com", "https://ejemplo.com", "javascript:alert(1)", ""]) {
			assert.equal(destinoDeVuelta(fuera), null, fuera);
			assert.equal(rutaIntento("a1", { volver: fuera }), "/intento/a1", fuera);
		}
		assert.equal(destinoDeVuelta("/unidad/u1"), "/unidad/u1");
	});

	it("tras ver la referencia antes de terminar, lo deja dicho", () => {
		assert.match(intento({ ...CONGELADO, attempt: { ...CONGELADO.attempt, cueLevel: 6 } }), /cuenta como no recuperado/);
	});

	it("un intento abandonado no se discute ni se valora", () => {
		const html = intento({ ...ABIERTO, attempt: { ...ABIERTO.attempt, status: "abandoned" } });
		assert.match(html, /Abandonaste este intento/);
		assert.doesNotMatch(html, /Discutir|<textarea|Terminar y comparar/);
	});

	it("mientras una operación está en curso, los controles esperan y se dice qué pasa", () => {
		const html = intento(ABIERTO, { ocupado: true, mensaje: "Respuesta terminada; ya no se puede cambiar. El modelo está preparando el contraste…" });
		assert.match(html, /role="textbox"[^>]*aria-label="Tu respuesta"[^>]*aria-disabled="true"/);
		assert.match(html, /disabled=""[^>]*>Terminar y comparar/);
		assert.match(html, /El modelo está preparando el contraste…/);
	});

	it("no muestra el grafo ni el conmutador de práctica", () => {
		for (const html of [intento(ABIERTO), intento(CONGELADO)]) {
			for (const fuera of ["home-mode-switch", "Graph", "Chains", "new-session-practice"]) assert.doesNotMatch(html, new RegExp(fuera), fuera);
		}
	});
});
