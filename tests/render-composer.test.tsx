/**
 * Composer render tests — the chat input row (content only; the persistent
 * rounded shell lives in the chat view's overlay so it can morph into the
 * question dock without remounting).
 *
 * Same tsx classic-JSX shim as render-cards.test.tsx.
 */
import React from "react";
(globalThis as Record<string, unknown>).React = React;

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { Composer, enterAction } from "../components/composer.tsx";

import type { Dictation } from "../components/dictation.tsx";

const dictado = () => ({ phase: "idle", destinationId: "main", error: null, levelRef: { current: 0 }, active: false, toggle() {}, stop() {}, finish: async () => {}, cancel() {}, clearError() {}, toggleFor() {}, finishFor: async () => {} }) as unknown as Dictation;

function render(
	opts: { busy?: boolean; canSend?: boolean; placeholder?: string; nextProblem?: boolean } = {},
) {
	return renderToStaticMarkup(
		<Composer
			busy={opts.busy ?? false}
			value=""
			onChange={() => {}}
			onSend={() => {}}
			onStop={() => {}}
			canSend={opts.canSend ?? true}
			{...(opts.placeholder ? { placeholder: opts.placeholder } : {})}
			{...(opts.nextProblem ? { nextProblem: true, onNext: () => {} } : {})}
		/>,
	);
}

describe("Composer", () => {
	it("chat placeholder + send button", () => {
		const html = render();
		assert.match(html, /Pregunta, responde o reconduce la lección/, "the default — active sessions");
		assert.ok(html.includes('aria-label="Enviar"'), "send button present");
	});

	it("placeholder is overridable — the new-session page asks its own question", () => {
		const html = render({ placeholder: "¿Qué quieres aprender hoy?" });
		assert.match(html, /¿Qué quieres aprender hoy\?/);
		assert.ok(!html.includes("Pregunta, responde"), "the session placeholder must not ride along");
	});

	it("busy with text: the button STAYS Send (click = steer); busy and empty: it becomes Stop", () => {
		const steering = render({ busy: true, canSend: true });
		assert.ok(steering.includes('aria-label="Enviar"'), "the steer affordance is clickable mid-turn");
		assert.ok(!steering.includes('aria-label="Detener"'), "no morph while there is text to steer with");
		const idleStop = render({ busy: true, canSend: false });
		assert.ok(idleStop.includes('aria-label="Detener"'), "empty composer: stop replaces send while streaming");
	});

	it("one pill, one row: «+», the text, the model label, the mic and Send, in that order", () => {
		const html = renderToStaticMarkup(
			<Composer busy={false} value="" onChange={() => {}} onSend={() => {}} onStop={() => {}} canSend
				modelo={<span data-testid="modelo-etiqueta">opus · medio</span>} dictation={dictado()} />,
		);
		const orden = ['data-testid="attach-files"', "data-file-path-input", 'data-testid="modelo-etiqueta"', 'data-testid="dictation-toggle"', 'aria-label="Enviar"'].map((marca) => html.indexOf(marca));
		assert.ok(orden.every((i) => i >= 0), `todas las piezas: ${orden}`);
		assert.deepEqual([...orden].sort((a, b) => a - b), orden, "orden: + · texto · modelo · micrófono · enviar");
		assert.doesNotMatch(html, />Dictar</, "no wide «Dictar» bar");
		assert.match(html, /aria-label="Adjuntar"/);
	});

	it("without a dictation or a model slot the pill is just «+», text and Send", () => {
		const html = render();
		assert.ok(!html.includes('data-testid="dictation-toggle"'));
		assert.ok(html.includes('data-testid="attach-files"'));
	});

	it("the Send button is a round 36 px control", () => {
		const html = render();
		assert.match(html, /aria-label="Enviar"[^>]*rounded-full|rounded-full[^>]*aria-label="Enviar"/);
		assert.ok(html.includes("size-9"));
	});

	it("disabled when nothing to send", () => {
		const html = render({ canSend: false });
		assert.ok(/aria-label="Enviar"[^>]*disabled|disabled[^>]*aria-label="Enviar"/.test(html), "send disabled");
	});

	it("THE NEXT MORPH (owner round 16 refinement): empty composer in the pause → wide green Siguiente problema", () => {
		const html = render({ canSend: false, nextProblem: true });
		assert.ok(html.includes('data-testid="next-problem-button"'), "the morphed button");
		assert.match(html, /Siguiente problema/, "the label");
		assert.ok(html.includes("bg-success"), "green — the correct-answer register");
		assert.ok(!html.includes('aria-label="Enviar"'), "the square send is gone in the pause");
	});

	it("typing anything returns the regular send button (canSend outranks the morph)", () => {
		const html = render({ canSend: true, nextProblem: true });
		assert.ok(html.includes('aria-label="Enviar"'), "regular send while there is text");
		assert.ok(!html.includes('data-testid="next-problem-button"'), "no next morph with text typed");
	});

	it("busy outranks the morph — stop stays reachable", () => {
		const html = render({ busy: true, canSend: false, nextProblem: true });
		assert.ok(html.includes('aria-label="Detener"'), "stop wins the empty lane mid-turn");
		assert.ok(!html.includes('data-testid="next-problem-button"'), "no next morph mid-turn");
	});
});

// The Enter decision (composer steering, 2026-10-03): while a turn runs,
// typed text makes Enter a STEER; Enter with an empty composer stays the
// stop shortcut. (The plan-verdict accept branch died 2026-09-26 with the
// verdict itself — the post-plan reply is a natural text message.) Pure
// function so the static-render harness can pin it (key events can't be
// simulated in renderToStaticMarkup).
describe("enterAction", () => {
	it("busy stream with text: Enter steers (the queued send)", () => {
		assert.equal(enterAction({ busy: true, canSend: true }), "send");
	});

	it("busy stream, empty composer: Enter stops", () => {
		assert.equal(enterAction({ busy: true, canSend: false }), "stop");
	});

	it("idle: send when there is the text, nothing when there is not", () => {
		assert.equal(enterAction({ busy: false, canSend: true }), "send");
		assert.equal(enterAction({ busy: false, canSend: false }), "none");
	});

	it("the practice pause (owner round 16): Enter on an EMPTY composer fires the move-on signal", () => {
		assert.equal(enterAction({ busy: false, canSend: false, nextProblem: true }), "next");
	});

	it("typing anything outranks the pause — text makes Enter a send again", () => {
		assert.equal(enterAction({ busy: false, canSend: true, nextProblem: true }), "send");
	});

	it("busy outranks the pause — steering and Stop keep their lanes", () => {
		assert.equal(enterAction({ busy: true, canSend: false, nextProblem: true }), "stop");
		assert.equal(enterAction({ busy: true, canSend: true, nextProblem: true }), "send");
	});
});
