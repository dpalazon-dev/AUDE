/**
 * Cómo se presenta el tutor (23-nov-2026): lo que envía un botón, el botón «Empezar» de la fase de
 * charla, las fichas en español de las instrucciones y lo que aporta Estudio.
 */
import React from "react";
(globalThis as Record<string, unknown>).React = React;

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { empezarDisponible, eventoDeBoton, MENSAJE_EMPEZAR } from "../components/estudio/presentacion.ts";
import { mensajeDeEmpezar } from "../components/estudio/empezar-tema.ts";
import { plantillaDe } from "../components/estudio/abrir-conversacion.tsx";
import { PEDIR_PROPUESTA } from "../components/estudio/unidad.tsx";
import { cadenaDeAgente, FICHAS_INSTRUCCIONES, fichaInstruccion } from "../components/estudio/instrucciones-sistema.ts";
import { ListaAportacion, type Aportacion } from "../components/estudio/aportacion.tsx";
import { listSourceSegments } from "../src/agent/prompt-segments.ts";

describe("los mensajes de un botón", () => {
	it("lo que envía un botón se dice como un evento discreto, no como una burbuja de quien estudia", () => {
		assert.equal(eventoDeBoton(MENSAJE_EMPEZAR), "Empezar");
		assert.equal(eventoDeBoton("Empezar con el plan"), "Empezar con el plan");
		assert.equal(eventoDeBoton(PEDIR_PROPUESTA), "Pedir una propuesta para la unidad");
		assert.equal(eventoDeBoton("  Empezar \n"), "Empezar", "los espacios no engañan");
	});
	it("la plantilla de «Estudiar con el tutor» también: nombra el tema, no repite la frase", () => {
		assert.equal(eventoDeBoton(plantillaDe("Error aleatorio", { tipo: "unidad", unitId: "u1" })!), "Estudiar «Error aleatorio»");
	});
	it("lo que escribe la persona sigue siendo suyo", () => {
		for (const texto of ["Empezar por la parte difícil", "Explícame el error aleatorio", "empezar ya", ""]) assert.equal(eventoDeBoton(texto), null, texto);
	});
});

describe("el botón «Empezar»", () => {
	it("se ve mientras la fase es la charla, incluso sin mensajes", () => {
		assert.equal(empezarDisponible("chat"), true);
		assert.equal(empezarDisponible(undefined), true);
	});
	it("desaparece al pasar al sondeo y en las fases siguientes", () => {
		for (const fase of ["probe", "plan", "teach"] as const) assert.equal(empezarDisponible(fase), false, fase);
	});
	it("la práctica no tiene charla", () => {
		assert.equal(empezarDisponible("chat", "practice"), false);
	});
});

describe("las fichas de las instrucciones", () => {
	it("todo fragmento del núcleo tiene nombre y propósito en español", () => {
		const rutas = new Set((["chat", "teacher", "prober", "practice"] as const).flatMap((a) => listSourceSegments(a).map((s) => s.path)));
		for (const ruta of rutas) {
			const ficha = FICHAS_INSTRUCCIONES[ruta];
			assert.ok(ficha && ficha.nombre && ficha.proposito, ruta);
		}
		assert.deepEqual(Object.keys(FICHAS_INSTRUCCIONES).filter((r) => !rutas.has(r)), [], "fichas de fragmentos que ya no existen");
	});
	it("la tarjeta de un agente encadena sus instrucciones en orden, con las de Estudio al final", () => {
		const estudio = [{ nombre: "Arranque y encuadre", agentes: ["prober"] }, { nombre: "Dónde lo dejaste", agentes: ["prober", "teacher"] }];
		assert.deepEqual(cadenaDeAgente(["system-prompt.md", "prober/10-probe-doctrine.md"], estudio, "prober"), [
			{ nombre: "Base del tutor", deEstudio: false },
			{ nombre: "Cómo sondea", deEstudio: false },
			{ nombre: "Arranque y encuadre", deEstudio: true },
			{ nombre: "Dónde lo dejaste", deEstudio: true },
		]);
		assert.deepEqual(cadenaDeAgente(["practice/00-base.md"], estudio, "practice").map((p) => p.nombre), ["Base de la práctica"]);
	});
	it("la tarjeta del agente de charla muestra su base y las instrucciones de Estudio que le tocan", () => {
		const estudio = [{ nombre: "Charla y encuadre", agentes: ["chat"] }, { nombre: "Arranque del sondeo", agentes: ["prober"] }];
		assert.deepEqual(cadenaDeAgente(["chat/00-base.md", "shared/10-voice.md"], estudio, "chat").map((p) => p.nombre), ["Base de la charla", "Voz", "Charla y encuadre"]);
	});
	it("un fragmento sin ficha se muestra con su ruta", () => {
		assert.deepEqual(fichaInstruccion("shared/99-nuevo.md"), { nombre: "shared/99-nuevo.md", proposito: "" });
	});
});

describe("lo que aporta Estudio", () => {
	const aportacion: Aportacion = {
		instrucciones: [{ id: "cierre-de-bloque", nombre: "Cierre de bloque", proposito: "Tú reconstruyes.", agentes: ["prober", "teacher"] }],
		herramientas: [{ nombre: "estudio_estado", descripcion: "Lee tu plan." }],
	};
	it("pinta instrucciones con sus agentes y herramientas", () => {
		const html = renderToStaticMarkup(<ListaAportacion aportacion={aportacion} />);
		assert.match(html, /Cierre de bloque/);
		assert.match(html, /Las usa: Sondeador y Tutor/);
		assert.match(html, /estudio_estado/);
		assert.match(html, /Herramientas que da al tutor/);
	});
	it("en Ajustes › Instrucciones solo pinta las instrucciones", () => {
		const html = renderToStaticMarkup(<ListaAportacion aportacion={aportacion} soloInstrucciones />);
		assert.match(html, /Cierre de bloque/);
		assert.doesNotMatch(html, /estudio_estado/);
	});
});

describe("el mensaje que envía «Empezar» de un tema", () => {
	it("es un evento, no una burbuja", () => {
		assert.equal(eventoDeBoton(mensajeDeEmpezar("Límites")), "Empezar «Límites»");
		assert.equal(eventoDeBoton("Quiero aprender a tocar el piano."), null);
	});
});
