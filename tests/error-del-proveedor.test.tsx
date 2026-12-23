/**
 * Los errores del proveedor en español, con qué hacer y el texto original plegado (ticket 15): la función que los
 * clasifica, el chat y la pantalla del Intento.
 */
import React from "react";
(globalThis as Record<string, unknown>).React = React;

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { avisoDelChat } from "../components/chat.tsx";
import { AvisoDelChat } from "../components/aviso-del-chat.tsx";
import { PantallaConfianzaEstudio } from "../components/estudio/intento.tsx";
import { errorVisible } from "../components/estudio/error-visible.tsx";
import { ErrorDeEstudio } from "../components/estudio/llamar.ts";
import { IDLE_TIMEOUT_MESSAGE, explicarErrorDelProveedor } from "../src/core/error-del-proveedor.ts";

const MODELO = "modelo-de-prueba";
const GEMINI_429 = JSON.stringify({ error: { code: 429, message: "You exceeded your current quota, please check your plan and billing details.", status: "RESOURCE_EXHAUSTED" } });
const GEMINI_404 = JSON.stringify({ error: { code: 404, message: "models/modelo-de-prueba is not found for API version v1beta.", status: "NOT_FOUND" } });
const GEMINI_503 = JSON.stringify({ error: { code: 503, message: "The model is overloaded. Please try again later.", status: "UNAVAILABLE" } });
const GEMINI_403 = JSON.stringify({ error: { code: 403, message: "The caller does not have permission", status: "PERMISSION_DENIED" } });

describe("explicarErrorDelProveedor", () => {
	const casos: [string, string, string, string][] = [
		["cuota por el cuerpo de Gemini", GEMINI_429, "cuota", `Se ha agotado la cuota de ${MODELO}. Espera a que se renueve o elige otro modelo.`],
		["modelo no disponible", GEMINI_404, "modelo-no-disponible", `${MODELO} no está disponible en el proveedor; puede que lo hayan retirado. Elige otro modelo.`],
		["servicio saturado", GEMINI_503, "saturado", "El servicio del modelo está saturado o caído. Vuelve a intentarlo en unos minutos."],
		["clave rechazada", GEMINI_403, "clave", "El proveedor rechaza la clave. Revísala en Ajustes."],
		["sin actividad", IDLE_TIMEOUT_MESSAGE, "sin-actividad", "El modelo dejó de responder durante 90 s y se canceló la llamada. Vuelve a intentarlo."],
		["cuota por el código al inicio del texto de un SDK", '429 {"type":"error"}', "cuota", `Se ha agotado la cuota de ${MODELO}. Espera a que se renueve o elige otro modelo.`],
		["saturado por «status 502»", "Bad gateway (status 502)", "saturado", "El servicio del modelo está saturado o caído. Vuelve a intentarlo en unos minutos."],
		["clave por el estado sin código", "UNAUTHENTICATED: bad key", "clave", "El proveedor rechaza la clave. Revísala en Ajustes."],
		["texto libre sin reconocer", "fetch failed", "otro", "El proveedor devolvió un error."],
		["un número suelto no es un código", "Took 500 ms to answer", "otro", "El proveedor devolvió un error."],
	];
	for (const [nombre, texto, tipo, frase] of casos) {
		it(nombre, () => assert.deepEqual(explicarErrorDelProveedor(texto, MODELO), { tipo, frase }));
	}
});

describe("el aviso del chat", () => {
	it("un modelo retirado dice qué falló, por qué y ofrece elegir otro, sin «Reintentar»", () => {
		const aviso = avisoDelChat({ message: GEMINI_404, provider: "google", model: MODELO });
		assert.equal(aviso.titulo, `No se pudo contestar con ${MODELO}`);
		assert.equal(aviso.causa, "Ese modelo ya no está disponible. Elige otro y vuelve a intentarlo.");
		assert.equal(aviso.accion, "elegir-modelo");
		assert.equal(aviso.detalle, GEMINI_404);
	});
	it("explica el error guardado de un proveedor con clave y pliega el original; reintentar es la acción", () => {
		assert.deepEqual(avisoDelChat({ message: GEMINI_429, provider: "google", model: MODELO }), {
			titulo: "No se pudo contestar",
			causa: `Se ha agotado la cuota de ${MODELO}. Espera a que se renueve o elige otro modelo.`,
			accion: "reintentar",
			detalle: GEMINI_429,
		});
	});
	it("un error de texto libre sale como «Otro», con el detalle", () => {
		assert.deepEqual(avisoDelChat({ message: "fetch failed", provider: "google", model: MODELO }), { titulo: "No se pudo contestar", causa: "El proveedor devolvió un error.", accion: "reintentar", detalle: "fetch failed" });
	});
	it("ChatGPT y las suscripciones conservan su mensaje", () => {
		for (const provider of ["chatgpt", "xai-subscription"]) {
			assert.deepEqual(avisoDelChat({ message: "Tu sesión de ChatGPT ha caducado.", provider, model: MODELO }), { titulo: "No se pudo contestar", causa: "Tu sesión de ChatGPT ha caducado.", accion: "reintentar" });
		}
	});
	it("un error que no es de una respuesta del modelo se deja como está", () => {
		assert.deepEqual(avisoDelChat({ message: "Boom" }), { titulo: "No se pudo contestar", causa: "Boom", accion: "reintentar" });
	});
	it("la falta de actividad se explica también en ChatGPT", () => {
		assert.match(avisoDelChat({ message: IDLE_TIMEOUT_MESSAGE, provider: "chatgpt", model: MODELO }).causa, /El modelo dejó de responder durante 90 s/);
	});
});

describe("AvisoDelChat (vista)", () => {
	const aviso = (accion: "reintentar" | "elegir-modelo") => ({ titulo: "No se pudo contestar con modelo-de-prueba", causa: "Ese modelo ya no está disponible.", accion, detalle: "404 original" });
	it("modelo retirado: una sola acción, «Elegir otro modelo»; los detalles, plegados", () => {
		const html = renderToStaticMarkup(<AvisoDelChat aviso={aviso("elegir-modelo")} puedeReintentar onReintentar={() => {}} onElegirModelo={() => {}} />);
		assert.match(html, /role="alert"/);
		assert.match(html, /No se pudo contestar con modelo-de-prueba/);
		assert.match(html, /data-testid="elegir-otro-modelo"[^>]*>Elegir otro modelo</);
		assert.doesNotMatch(html, /Reintentar/);
		assert.match(html, /<details[^>]*><summary[^>]*>Detalles<\/summary>/);
	});
	it("otros errores: «Reintentar» solo cuando se puede reintentar", () => {
		const con = renderToStaticMarkup(<AvisoDelChat aviso={aviso("reintentar")} puedeReintentar onReintentar={() => {}} onElegirModelo={() => {}} />);
		assert.match(con, /data-testid="retry-failed-turn"[^>]*>Reintentar</);
		assert.doesNotMatch(con, /Elegir otro modelo/);
		const sin = renderToStaticMarkup(<AvisoDelChat aviso={aviso("reintentar")} puedeReintentar={false} onReintentar={() => {}} onElegirModelo={() => {}} />);
		assert.doesNotMatch(sin, /Reintentar/);
	});
});

describe("la pantalla del Intento", () => {
	const nada = () => {};
	const pantalla = (error: Parameters<typeof PantallaConfianzaEstudio>[0]["error"]) => renderToStaticMarkup(
		<PantallaConfianzaEstudio titulo="Caminos mínimos" confianza={50} ocupado={false} mensaje={null} error={error} acciones={{ cambiar: nada, empezar: nada, salir: nada }} />,
	);

	it("la frase sigue al mensaje de la operación y el JSON queda solo dentro de «Detalles»", () => {
		const e = new ErrorDeEstudio("x", { summary: "El modelo no devolvió una tarea válida", detail: GEMINI_429, model: MODELO, kind: "provider" });
		const html = pantalla(errorVisible(e, "por defecto"));
		assert.match(html, /El modelo no devolvió una tarea válida: Se ha agotado la cuota de modelo-de-prueba\./);
		assert.match(html, /<details[^>]*><summary[^>]*>Detalles<\/summary><pre[^>]*>[^<]*RESOURCE_EXHAUSTED/);
		assert.equal(html.split("RESOURCE_EXHAUSTED").length - 1, 1, "el JSON solo aparece en el desplegable");
		assert.doesNotMatch(html, /<details[^>]* open/);
	});

	it("un error de texto libre del proveedor sale como «Otro» con el detalle", () => {
		const html = pantalla(errorVisible(new ErrorDeEstudio("x", { summary: "El modelo no devolvió una tarea válida", detail: "fetch failed", model: MODELO, kind: "provider" }), ""));
		assert.match(html, /El modelo no devolvió una tarea válida: El proveedor devolvió un error\./);
		assert.match(html, /Detalles<\/summary><pre[^>]*>fetch failed/);
	});

	it("un error que no es del modelo se muestra tal cual, sin «Detalles»", () => {
		const html = pantalla(errorVisible(new Error("Configura el modelo fuerte en Ajustes."), "por defecto"));
		assert.match(html, /Configura el modelo fuerte en Ajustes\./);
		assert.doesNotMatch(html, /Detalles/);
	});
});

describe("la pantalla del Intento ante una respuesta inservible (ticket 16)", () => {
	const nada = () => {};
	const html = (detail: string, kind: "no-json" | "format") => renderToStaticMarkup(
		<PantallaConfianzaEstudio titulo="Caminos mínimos" confianza={50} ocupado={false} mensaje={null} acciones={{ cambiar: nada, empezar: nada, salir: nada }}
			error={errorVisible(new ErrorDeEstudio("x", { summary: "El modelo no devolvió una tarea válida", detail, model: MODELO, kind }), "")} />,
	);

	it("el mensaje va solo y el motivo plegado en «Detalles»", () => {
		const motivo = "the reply does not match the task format: expected 5 cues, got 2";
		const salida = html(motivo, "format");
		assert.match(salida, /El modelo no devolvió una tarea válida\./);
		assert.doesNotMatch(salida, /válida: /);
		assert.match(salida, new RegExp(`Detalles</summary><pre[^>]*>${motivo}`));
	});

	it("sin JSON también deja el motivo en «Detalles»", () => {
		assert.match(html("the reply has no readable JSON object", "no-json"), /Detalles<\/summary><pre[^>]*>the reply has no readable JSON object/);
	});
});
