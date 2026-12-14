/**
 * El marcador `unit-practice` (Aude): la práctica de la unidad de la conversación, escrita justo antes del siguiente
 * mensaje de quien estudia. Aquí, lo que le toca al núcleo y a la vista: el modelo lo lee como historial, no despierta
 * al tutor, se ve como una sola línea. Cuándo se escribe está en `estudio-practica-en-contexto.test.ts` y el cableado
 * del chat en `estudio-chat-handler.test.ts`.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import React from "react";
import { UnitPracticeLine } from "../components/estudio/practica-de-la-unidad.tsx";
import { nativeInputCause, newUnitPracticeMessage, newUserMessage, toLlmMessages, type LhMessage, type UnitPracticeDetails } from "../src/core/native-messages.ts";
import { projectView } from "../src/core/view.ts";

const details: UnitPracticeDetails = { clave: "2|2026-12-14T10:00:00.000Z|3|2026-12-20", titulo: "Leyes de Newton", calificados: 2, ultima: "2026-12-14", fidelidad: 3, proximoRepaso: "2026-12-20" };
const marker = newUnitPracticeMessage("[Study context] — the practice of this conversation's unit «Leyes de Newton», as the application records it now: graded attempts: 2 (last 2026-12-14, fidelity 3/3); next review: 2026-12-20.", details);

describe("unit-practice marker", () => {
	it("is neutral: it neither is the learner's input nor wakes the tutor", () => {
		assert.equal(nativeInputCause(marker as unknown as LhMessage as never, []), "neutral");
	});

	it("reaches the model as a user-role text with its content", () => {
		const wire = toLlmMessages([marker, newUserMessage("guárdame")] as never);
		assert.equal(wire[0]!.role, "user");
		assert.equal((wire[0]!.content as { text: string }[])[0]!.text, marker.content);
	});

	it("projects to ONE data part on the user side, never a text bubble", () => {
		const view = projectView([marker] as never);
		assert.equal(view.length, 1);
		assert.equal(view[0]!.role, "user");
		assert.equal(view[0]!.parts.length, 1);
		const part = view[0]!.parts[0] as { type: string; data: unknown };
		assert.equal(part.type, "data-unit-practice");
		assert.deepEqual(part.data, details);
	});

	it("renders as one line in Spanish", () => {
		const html = renderToStaticMarkup(React.createElement(UnitPracticeLine, { data: details }));
		const text = html.replace(/<[^>]+>/g, "").replace(/&quot;|&#x27;/g, "'");
		assert.equal(text, "Práctica de «Leyes de Newton»: 2 intentos valorados, el último el 14 dic (3/3) · próximo repaso: 20 dic.");
	});

	it("says one attempt in the singular and drops the review when there is none", () => {
		const html = renderToStaticMarkup(React.createElement(UnitPracticeLine, { data: { ...details, calificados: 1, proximoRepaso: null } }));
		assert.equal(html.replace(/<[^>]+>/g, ""), "Práctica de «Leyes de Newton»: 1 intento valorado, el último el 14 dic (3/3).");
	});
});
