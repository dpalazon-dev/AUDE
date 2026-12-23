import React from "react";
(globalThis as Record<string, unknown>).React = React;
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { CabeceraDeConversacion } from "../components/cabecera-de-conversacion.tsx";
import { TopBar } from "../components/top-bar.tsx";

// Cabecera fina del chat (rediseño del chat, 16-dic-2026): título pequeño con menú ▾ y la fase discreta a su lado.
const noop = () => {};
const base = { titulo: "Error aleatorio", fase: "chat" as const, practica: false, renombrando: false, borrador: "", inputRef: { current: null }, onBorrador: noop, onConfirmar: noop, onTeclaDelCampo: noop,
	onRenombrar: noop, onExportar: noop };

describe("CabeceraDeConversacion", () => {
	it("el título es pequeño (cuerpo-ui-fuerte) y abre un menú: un solo botón con el ▾", () => {
		const html = renderToStaticMarkup(<CabeceraDeConversacion {...base} />);
		assert.match(html, /data-testid="titulo-conversacion"/);
		assert.match(html, /class="[^"]*cuerpo-ui-fuerte/);
		assert.doesNotMatch(html, /titulo-pagina|text-xl|font-title/, "ya no es un título de página");
		assert.match(html, /aria-haspopup="menu"/);
		assert.match(html, /aria-label="Opciones de la conversación «Error aleatorio»"/);
		assert.match(html, />Error aleatorio</);
		assert.match(html, /lucide-chevron-down/);
	});

	it("la fase queda junto al título, discreta, y no aparecen ni «Mapa» ni el anillo de cobertura", () => {
		const html = renderToStaticMarkup(<CabeceraDeConversacion {...base} fase="probe" />);
		assert.match(html, /data-testid="phase-chip"[^>]*data-phase="probe"[^>]*>Sondeo</);
		assert.ok(html.indexOf('data-testid="titulo-conversacion"') < html.indexOf('data-testid="phase-chip"'), "la fase va después del título");
		assert.doesNotMatch(html, /data-testid="plan-chip"/);
		assert.doesNotMatch(html, />Mapa</);
	});

	it("en una práctica, la fase se cambia por «Práctica» (en español)", () => {
		const html = renderToStaticMarkup(<CabeceraDeConversacion {...base} practica />);
		assert.match(html, />Práctica</);
		assert.doesNotMatch(html, /Practice/);
	});

	it("renombrando, el título es un campo con nombre accesible", () => {
		const html = renderToStaticMarkup(<CabeceraDeConversacion {...base} renombrando borrador="Nuevo nombre" />);
		assert.match(html, /<input[^>]*aria-label="Título de la conversación"[^>]*value="Nuevo nombre"/);
		assert.doesNotMatch(html, /aria-haspopup="menu"/);
	});

	it("la columna es la de lectura: el título se alinea con los mensajes", () => {
		assert.match(renderToStaticMarkup(<CabeceraDeConversacion {...base} />), /max-w-\[47rem\]/);
	});
});

describe("TopBar fina", () => {
	it("con `fina`, la barra queda a la altura de los controles de la ventana (44 px), con el hueco de Windows", () => {
		const fina = renderToStaticMarkup(<TopBar fina sidebarToggle={false}><span /></TopBar>);
		assert.match(fina, /h-11/);
		assert.match(fina, /lh-wco-gutter/);
		assert.doesNotMatch(fina, /h-15/);
		assert.match(renderToStaticMarkup(<TopBar sidebarToggle={false}><span /></TopBar>), /h-15/);
	});
});
