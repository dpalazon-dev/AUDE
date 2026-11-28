import assert from "node:assert/strict";
import { test } from "node:test";
import type { ImageContent } from "@earendil-works/pi-ai";
import { parseChatInput } from "../src/core/input-events.ts";
import { atajoDeTecla } from "../components/dibujar/atajos.ts";
import { contenidoConDibujo } from "../components/dibujar/contenido.ts";
import { ESTADO_INICIAL, hayTinta, panelVisible, puedeAbrirConAtajo, reducirDibujo } from "../components/dibujar/estado.ts";
import { ESCALA_EXPORTACION, limitesDeExportacion, limitesDeTinta, origenDeVista, planDeExportacion, tramaDeExportacion } from "../components/dibujar/geometria.ts";
import { anchoDeTrazo, trazosVisibles, type Trazo } from "../components/dibujar/trazos.ts";

const lapiz = (...puntos: [number, number][]): Trazo => ({ tool: "pen", points: puntos.map(([x, y]) => ({ x, y, pressure: 0.5 })) });
const goma = (...puntos: [number, number][]): Trazo => ({ tool: "eraser", points: puntos.map(([x, y]) => ({ x, y, pressure: 0.5 })) });
const png: ImageContent = { type: "image", mimeType: "image/png", data: "iVBORw0KGgo=" };

test("el ancho del trazo crece con la presión", () => {
	const ligero = anchoDeTrazo({ x: 0, y: 0, pressure: 0 }, { x: 1, y: 0, pressure: 0 });
	const fuerte = anchoDeTrazo({ x: 0, y: 0, pressure: 1 }, { x: 1, y: 0, pressure: 1 });
	assert.equal(ligero, 1.5);
	assert.equal(fuerte, 4.5);
});

test("la goma borra el trazo entero que toca y deshacer lo devuelve", () => {
	const a = lapiz([0, 0], [100, 0]), b = lapiz([0, 200], [100, 200]);
	let estado = [a, b].reduce((e, trazo) => reducirDibujo(e, { tipo: "trazo", trazo }), ESTADO_INICIAL);
	assert.equal(trazosVisibles(estado.strokes).length, 2);
	// Un toque corto sobre un extremo del primer trazo se lleva el trazo entero, no un pedazo.
	estado = reducirDibujo(estado, { tipo: "trazo", trazo: goma([95, 5], [96, 5]) });
	assert.deepEqual(trazosVisibles(estado.strokes), [b]);
	estado = reducirDibujo(estado, { tipo: "deshacer" });
	assert.deepEqual(trazosVisibles(estado.strokes), [a, b]);
});

test("el estado: herramientas, borrar, deshacer sin historia y desplazamiento", () => {
	assert.equal(ESTADO_INICIAL.tool, "pen");
	assert.equal(reducirDibujo(ESTADO_INICIAL, { tipo: "alternar-lapiz-goma" }).tool, "eraser");
	assert.equal(reducirDibujo(reducirDibujo(ESTADO_INICIAL, { tipo: "alternar-lapiz-goma" }), { tipo: "alternar-lapiz-goma" }).tool, "pen");
	assert.equal(reducirDibujo(ESTADO_INICIAL, { tipo: "herramienta", herramienta: "hand" }).tool, "hand");
	assert.equal(reducirDibujo(ESTADO_INICIAL, { tipo: "deshacer" }), ESTADO_INICIAL);
	assert.equal(reducirDibujo(ESTADO_INICIAL, { tipo: "borrar" }), ESTADO_INICIAL);
	const con = reducirDibujo(ESTADO_INICIAL, { tipo: "trazo", trazo: lapiz([0, 0], [5, 5]) });
	assert.equal(hayTinta(con.strokes), true);
	assert.equal(hayTinta(reducirDibujo(con, { tipo: "borrar" }).strokes), false);
	assert.deepEqual(reducirDibujo(con, { tipo: "mover", pan: { x: 3, y: 4 } }).pan, { x: 3, y: 4 });
	// Solo gestos de goma sobre nada: no hay tinta que adjuntar.
	assert.equal(hayTinta([goma([0, 0], [1, 1])]), false);
});

test("la exportación recorta a la tinta con margen y no depende de la cámara", () => {
	assert.equal(limitesDeExportacion([]), undefined);
	assert.equal(planDeExportacion([goma([0, 0], [1, 1])], 1), undefined);
	const historial = [lapiz([10, 20], [110, 70])];
	const tinta = limitesDeTinta(historial)!;
	const limites = limitesDeExportacion(historial)!;
	assert.ok(limites.x <= tinta.x - 24 && limites.y <= tinta.y - 24);
	assert.ok(limites.x + limites.width >= tinta.x + tinta.width + 24);
	assert.ok(limites.y + limites.height >= tinta.y + tinta.height + 24);
	assert.deepEqual(origenDeVista(200, 100, { x: 5, y: -5 }), { x: 105, y: 45 });
});

test("la escala de exportación es fija al 50 % y topa en 2000 px por lado", () => {
	assert.equal(ESCALA_EXPORTACION, 50);
	assert.deepEqual(tramaDeExportacion({ x: 0, y: 0, width: 400, height: 200 }, 2), { width: 400, height: 200 });
	assert.deepEqual(tramaDeExportacion({ x: 0, y: 0, width: 400, height: 200 }, 1), { width: 200, height: 100 });
	assert.deepEqual(tramaDeExportacion({ x: 0, y: 0, width: 10000, height: 100 }, 2), { width: 2000, height: 20 });
	assert.throws(() => tramaDeExportacion({ x: 0, y: 0, width: 0, height: 10 }, 1), /No se puede exportar/);
});

test("los atajos son fijos: abrir, deshacer, lápiz y goma, mano y Esc", () => {
	const tecla = (key: string, extra: Partial<{ ctrlKey: boolean; metaKey: boolean; shiftKey: boolean; altKey: boolean }> = {}) =>
		atajoDeTecla({ key, ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, ...extra });
	for (const mod of [{ ctrlKey: true }, { metaKey: true }]) {
		assert.equal(tecla("D", { ...mod, shiftKey: true }), "alternar");
		assert.equal(tecla("z", mod), "deshacer");
		assert.equal(tecla("E", { ...mod, shiftKey: true }), "lapiz-goma");
		assert.equal(tecla("H", { ...mod, shiftKey: true }), "mano");
	}
	assert.equal(tecla("Escape"), "cerrar");
	// Nada sin modificador, y Mayús+Z (rehacer) no es deshacer.
	assert.equal(tecla("d"), null);
	assert.equal(tecla("z", { ctrlKey: true, shiftKey: true }), null);
	assert.equal(tecla("d", { ctrlKey: true, metaKey: true, shiftKey: true }), null);
	assert.equal(tecla("d", { ctrlKey: true, shiftKey: true, altKey: true }), null);
	assert.equal(tecla("Escape", { ctrlKey: true }), null);
});

test("el PNG del dibujo llega como imagen del mensaje, aceptado por la entrada de texto", () => {
	const dibujo = { tieneAhora: () => true, exportar: () => png };
	const contenido = contenidoConDibujo("mira esto", dibujo);
	assert.deepEqual(contenido, { text: "mira esto", images: [png] });
	const entrada = parseChatInput({ type: "text", text: contenido.text, images: contenido.images });
	assert.deepEqual(entrada, { type: "text", text: "mira esto", images: [png] });
	// Un dibujo sin texto es un mensaje válido.
	const solo = contenidoConDibujo("", dibujo);
	assert.deepEqual(parseChatInput({ type: "text", text: solo.text, images: solo.images }), { type: "text", text: "", images: [png] });
});

test("el PNG del dibujo llega como imagen del razonamiento de un problema de práctica", () => {
	const dibujo = { tieneAhora: () => true, exportar: () => png };
	const occurrence = { messageId: "pose", contentIndex: 0, toolCallId: "call", toolName: "problem" };
	const contenido = contenidoConDibujo("", dibujo);
	const entrada = parseChatInput({ type: "thinking", problemCallId: "call", text: contenido.text, images: contenido.images, occurrence });
	assert.equal(entrada.type, "thinking");
	assert.deepEqual(entrada.type === "thinking" && entrada.images, [png]);
});

test("sin dibujo no se añade ninguna imagen, y no se exporta nada", () => {
	let exportado = 0;
	const vacio = { tieneAhora: () => false, exportar: () => { exportado++; return png; } };
	assert.deepEqual(contenidoConDibujo("hola", vacio), { text: "hola", images: [] });
	assert.deepEqual(contenidoConDibujo("hola", undefined), { text: "hola", images: [] });
	assert.equal(exportado, 0);
});

test("con el dock colapsado el panel no se ve y el atajo de abrir no actúa; el dibujo no se toca", () => {
	assert.equal(panelVisible(true, true, false), true);
	assert.equal(panelVisible(true, true, true), false);
	assert.equal(panelVisible(true, false, false), false);
	assert.equal(puedeAbrirConAtajo(true, false), true);
	assert.equal(puedeAbrirConAtajo(true, true), false);
	assert.equal(puedeAbrirConAtajo(false, false), false);
	const con = reducirDibujo(ESTADO_INICIAL, { tipo: "trazo", trazo: lapiz([0, 0], [5, 5]) });
	assert.equal(hayTinta(con.strokes), true);
});
