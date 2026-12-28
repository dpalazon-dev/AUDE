import React from "react";
(globalThis as Record<string, unknown>).React = React;
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { Alert } from "../components/ui/alert.tsx";

// `Alert` de «Estados» en docs/sistema-de-diseno.md: título con lo que no se pudo hacer, causa en una frase y una acción.
describe("Alert", () => {
	it("un error anuncia con role=alert, con título, causa y la acción", () => {
		const html = renderToStaticMarkup(
			<Alert variant="error" title="No se pudo contestar" action={<button type="button">Elegir otro modelo</button>}>
				Ese modelo ya no está disponible.
			</Alert>,
		);
		assert.match(html, /role="alert"/);
		assert.match(html, /data-slot="alert"/);
		assert.match(html, />No se pudo contestar</);
		assert.match(html, /Ese modelo ya no está disponible\./);
		assert.match(html, /<button type="button">Elegir otro modelo<\/button>/);
		assert.ok(html.indexOf("No se pudo contestar") < html.indexOf("Ese modelo") && html.indexOf("Ese modelo") < html.indexOf("Elegir otro modelo"), "título, causa, acción");
	});

	it("la información y el aviso no interrumpen: role=status", () => {
		for (const variant of ["info", "warning"] as const) {
			assert.match(renderToStaticMarkup(<Alert variant={variant} title="Aviso">Algo.</Alert>), /role="status"/);
		}
	});

	it("el color nunca va solo: un icono acompaña al título, y sin acción no hay hueco de botón", () => {
		const html = renderToStaticMarkup(<Alert variant="error" title="Falló">Causa.</Alert>);
		assert.match(html, /<svg[^>]*aria-hidden="true"/);
		assert.doesNotMatch(html, /data-slot="alert-action"/);
	});

	it("sin borde izquierdo (regla del sistema): fondo suave y esquinas redondeadas", () => {
		const html = renderToStaticMarkup(<Alert variant="error" title="Falló">Causa.</Alert>);
		assert.doesNotMatch(html, /border-l/);
		assert.match(html, /rounded-lg/);
	});
});
