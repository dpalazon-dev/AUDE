/**
 * `Pregunta` (catálogo `nucleo`, modo comprobar) y su plantilla compartida. `<A2uiSurface>` no se puede renderizar en
 * el servidor (`Missing getServerSnapshot`), así que se renderiza directamente la vista de nuestro componente con
 * `renderToStaticMarkup` (como render-cards.test.tsx). La plantilla es pura y el procesador carga en Node.
 */

import React from "react";
(globalThis as Record<string, unknown>).React = React;

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { DetalleDePregunta, PreguntaVista, accionDeTecla, type EstadoDeTeclado, type PreguntaVistaProps, type TeclaDePregunta } from "../components/a2ui/pregunta-vista.tsx";
import { Markdown } from "../components/a2ui/markdown.tsx";
import Superficie from "../components/a2ui/superficie.tsx";
import { accionesDePregunta, type PropsDePregunta } from "../components/a2ui/catalogo-nucleo.ts";
import { DataContext } from "@a2ui/web_core";
import { crearProcesador } from "../components/a2ui/procesador.ts";
import { PreguntaApi } from "../src/core/a2ui/nucleo.api.ts";
import { preguntaPendiente, preguntaResuelta, quizQuestionData } from "../src/core/a2ui/pregunta.ts";
import { buildAnswer } from "../src/core/question-core.ts";
import type { A2uiActionMessage } from "../src/core/a2ui/protocolo.ts";

const INPUT = {
	question: "What is $\\frac{d}{dx}\\sin x$?",
	options: [{ label: "$\\cos x$" }, { label: "$-\\cos x$" }, { label: "$\\sin x$" }],
	correctAnswer: "$\\cos x$",
	explanation: "The derivative of sine is cosine: PORQUE-CONFIDENCIAL.",
	type: "check",
	nodeId: "n",
};

const noop = () => {};
function vista(over: Partial<PreguntaVistaProps> = {}): PreguntaVistaProps {
	const root = preguntaPendiente("quiz", "call-1", INPUT)!.createSurface.components[0] as Record<string, any>;
	return {
		modo: root.modo,
		etiqueta: root.etiqueta,
		enunciado: root.enunciado,
		opciones: root.opciones,
		multiple: root.multiple,
		estado: "pendiente",
		seleccion: [],
		activa: true,
		enviando: false,
		plegada: false,
		abrir: noop,
		fijarSeleccion: noop,
		enviar: noop,
		Md: Markdown,
		...over,
	};
}

function resuelta(elegida: string[], noLoSe = false, herramienta: "quiz" | "probe" = "quiz") {
	const qd = quizQuestionData("call-1", INPUT)!;
	const answer = buildAnswer(qd, { dontKnow: noLoSe, values: elegida }, herramienta);
	const root = preguntaResuelta(herramienta, "call-1", INPUT, answer)!.createSurface.components[0] as Record<string, any>;
	return vista({ modo: root.modo, etiqueta: root.etiqueta, estado: "resuelta", resultado: root.resultado });
}

describe("Pregunta pendiente (variante C)", () => {
	const html = renderToStaticMarkup(<PreguntaVista {...vista()} />);

	it("lista numerada sin cajas, con KaTeX por el Markdown del chat", () => {
		assert.match(html, /<ol/);
		assert.equal((html.match(/<li/g) ?? []).length, 3);
		for (const n of ["1", "2", "3"]) assert.match(html, new RegExp(`<kbd[^>]*>${n}</kbd>`));
		assert.match(html, /katex/, "las fórmulas pasan por KaTeX");
		assert.equal(html.includes("$"), false, "nunca LaTeX en crudo con sus delimitadores");
	});

	it("las acciones son enlaces de texto con su tecla visible: Comprobar ⏎ y No lo sé 0", () => {
		assert.match(html, /Comprobar\s*<kbd[^>]*>Enter<\/kbd>/);
		assert.match(html, /No lo sé\s*<kbd[^>]*>0<\/kbd>/);
		assert.match(html, /data-variant="link"/);
		assert.equal(html.includes('data-variant="default"'), false, "ningún botón primario relleno");
	});

	it("Comprobar espera a que haya selección; lo elegido se marca", () => {
		assert.match(html, /<button[^>]*disabled=""[^>]*>Comprobar/);
		const marcada = renderToStaticMarkup(<PreguntaVista {...vista({ seleccion: ["$-\\cos x$"] })} />);
		assert.equal((marcada.match(/aria-pressed="true"/g) ?? []).length, 1);
		assert.doesNotMatch(marcada, /<button[^>]*disabled=""[^>]*>Comprobar/);
	});

	it("la solución nunca está en la pendiente", () => {
		const surface = JSON.stringify(preguntaPendiente("quiz", "call-1", INPUT));
		assert.equal(surface.includes("PORQUE-CONFIDENCIAL"), false);
		assert.equal(html.includes("PORQUE-CONFIDENCIAL"), false);
		assert.equal(surface.includes("resultado"), false);
		assert.equal(surface.includes("correct"), false);
	});

	it("enviando muestra «Comprobando…» y bloquea; una pregunta inactiva se ve sin acciones ni teclas", () => {
		const enviando = renderToStaticMarkup(<PreguntaVista {...vista({ seleccion: ["$\\cos x$"], enviando: true })} />);
		assert.match(enviando, /Comprobando…/);
		assert.match(enviando, /<button[^>]*disabled=""/);
		const inactiva = renderToStaticMarkup(<PreguntaVista {...vista({ activa: false })} />);
		assert.equal(inactiva.includes("Comprobar"), false);
		assert.equal(inactiva.includes("No lo sé"), false);
	});

	it("no pinta propiedades de estilo del esquema: el esquema solo lleva contenido y acciones", () => {
		const claves = Object.keys(PreguntaApi.schema.shape);
		for (const prohibida of ["color", "size", "variant", "style", "className"]) assert.equal(claves.includes(prohibida), false);
	});
});

describe("Pregunta resuelta", () => {
	it("una línea «Comprobación · Correcta: elegiste «…»», plegada", () => {
		const html = renderToStaticMarkup(<PreguntaVista {...resuelta(["$\\cos x$"])} />);
		assert.match(html, /Comprobación ·/);
		assert.match(html, /Correcta:/);
		assert.match(html, /elegiste/);
		assert.match(html, /data-state="closed"/);
		assert.equal(html.includes("<ol"), false, "plegada: sin lista de opciones");
		assert.doesNotMatch(html, /Comprobar\s*<kbd/);
	});

	it("Incorrecta lleva el veredicto en palabras y en color", () => {
		const html = renderToStaticMarkup(<PreguntaVista {...resuelta(["$\\sin x$"])} />);
		assert.match(html, /Incorrecta:/);
		assert.match(html, /text-error/);
	});

	it("«No lo sé» no dice «elegiste»", () => {
		const html = renderToStaticMarkup(<PreguntaVista {...resuelta([], true)} />);
		assert.match(html, /No lo sabías/);
		assert.equal(html.includes("elegiste"), false);
	});

	it("desplegada muestra ✓/✗ y la explicación; plegada, el detalle no está", () => {
		const v = resuelta(["$-\\cos x$"]);
		assert.equal(renderToStaticMarkup(<PreguntaVista {...v} />).includes("PORQUE-CONFIDENCIAL"), false);
		const detalle = renderToStaticMarkup(<DetalleDePregunta {...v} resultado={v.resultado!} />);
		assert.match(detalle, /PORQUE-CONFIDENCIAL/);
		assert.equal((detalle.match(/data-marca="acierto"/g) ?? []).length, 1, "✓ en la correcta");
		assert.equal((detalle.match(/data-marca="fallo"/g) ?? []).length, 1, "✗ en la elegida que falla");
	});
});

describe("Pregunta en modo sondear (probe)", () => {
	it("la pendiente es la misma pregunta en modo sondear, sin solución", () => {
		const root = preguntaPendiente("probe", "call-1", INPUT)!.createSurface.components[0] as Record<string, any>;
		assert.equal(root.modo, "sondear");
		assert.equal(root.etiqueta, "Sondeo");
		assert.equal(root.estado, "pendiente");
		const crudo = JSON.stringify(root);
		assert.equal(crudo.includes("PORQUE-CONFIDENCIAL"), false);
		assert.equal(crudo.includes("correctAnswer"), false);
	});

	it("la resuelta dice solo lo elegido: «Sondeo · elegiste «…»», sin veredicto ni marca de acierto", () => {
		for (const elegida of [["$\\cos x$"], ["$\\sin x$"]]) {
			const html = renderToStaticMarkup(<PreguntaVista {...resuelta(elegida, false, "probe")} />);
			assert.match(html, /Sondeo ·/);
			assert.match(html, /elegiste/);
			assert.doesNotMatch(html, /Correcta|Incorrecta|text-success|text-error/);
		}
	});

	it("la superficie resuelta de un sondeo no lleva veredicto, respuestas correctas ni explicación", () => {
		const qd = quizQuestionData("call-1", INPUT)!;
		const answer = buildAnswer(qd, { values: ["$\\sin x$"] }, "probe");
		const crudo = JSON.stringify(preguntaResuelta("probe", "call-1", INPUT, answer));
		assert.equal(crudo.includes("PORQUE-CONFIDENCIAL"), false);
		for (const clave of ["correctas", "correcta\"", "explicacion"]) assert.equal(crudo.includes(clave), false, clave);
	});

	it("desplegado: el enunciado y las opciones con lo elegido señalado, sin ✓/✗ ni explicación", () => {
		const v = resuelta(["$-\\cos x$"], false, "probe");
		const detalle = renderToStaticMarkup(<DetalleDePregunta {...v} resultado={v.resultado!} />);
		assert.equal((detalle.match(/data-elegida/g) ?? []).length, 1);
		assert.doesNotMatch(detalle, /data-marca|PORQUE-CONFIDENCIAL|text-success|text-error/);
	});

	it("«No lo sé» en sondeo no dice «elegiste» ni da veredicto", () => {
		const html = renderToStaticMarkup(<PreguntaVista {...resuelta([], true, "probe")} />);
		assert.match(html, /Sondeo ·/);
		assert.doesNotMatch(html, /elegiste|Correcta|Incorrecta/);
	});
});

describe("la plantilla compartida", () => {
	it("es determinista: la misma llamada da la misma superficie en servidor y cliente", () => {
		assert.deepEqual(preguntaPendiente("quiz", "call-1", INPUT), preguntaPendiente("quiz", "call-1", INPUT));
		assert.equal(preguntaPendiente("quiz", "call-1", { ...INPUT, correctAnswer: "no-existe" }), undefined, "no se pinta lo que no se puede calificar");
	});

	it("el surfaceId es el id de la llamada y el catálogo es nucleo", () => {
		const s = preguntaPendiente("quiz", "toolu_abc", INPUT)!;
		assert.equal(s.createSurface.surfaceId, "toolu_abc");
		assert.equal(s.createSurface.catalogId, "harnessacademico.app:nucleo/v1");
		assert.equal(s.version, "1.0");
	});

	it("la pendiente y la resuelta cargan en un MessageProcessor con el catálogo (esquema zod 3 válido)", () => {
		const errores: unknown[] = [];
		const origError = console.error;
		console.error = (...a: unknown[]) => { errores.push(a); };
		try {
			const pendiente = crearProcesador(preguntaPendiente("quiz", "call-1", INPUT)!, "call-1", noop);
			assert.ok(pendiente!.model.surfacesMap.get("call-1"), "la pendiente se carga");
			const qd = quizQuestionData("call-1", INPUT)!;
			const answer = buildAnswer(qd, { values: ["$\\cos x$"] }, "quiz");
			const resueltaMsg = preguntaResuelta("quiz", "call-1", INPUT, answer)!;
			const procesador = crearProcesador(resueltaMsg, "call-1", noop);
			assert.ok(procesador!.model.surfacesMap.get("call-1"), "la resuelta se carga");
		} finally {
			console.error = origError;
		}
		assert.deepEqual(errores, [], "ningún error de validación");
	});
});

describe("el outboundListener", () => {
	it("pasa la acción v1.0 tal cual, sin el catalogId del renderer", async () => {
		const recibidas: A2uiActionMessage[] = [];
		const p = crearProcesador(preguntaPendiente("quiz", "call-1", INPUT)!, "call-1", (a) => recibidas.push(a));
		const surface = p!.model.surfacesMap.get("call-1")!;
		await surface.dispatchAction(
			{ event: { name: "responder", userMessage: "Respondo: «x»", context: { seleccion: ["$\\cos x$"], noLoSe: false } } },
			"root",
		);
		assert.equal(recibidas.length, 1);
		assert.equal(recibidas[0]!.name, "responder");
		assert.equal(recibidas[0]!.surfaceId, "call-1");
		assert.equal(recibidas[0]!.sourceComponentId, "root");
		assert.deepEqual(recibidas[0]!.context, { seleccion: ["$\\cos x$"], noLoSe: false });
		assert.equal(recibidas[0]!.userMessage, "Respondo: «x»");
		assert.equal("catalogId" in recibidas[0]!, false);
	});

	it("contesta con error inmediato a cualquier callAgentFunction: la UI nunca queda pendiente", async () => {
		const p = crearProcesador(preguntaPendiente("quiz", "call-1", INPUT)!, "call-1", noop);
		const inicio = Date.now();
		await assert.rejects(p!.callAgentFunction("call-1", { call: "cualquierFuncion" } as never), /no atiende llamadas/);
		assert.ok(Date.now() - inicio < 1000, "el rechazo es inmediato, no un timeout");
	});
});

describe("una superficie guardada que no valida no tumba la conversación", () => {
	const corrupta = { version: "1.0", createSurface: { surfaceId: "call-1", catalogId: "harnessacademico.app:nucleo/v1", components: [{ id: "root", component: "Pregunta", modo: "inexistente" }] } } as never;

	it("crearProcesador devuelve undefined en vez de lanzar", () => {
		const origError = console.error;
		console.error = () => {};
		try {
			assert.equal(crearProcesador(corrupta, "call-1", noop), undefined);
		} finally {
			console.error = origError;
		}
	});

	it("el anfitrión renderiza la alternativa y no lanza", () => {
		const origError = console.error;
		console.error = () => {};
		try {
			const html = renderToStaticMarkup(
				<Superficie mensaje={corrupta} surfaceId="call-1" activa onAction={async () => true} fallback={<p>TARJETA-DE-SIEMPRE</p>} />,
			);
			assert.match(html, /TARJETA-DE-SIEMPRE/);
		} finally {
			console.error = origError;
		}
	});
});

describe("del clic al contexto de la acción (enviar)", () => {
	function fakeProps(over: Partial<PropsDePregunta> = {}) {
		const llamadas: Array<[string, unknown]> = [];
		const props: PropsDePregunta = {
			opciones: [{ label: "A", value: "a" }, { label: "B", value: "b" }, { label: "C", value: "c" }],
			seleccion: ["b"],
			responder: () => llamadas.push(["responder", null]),
			setSeleccion: (v) => llamadas.push(["seleccion", v]),
			setNoLoSe: (v) => llamadas.push(["noLoSe", v]),
			setLegible: (v) => llamadas.push(["legible", v]),
			setConfianza: (v) => llamadas.push(["confianza", v]),
			setRazonamiento: (v) => llamadas.push(["razonamiento", v]),
			setOtra: (v) => llamadas.push(["otra", v]),
			...over,
		};
		return { props, llamadas };
	}

	it("escribe selección, noLoSe, confianza, razonamiento, otra y la línea legible en el modelo de datos y solo después responde", () => {
		const { props, llamadas } = fakeProps();
		accionesDePregunta(props, false).enviar({ confianza: 70, razonamiento: " porque " });
		assert.deepEqual(llamadas, [
			["noLoSe", false], ["confianza", 70], ["razonamiento", "porque"], ["otra", ""], ["legible", "Respondo: «B»"], ["responder", null],
		]);
	});

	it("«No lo sé» vacía la selección y la confianza (-1 = sin elegir); varias opciones y «Otra…» se unen en la línea legible; enviando no repite", () => {
		const a = fakeProps();
		accionesDePregunta(a.props, false).enviar({ noLoSe: true, confianza: 90 });
		assert.deepEqual(a.llamadas, [["noLoSe", true], ["confianza", -1], ["razonamiento", ""], ["otra", ""], ["legible", "No lo sé"], ["responder", null]]);
		const m = fakeProps({ seleccion: ["a", "c"] });
		accionesDePregunta(m.props, false).enviar({ otra: " mi idea " });
		assert.deepEqual(m.llamadas.find(([k]) => k === "legible"), ["legible", "Respondo: «A», «C», «mi idea»"]);
		assert.deepEqual(m.llamadas.find(([k]) => k === "otra"), ["otra", "mi idea"]);
		const r = fakeProps();
		accionesDePregunta(r.props, true).enviar();
		assert.deepEqual(r.llamadas, []);
	});

	it("fijarSeleccion escribe la selección tal cual", () => {
		const u = fakeProps();
		accionesDePregunta(u.props, false).fijarSeleccion(["c"]);
		assert.deepEqual(u.llamadas, [["seleccion", ["c"]]]);
	});

	it("el modelo de datos de la plantilla, resuelto por el procesador real, da el contexto y el userMessage de la acción", async () => {
		for (const [herramienta, contexto] of [
			["quiz", { seleccion: ["$\\cos x$"], noLoSe: false, razonamiento: "porque", confianza: 70 }],
			["ask_user_question", { seleccion: ["$\\cos x$"], noLoSe: false, razonamiento: "porque", otra: "mi idea" }],
		] as const) {
			const mensaje = preguntaPendiente(herramienta, "call-1", herramienta === "quiz" ? INPUT : { question: "¿?", options: INPUT.options })!;
			const p = crearProcesador(mensaje, "call-1", noop)!;
			const surface = p.model.surfacesMap.get("call-1")!;
			surface.dataModel.set("/seleccion", ["$\\cos x$"]);
			surface.dataModel.set("/noLoSe", false);
			surface.dataModel.set("/razonamiento", "porque");
			surface.dataModel.set("/confianza", 70);
			surface.dataModel.set("/otra", "mi idea");
			surface.dataModel.set("/legible", "Respondo: «x»");
			const accion = (mensaje.createSurface.components[0] as Record<string, any>).responder;
			const resuelta = await new DataContext(surface, "/").resolveAction(accion) as { event: { name: string; context: unknown; userMessage: string } };
			assert.equal(resuelta.event.name, "responder");
			assert.deepEqual(resuelta.event.context, contexto, herramienta);
			assert.equal(resuelta.event.userMessage, "Respondo: «x»");
		}
	});
});

describe("el teclado de la variante C (lógica pura)", () => {
	const base: EstadoDeTeclado = {
		modo: "comprobar", opciones: [{ value: "a" }, { value: "b" }], seleccion: [], enviando: false, plegada: false, paso: 1, libre: false, puedeEnviar: false,
	};
	const tecla = (key: string, over: Partial<TeclaDePregunta> = {}): TeclaDePregunta => ({
		key, repeat: false, altKey: false, metaKey: false, ctrlKey: false, defaultPrevented: false, escribiendo: false, ...over,
	});
	const con = (over: Partial<EstadoDeTeclado>): EstadoDeTeclado => ({ ...base, ...over });

	it("paso 1: 1–9 eligen (solo hasta las opciones que hay), 0 es «No lo sé», Enter pasa a la seguridad con selección y no envía", () => {
		assert.deepEqual(accionDeTecla(tecla("2"), base), { tipo: "alternar", value: "b" });
		assert.equal(accionDeTecla(tecla("3"), base), undefined, "no hay tercera opción");
		assert.deepEqual(accionDeTecla(tecla("0"), base), { tipo: "noLoSe" });
		assert.equal(accionDeTecla(tecla("Enter"), base), undefined, "sin selección Enter no hace nada");
		assert.deepEqual(accionDeTecla(tecla("Enter"), con({ seleccion: ["a"], puedeEnviar: true })), { tipo: "confirmar" });
	});

	it("paso 2: 1–6 fijan la seguridad con los topes de la escala, 0 envía «No lo sé», Esc y Backspace vuelven, las opciones no cambian", () => {
		const paso2 = con({ paso: 2, seleccion: ["a"], puedeEnviar: true });
		const valores = [1, 2, 3, 4, 5, 6].map((n) => (accionDeTecla(tecla(String(n)), paso2) as { valor: number }).valor);
		assert.deepEqual(valores, [0, 30, 50, 70, 90, 100]);
		assert.equal(accionDeTecla(tecla("7"), paso2), undefined);
		assert.deepEqual(accionDeTecla(tecla("0"), paso2), { tipo: "noLoSe" });
		assert.deepEqual(accionDeTecla(tecla("Escape"), paso2), { tipo: "volver" });
		assert.deepEqual(accionDeTecla(tecla("Backspace"), paso2), { tipo: "volver" });
		assert.equal(accionDeTecla(tecla("Enter"), paso2), undefined, "Enter no envía sin seguridad");
	});

	it("Esc fuera de un campo descarta (en el paso 1) y R abre el razonamiento", () => {
		assert.deepEqual(accionDeTecla(tecla("Escape"), base), { tipo: "descartar" });
		assert.deepEqual(accionDeTecla(tecla("r"), base), { tipo: "razonar" });
		assert.deepEqual(accionDeTecla(tecla("R"), con({ paso: 2 })), { tipo: "razonar" });
	});

	it("plegada: Enter la abre, R abre el razonamiento sin abrirla y Esc descarta; los dígitos no hacen nada", () => {
		const plegada = con({ plegada: true });
		assert.deepEqual(accionDeTecla(tecla("Enter"), plegada), { tipo: "abrir" });
		assert.equal(accionDeTecla(tecla("1"), plegada), undefined);
		assert.deepEqual(accionDeTecla(tecla("r"), plegada), { tipo: "razonar" });
		assert.deepEqual(accionDeTecla(tecla("Escape"), plegada), { tipo: "descartar" });
	});

	it("preguntar: «Otra…» es el dígito siguiente (si cabe), 0 no existe y Enter envía directo", () => {
		const ask = con({ modo: "preguntar" });
		assert.deepEqual(accionDeTecla(tecla("3"), ask), { tipo: "otra" });
		assert.equal(accionDeTecla(tecla("4"), ask), undefined);
		assert.equal(accionDeTecla(tecla("0"), ask), undefined, "ask no tiene «No lo sé»");
		assert.deepEqual(accionDeTecla(tecla("Enter"), con({ modo: "preguntar", seleccion: ["a"], puedeEnviar: true })), { tipo: "enviar" });
		const nueve = con({ modo: "preguntar", opciones: Array.from({ length: 9 }, (_, i) => ({ value: String(i) })) });
		assert.deepEqual(accionDeTecla(tecla("9"), nueve), { tipo: "alternar", value: "8" });
		const muchas = con({ modo: "preguntar", opciones: Array.from({ length: 8 }, (_, i) => ({ value: String(i) })) });
		assert.deepEqual(accionDeTecla(tecla("9"), muchas), { tipo: "otra" }, "con 8 opciones el 9 es «Otra…»");
	});

	it("preguntar sin opciones: Enter envía solo con texto; los dígitos no hacen nada", () => {
		const libre = con({ modo: "preguntar", opciones: [], libre: true });
		assert.equal(accionDeTecla(tecla("Enter"), libre), undefined);
		assert.deepEqual(accionDeTecla(tecla("Enter"), { ...libre, puedeEnviar: true }), { tipo: "enviar" });
		assert.equal(accionDeTecla(tecla("1"), libre), undefined);
	});

	it("no roba teclas a un campo de texto, a modificadores, a un IME, a repeticiones ni tras enviar", () => {
		for (const over of [{ escribiendo: true }, { ctrlKey: true }, { metaKey: true }, { altKey: true }, { isComposing: true }, { keyCode: 229 }, { repeat: true }, { defaultPrevented: true }]) {
			for (const key of ["1", "Escape", "r"]) assert.equal(accionDeTecla(tecla(key, over), base), undefined, `${key} ${JSON.stringify(over)}`);
		}
		assert.equal(accionDeTecla(tecla("1"), con({ enviando: true })), undefined);
		assert.equal(accionDeTecla(tecla("a"), base), undefined);
	});
});

describe("Pregunta pendiente: acciones y modos", () => {
	const ask = (over: Partial<PreguntaVistaProps> = {}) =>
		vista({ modo: "preguntar", etiqueta: "Pregunta", opciones: [{ label: "Teoría", value: "t", descripcion: "Con **demostraciones**" }, { label: "Práctica", value: "p" }], ...over });

	it("comprobar y sondear llevan «No lo sé 0», «Razonar R» y «Descartar Esc» como enlaces; sin «Otra…»", () => {
		const html = renderToStaticMarkup(<PreguntaVista {...vista({ descartar: noop })} />);
		assert.match(html, /No lo sé\s*<kbd[^>]*>0<\/kbd>/);
		assert.match(html, /Razonar\s*<kbd[^>]*>R<\/kbd>/);
		assert.match(html, /Descartar\s*<kbd[^>]*>Esc<\/kbd>/);
		assert.equal(html.includes("data-otra"), false);
		assert.equal(html.includes("¿Qué seguridad tienes?"), false, "la seguridad aparece al pulsar Enter, no antes");
	});

	it("sin descartar no hay enlace «Descartar»; inactiva no lleva acciones", () => {
		assert.equal(renderToStaticMarkup(<PreguntaVista {...vista()} />).includes("Descartar"), false);
		assert.equal(renderToStaticMarkup(<PreguntaVista {...vista({ activa: false, descartar: noop })} />).includes("Razonar"), false);
	});

	it("preguntar: sin seguridad ni «No lo sé»; «Otra…» es la última fila numerada con su campo; descripciones en Markdown atenuado", () => {
		const html = renderToStaticMarkup(<PreguntaVista {...ask()} />);
		assert.equal(html.includes("No lo sé"), false);
		assert.match(html, /Enviar\s*<kbd[^>]*>Enter<\/kbd>/);
		assert.match(html, /data-otra/);
		const fila = html.slice(html.indexOf("data-otra"), html.indexOf("data-file-path-input"));
		assert.match(fila, /<kbd[^>]*>3<\/kbd>/, "Otra… lleva el siguiente dígito");
		assert.match(html, /placeholder="Escribe tu propia respuesta…"/);
		assert.match(html, /text-xs font-normal text-muted-foreground.*>demostraciones<\/strong>/s);
	});

	it("preguntar con más de 8 opciones: «Otra…» sin dígito", () => {
		const opciones = Array.from({ length: 9 }, (_, i) => ({ label: `O${i}`, value: `o${i}` }));
		const html = renderToStaticMarkup(<PreguntaVista {...ask({ opciones })} />);
		const fila = html.slice(html.indexOf("data-otra"), html.indexOf("data-file-path-input"));
		assert.equal(fila.includes("<kbd"), false, "sin dígito: se llega con clic o Tab");
	});

	it("preguntar sin opciones: solo el campo de texto, sin lista", () => {
		const html = renderToStaticMarkup(<PreguntaVista {...ask({ opciones: [] })} />);
		assert.match(html, /role="textbox"/);
		assert.equal(html.includes("<ol"), false);
		assert.equal(html.includes("data-otra"), false);
	});

	it("quiz no muestra descripciones de opciones", () => {
		const root = preguntaPendiente("quiz", "call-1", { ...INPUT, options: [{ label: "A", description: "DELATA" }, { label: "B" }], correctAnswer: "A" })!.createSurface.components[0] as Record<string, any>;
		assert.equal(JSON.stringify(root).includes("DELATA"), false);
	});

	it("plegada: una línea «Comprobación · Comprobar lo entendido Enter», sin enunciado ni opciones", () => {
		const html = renderToStaticMarkup(<PreguntaVista {...vista({ plegada: true })} />);
		assert.match(html, /Comprobación ·/);
		assert.match(html, /Comprobar lo entendido\s*<kbd[^>]*>Enter<\/kbd>/);
		assert.equal(html.includes("<ol"), false);
		assert.equal(html.includes("katex"), false);
	});
});

describe("Pregunta resuelta en modo preguntar", () => {
	it("«Pregunta · elegiste «…»» sin veredicto, con la «Otra…» incluida; el texto libre dice «respondiste»", () => {
		const base = vista({ modo: "preguntar", etiqueta: "Pregunta", opciones: [{ label: "Teoría", value: "t" }], estado: "resuelta" });
		const con = renderToStaticMarkup(<PreguntaVista {...base} resultado={{ elegidas: ["t"], otra: "Mixto", noLoSe: false }} />);
		assert.match(con, /Pregunta ·/);
		assert.match(con, /elegiste/);
		assert.match(con, /Mixto/);
		assert.doesNotMatch(con, /Correcta|Incorrecta|text-success|text-error/);
		const libre = renderToStaticMarkup(<PreguntaVista {...base} opciones={[]} resultado={{ elegidas: [], texto: "Prefiero ejemplos", noLoSe: false }} />);
		assert.match(libre, /respondiste/);
		assert.match(libre, /Prefiero ejemplos/);
	});
});
