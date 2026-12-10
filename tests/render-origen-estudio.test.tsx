/**
 * Las piezas compartidas del Origen (GLOSSARY, «Origen»; ticket 29): la etiqueta por bloque, el plegado «Cómo se calcula»
 * la escalera de intervalos y la traza del regulador, pintadas en estático.
 */
import React from "react";
(globalThis as Record<string, unknown>).React = React;

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { ComoSeCalcula, EscaleraDeIntervalos, Origen } from "../components/estudio/origen.tsx";
import { TrazaRegulador } from "../components/estudio/traza.tsx";
import type { EfectoTraza, EntradaTraza } from "../components/estudio/tipos.ts";

const entrada = (cambios: Partial<EntradaTraza>): EntradaTraza => ({
	attemptId: "a1", at: "2026-11-12T09:00:00.000Z", day: "2026-11-12", taskKind: "libre", confidence: 60, access: 3, fidelity: 3, modelFidelity: null,
	failureType: null, corrected: false, eligible: true, success: true, effect: "intervalo", days: 7, horizon: null, nextTaskKind: "libre", ...cambios,
});

describe("Origen", () => {
	it("dice de dónde viene el bloque con las tres palabras del glosario", () => {
		assert.match(renderToStaticMarkup(<Origen origen="tuyo" />), /<span[^>]*data-origen="tuyo"[^>]*>Tuyo<\/span>/);
		assert.match(renderToStaticMarkup(<Origen origen="calculado" />), /<span[^>]*data-origen="calculado"[^>]*>Calculado<\/span>/);
		assert.match(renderToStaticMarkup(<Origen origen="lectura-del-modelo" />), /<span[^>]*data-origen="lectura-del-modelo"[^>]*>Lectura del modelo<\/span>/);
	});

	it("la lectura del modelo puede llevar su autoría a la vista", () => {
		assert.match(renderToStaticMarkup(<Origen origen="lectura-del-modelo" autoria="del tutor" />), /data-origen="lectura-del-modelo"[^>]*>Lectura del modelo · del tutor</);
	});
});

describe("ComoSeCalcula", () => {
	it("pliega la regla y lo que la produce, cerrado por defecto", () => {
		const html = renderToStaticMarkup(<ComoSeCalcula regla="La regla en una frase."><p>Los intentos</p></ComoSeCalcula>);
		assert.match(html, /<details[^>]*data-como-se-calcula[^>]*><summary[^>]*>Cómo se calcula<\/summary>/);
		assert.doesNotMatch(html, /<details[^>]* open/);
		assert.match(html, /La regla en una frase\.[\s\S]*Los intentos/);
	});
});

describe("TrazaRegulador", () => {
	const lineas = (html: string) => [...html.matchAll(/<li[^>]*data-efecto="([^"]+)"[^>]*>([\s\S]*?)<\/li>/g)].map(m => [m[1], m[2]!.replace(/<[^>]+>/g, "")]);

	it("describe el efecto de cada intento con su día y su tarea", () => {
		const html = renderToStaticMarkup(<TrazaRegulador entradas={[
			entrada({ attemptId: "a3", day: "2026-11-12", effect: "intervalo", days: 7 }),
			entrada({ attemptId: "a2", day: "2026-11-05", taskKind: "aplicada", eligible: false, success: true, effect: "practica", days: null }),
			entrada({ attemptId: "a1", day: "2026-11-01", taskKind: "guiada", fidelity: 1, success: false, effect: "reaprender", days: 1 }),
		]} />);
		assert.deepEqual(lineas(html), [
			["intervalo", "12 nov · Reconstrucción libre: contó como evidencia: sube a 7 días"],
			["practica", "5 nov · Caso aplicado: fue práctica: solo adelanta"],
			["reaprender", "1 nov · Pregunta guiada: fallo o pistas: vuelve a 1 día"],
		]);
	});

	it("dice cada efecto con su regla", () => {
		const dicho = (effect: EfectoTraza, cambios: Partial<EntradaTraza> = {}) => lineas(renderToStaticMarkup(<TrazaRegulador entradas={[entrada({ effect, ...cambios })]} />))[0]![1]!.split(": ").slice(1).join(": ");
		assert.equal(dicho("intervalo", { days: 21 }), "contó como evidencia: sube a 21 días");
		assert.equal(dicho("practica", { eligible: false, days: null }), "fue práctica: solo adelanta");
		assert.equal(dicho("practica", { eligible: false, success: false, days: 1 }), "fue práctica con fallo: adelanta el repaso a 1 día");
		assert.equal(dicho("repetir", { success: false, days: 7 }), "sin éxito pleno: se repite a 7 días");
		assert.equal(dicho("reaprender", { days: 1 }), "fallo o pistas: vuelve a 1 día");
		assert.equal(dicho("verificar", { days: 1 }), "tu valoración y la del modelo difieren: se verifica en 1 día");
		assert.equal(dicho("mantenimiento", { days: 90 }), "mantenimiento por uso: 90 días");
	});

	it("marca «corregida» el intento cuya última valoración es una Corrección, y solo ese", () => {
		const html = renderToStaticMarkup(<TrazaRegulador entradas={[
			entrada({ attemptId: "a2", day: "2026-11-12", corrected: true }),
			entrada({ attemptId: "a1", day: "2026-11-05" }),
		]} />);
		assert.deepEqual(lineas(html).map(([, texto]) => texto), [
			"12 nov · Reconstrucción libre: contó como evidencia: sube a 7 días · corregida",
			"5 nov · Reconstrucción libre: contó como evidencia: sube a 7 días",
		]);
		assert.equal((html.match(/data-corregida/g) ?? []).length, 1);
	});

	it("añade una línea con la regla cuando un hito acortó el repaso, con la fracción como hipótesis, y solo entonces", () => {
		const html = renderToStaticMarkup(<TrazaRegulador entradas={[
			entrada({ attemptId: "a2", day: "2026-11-12", days: 1, horizon: { date: "2026-11-17", title: "Examen parcial", from: 7, fraction: 0.2 } }),
			entrada({ attemptId: "a1", day: "2026-11-05", days: 2 }),
		]} />);
		const horizonte = [...html.matchAll(/<li[^>]*data-horizonte[^>]*>([\s\S]*?)<\/li>/g)].map(m => m[1]!.replace(/<[^>]+>/g, ""));
		assert.deepEqual(horizonte, ["El hito «Examen parcial» (17 nov) llega antes: el repaso de 7 días se acorta a 1 día, un máximo del 20 % del tiempo que queda hasta él (hipótesis ajustable)"]);
		assert.deepEqual(lineas(html).map(([, texto]) => texto), [
			"12 nov · Reconstrucción libre: contó como evidencia: sube a 7 días",
			"5 nov · Reconstrucción libre: contó como evidencia: sube a 2 días",
		]);
		assert.match(html, /data-intento="a2"[\s\S]*data-horizonte[\s\S]*data-intento="a1"/, "la línea va justo tras la del intento al que explica");
	});

	it("sin entradas no pinta lista", () => {
		assert.equal(renderToStaticMarkup(<TrazaRegulador entradas={[]} />), "");
	});
});

describe("EscaleraDeIntervalos", () => {
	it("rotula la escalera 2 / 7 / 21 / 60 como hipótesis ajustable", () => {
		assert.match(renderToStaticMarkup(<EscaleraDeIntervalos />), /Escalera de intervalos 2 \/ 7 \/ 21 \/ 60 días: hipótesis ajustable/);
	});
});
