/**
 * `EntradaDelTutor` vive en `AppShell`, que se renderiza en el servidor: sin DOM global (ni `window` ni `document`) no debe
 * tocar el navegador durante el render, solo en efectos.
 */
import React from "react";
import assert from "node:assert/strict";
import { test } from "node:test";
import { renderToString } from "react-dom/server";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime.js";
import { PathnameContext } from "next/dist/shared/lib/hooks-client-context.shared-runtime.js";
import { InteractionLayersProvider } from "../components/interaction-layers.tsx";
import { EntradaDelTutor } from "../components/estudio/entrada-del-tutor.tsx";

test("se renderiza en el servidor sin DOM global y no pinta nada", () => {
	assert.equal(typeof document, "undefined");
	assert.equal(typeof window, "undefined");
	const router = { push() {}, replace() {}, refresh() {}, back() {}, forward() {}, prefetch() {} };
	const html = renderToString(
		<InteractionLayersProvider><AppRouterContext.Provider value={router as never}><PathnameContext.Provider value="/plan/p1"><EntradaDelTutor /></PathnameContext.Provider></AppRouterContext.Provider></InteractionLayersProvider>,
	);
	assert.equal(html, "");
});
