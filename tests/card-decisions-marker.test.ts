/**
 * El marcador `card-decisions` (Aude): lo que quien estudia decidió sobre las propuestas del tutor, escrito antes de su siguiente
 * mensaje. Aquí, lo que le toca al núcleo y a la vista: el modelo lo lee como historial, no despierta al tutor y no se ve.
 * Cuándo se escribe está en `estudio-decisiones-en-contexto.test.ts` y el cableado del chat, en `estudio-chat-handler.test.ts`.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { nativeInputCause, newCardDecisionsMessage, newUserMessage, toLlmMessages, type LhMessage } from "../src/core/native-messages.ts";
import { projectView } from "../src/core/view.ts";

const marker = newCardDecisionsMessage(
	"[Study context] — since your last turn he decided on proposals you made in this conversation: applied the proposed plan «Cálculo».",
	{ reportadas: [{ id: "plan:p1", estado: "aceptada" }] },
);

describe("card-decisions marker", () => {
	it("is model-only and neutral: it neither is the learner's input nor wakes the tutor", () => {
		assert.equal(marker.display, false);
		assert.equal(nativeInputCause(marker as unknown as LhMessage as never, []), "neutral");
	});

	it("reaches the model as a user-role text with its content", () => {
		const wire = toLlmMessages([marker, newUserMessage("vale")] as never);
		assert.equal(wire[0]!.role, "user");
		assert.equal((wire[0]!.content as { text: string }[])[0]!.text, marker.content);
	});

	it("projects to nothing: the card already shows how it was decided", () => {
		assert.deepEqual(projectView([marker, newUserMessage("vale")] as never).map((m) => m.role), ["user"]);
	});
});
