/**
 * phases — the event-driven phase chain (docs/archive/probe-teach-split.md §4).
 *
 * chat ends at the first CONCLUDED start_probe (or, legacy, any probe/recall/probe_done call);
 * probe ends at the first CONCLUDED probe_done (output-available); teaching
 * begins at the FIRST nodeId-tagged quiz CALL (the inferred seam, owner
 * ruling 2026-09-26 — the verdict death: presenting the plan ends the
 * teacher's turn, the learner's reply is natural text, and nothing flips
 * the phase until a question ABOUT a plan node is actually posed). No
 * stored-tree seam: the phase is a pure fold over the transcript, so it can
 * never stick (the old currentNodeId-based phaseOfTree read a field nothing
 * ever set).
 */
import assert from "node:assert";
import test from "node:test";
import type { LhViewMessage } from "../src/core/view.ts";
import { phaseAt3, phaseTimeline, type Phase } from "../src/core/phases.ts";

/** Text-only user message. */
function user(text: string): LhViewMessage {
	return { id: `u_${text}`, role: "user", parts: [{ type: "text", text }] };
}

/** An assistant message carrying a tool part in the given state. */
function assistantTool(
	name: string,
	state: "input-available" | "output-available" | "output-error",
	output?: unknown,
): LhViewMessage {
	return {
		id: `a_${name}_${state}_${Math.random().toString(36).slice(2, 6)}`,
		role: "assistant",
		parts: [{ type: `tool-${name}`, state, ...(output !== undefined ? { output } : {}) } as never],
	};
}

/** A quiz call with its parsed input — `nodeId` present iff tagged. */
function assistantQuiz(input: Record<string, unknown> | undefined): LhViewMessage {
	return {
		id: `a_quiz_${Math.random().toString(36).slice(2, 6)}`,
		role: "assistant",
		parts: [{ type: "tool-quiz", ...(input !== undefined ? { input } : {}) } as never],
	};
}

/** A concluded start_probe (the chat→probe seam). */
const STARTED = (): LhViewMessage => assistantTool("start_probe", "output-available", { ok: true });

const DONE_ASSESSMENT = { assessment: { strands: [{ strand: "s", assessment: "a" }] } };
const PLAN_OK = { ok: true, tree: { nodes: [{ id: "n1", title: "N" }], edges: [] } };

test("phaseAt3: probe until a concluded probe_done; plan until the first nodeId-tagged quiz; teach after", () => {
	const probe = phaseAt3([user("teach me calculus"), STARTED(), assistantQuiz({ question: "q", correctAnswer: "a" })]);
	assert.equal(probe, "probe", "an UNTAGGED quiz alone never ends the probe (probe quizzes carry no nodeId)");

	const concluded = phaseAt3([
		user("teach me"),
		assistantTool("probe_done", "output-available", DONE_ASSESSMENT),
	]);
	assert.equal(concluded, "plan", "a concluded probe_done ends the probe (planning begins)");

	const presented = phaseAt3([
		user("teach me"),
		assistantTool("probe_done", "output-available", DONE_ASSESSMENT),
		assistantTool("plan_init", "output-available", PLAN_OK),
		user("looks good, go"),
	]);
	assert.equal(presented, "plan", "plan_init + the learner's go-ahead TEXT present and sanction nothing");

	const teaching = phaseAt3([
		user("teach me"),
		assistantTool("probe_done", "output-available", DONE_ASSESSMENT),
		assistantTool("plan_init", "output-available", PLAN_OK),
		user("looks good, go"),
		assistantQuiz({ question: "q", nodeId: "gravity-basics", correctAnswer: "a" }),
	]);
	assert.equal(teaching, "teach", "the first nodeId-tagged quiz CALL is where teaching begins");

	const failedPlan = phaseAt3([
		user("teach me"),
		assistantTool("probe_done", "output-available", DONE_ASSESSMENT),
		assistantTool("plan_init", "output-error", { ok: false, error: "bad mermaid" }),
		assistantQuiz({ question: "q", nodeId: "n1", correctAnswer: "a" }),
	]);
	assert.equal(failedPlan, "teach", "a tagged quiz begins teaching even after a failed init attempt");
});

test("phaseAt3: the tag is the seam — natural text and untagged questions never start teaching", () => {
	const plainText = phaseAt3([
		user("teach me"),
		assistantTool("probe_done", "output-available", DONE_ASSESSMENT),
		assistantTool("plan_init", "output-available", PLAN_OK),
		user("The plan is accepted — begin teaching."), // words alone
		assistantQuiz({ question: "ad-hoc check", correctAnswer: "a" }), // untagged
	]);
	assert.equal(plainText, "plan", "only a nodeId-tagged quiz flips the seam — text and ad-hoc checks never do");

	const taggedOutOfOrder = phaseAt3([
		user("teach me"),
		assistantQuiz({ question: "q", nodeId: "n1", correctAnswer: "a" }), // before probe_done
	]);
	assert.equal(taggedOutOfOrder, "chat", "the chain never skips");
	const taggedInProbe = phaseAt3([
		user("teach me"),
		STARTED(),
		assistantQuiz({ question: "q", nodeId: "n1", correctAnswer: "a" }), // before probe_done
	]);
	assert.equal(taggedInProbe, "probe", "the chain never skips");
});

test("phaseAt3: a mere probe_done CALL (input-available, not yet concluded) keeps the probe open", () => {
	const still = phaseAt3([user("teach me"), assistantTool("probe_done", "input-available")]);
	assert.equal(still, "probe");
});

test("phaseAt3 and phaseTimeline: explicit probe refusals never advance the UI phase", () => {
	const refused = assistantTool("probe_done", "output-available", { ok: false, error: "question open" });
	const errored = assistantTool("probe_done", "output-error", { ok: true });
	const tagged = assistantQuiz({ nodeId: "n1" });
	const clean = assistantTool("probe_done", "output-available", { ok: true });
	const messages = [refused, errored, tagged, clean, tagged];
	assert.equal(phaseAt3(messages, 2), "probe");
	assert.deepEqual(phaseTimeline(messages), ["probe", "probe", "probe", "plan", "teach"]);
});

test("phaseAt3: transcripts without start_probe or probe calls read as chat", () => {
	const legacy = phaseAt3([user("teach me lacan"), assistantTool("plan_init", "output-available", PLAN_OK)]);
	assert.equal(legacy, "chat", "plan_init alone never flips a phase post-split");
});

test("phaseTimeline: folds messages into phase spans for the dividers", () => {
	const timeline = phaseTimeline([
		user("teach me"),
		STARTED(),
		assistantTool("quiz", "output-available"),
		assistantTool("probe_done", "output-available", DONE_ASSESSMENT),
		assistantTool("plan_init", "output-available", PLAN_OK),
		user("what does node 1 mean?"), // side question — still planning
		user("go on"),
		assistantQuiz({ question: "q", nodeId: "n1", correctAnswer: "a" }),
		assistantQuiz({ question: "q2", nodeId: "n2", correctAnswer: "a" }),
	]);
	assert.deepEqual(timeline satisfies Phase[], ["chat", "probe", "probe", "plan", "plan", "plan", "plan", "teach", "teach"]);
	assert.equal(timeline.length, 9);
});

test("phaseAt3: legacy untagged quiz/explain in chat moves to probe at that call; tagged never does", () => {
	for (const type of ["tool-quiz", "tool-explain"]) {
		const untagged = (input?: unknown): LhViewMessage => ({ id: "u", role: "assistant", parts: [{ type, ...(input !== undefined ? { input } : {}) } as never] });
		assert.equal(phaseAt3([user("hi"), untagged({ question: "q" })]), "probe", type);
		assert.equal(phaseAt3([user("hi"), untagged()]), "probe", type);
		assert.equal(phaseAt3([user("hi"), untagged({ nodeId: "" })]), "probe", "an empty nodeId is untagged");
		assert.equal(phaseAt3([user("hi"), untagged({ nodeId: "n1" })]), "chat", "a tagged call alone never moves chat to probe");
	}
	const messages = [user("hi"), assistantQuiz({ question: "q" }), assistantTool("probe_done", "output-available", DONE_ASSESSMENT)];
	assert.deepEqual(phaseTimeline(messages), ["chat", "probe", "plan"]);
	assert.equal(phaseAt3(messages, 1), "probe");
	assert.equal(phaseAt3([user("hi"), assistantQuiz({ question: "q", nodeId: "n1" })]), "chat");
});

test("phaseAt3: empty transcript is chat", () => {
	assert.equal(phaseAt3([]), "chat");
});

// ─── the native fold (phaseAt3Lh over LhMessage[]) ──────────────────────────

import type { LhMessage } from "../src/core/native-messages.ts";
import { phaseAt3Lh } from "../src/core/phases.ts";

/** A native toolResult (the probe_done conclusion). */
function toolResult(toolName: string, isError = false): LhMessage {
	return {
		id: `tr_${toolName}_${Math.random().toString(36).slice(2, 6)}`,
		role: "toolResult",
		toolCallId: `call_${toolName}`,
		toolName,
		content: [{ type: "text", text: "ok" }],
		isError,
		timestamp: Date.now(),
	} as LhMessage;
}

/** A native assistant message carrying a quiz toolCall — arguments carry
 *  `nodeId` iff tagged (exactly what the wire would persist). */
function assistantQuizCall(arguments_: Record<string, unknown>): LhMessage {
	return {
		id: `a_${Math.random().toString(36).slice(2, 6)}`,
		role: "assistant",
		content: [{ type: "toolCall", id: "call_quiz", name: "quiz", arguments: arguments_ }],
		stopReason: "toolUse",
		usage: undefined,
		timestamp: Date.now(),
	} as unknown as LhMessage;
}

function assistantProbeCall(): LhMessage {
	return {
		...assistantQuizCall({}),
		content: [{ type: "toolCall", id: "call_probe_done", name: "probe_done", arguments: {} }],
	} as LhMessage;
}

test("phaseAt3Lh (native fold): probe→plan at the clean probe_done result; plan→teach at the first tagged quiz CALL", () => {
	const done = toolResult("probe_done");
	const call = assistantProbeCall();
	const tagged = assistantQuizCall({ question: "q", nodeId: "gravity-basics", correctAnswer: "a" });
	const untagged = assistantQuizCall({ question: "q", correctAnswer: "a" });

	assert.equal(phaseAt3Lh([call, done, untagged]), "plan", "an untagged quiz call never starts teaching");
	assert.equal(phaseAt3Lh([call, done, tagged]), "teach", "the tagged quiz CALL is the seam");
	assert.equal(phaseAt3Lh([tagged]), "chat", "the chain never skips (tag before probe_done)");
	assert.equal(
		phaseAt3Lh([call, toolResult("probe_done", true), tagged]),
		"probe",
		"an ERRORED probe_done concludes nothing",
	);
	// The two folds agree on the same settled transcript (the view projection
	// of the tagged call carries its arguments as the part input).
	assert.equal(
		phaseAt3Lh([call, done, tagged]),
		phaseAt3([
			{ parts: [{ type: "tool-probe_done", state: "output-available" } as never] },
			{ parts: [{ type: "tool-quiz", input: { nodeId: "gravity-basics" } } as never] },
		]),
	);
});

test("phaseAt3Lh (native fold): an untagged quiz/explain call in chat moves to probe; a tagged one never does", () => {
	const explainCall = (args: Record<string, unknown>): LhMessage => ({
		...assistantQuizCall({}),
		content: [{ type: "toolCall", id: "call_explain", name: "explain", arguments: args }],
	} as LhMessage);
	assert.equal(phaseAt3Lh([assistantQuizCall({ question: "q" })]), "probe");
	assert.equal(phaseAt3Lh([assistantQuizCall({ question: "q", nodeId: "" })]), "probe");
	assert.equal(phaseAt3Lh([explainCall({ prompt: "p" })]), "probe");
	assert.equal(phaseAt3Lh([assistantQuizCall({ question: "q", nodeId: "n1" })]), "chat");
	assert.equal(phaseAt3Lh([explainCall({ nodeId: "n1" })]), "chat");
	// the two folds agree
	const lh = [assistantQuizCall({ question: "q" }), assistantProbeCall(), toolResult("probe_done")];
	const view = [
		{ parts: [{ type: "tool-quiz", input: { question: "q" } } as never] },
		{ parts: [{ type: "tool-probe_done", state: "output-available" } as never] },
	];
	assert.equal(phaseAt3Lh(lh, 0), phaseAt3(view, 0));
	assert.equal(phaseAt3Lh(lh, 0), "probe");
});

// ─── the explain mechanic at the seam (owner 2026-09-27) ───────────────────
// Both quizzing tools (quiz OR explain, whichever the settings armed) open
// teaching — the seam is structural, not name-bound to the MC tool.

test("phaseAt3 + phaseAt3Lh: a tagged explain CALL is the plan→teach seam too", () => {
	const done = toolResult("probe_done");
	const call = assistantProbeCall();
	const explainCall = (args: Record<string, unknown>): LhMessage =>
		({
			id: "a_explain",
			role: "assistant",
			content: [{ type: "toolCall", id: "call_explain", name: "explain", arguments: args }],
			timestamp: Date.now(),
		}) as unknown as LhMessage;

	const tagged = explainCall({ question: "q", correctAnswer: "a", explanation: "e", nodeId: "gravity-basics" });
	const untagged = explainCall({ question: "q", correctAnswer: "a", explanation: "e" });

	assert.equal(phaseAt3Lh([call, done, untagged]), "plan", "an untagged explain never starts teaching");
	assert.equal(phaseAt3Lh([call, done, tagged]), "teach", "the tagged explain CALL is the seam");
	assert.equal(
		phaseAt3Lh([call, done, tagged]),
		phaseAt3([
			{ parts: [{ type: "tool-probe_done", state: "output-available" } as never] },
			{ parts: [{ type: "tool-explain", input: { nodeId: "gravity-basics" } } as never] },
		]),
		"the two folds agree on the explain mechanic",
	);
});

// ─── the chat phase (start_probe seam + legacy records) ─────────────────────

/** A native assistant message with one toolCall of the given name. */
function nativeCall(name: string, id: string, stopReason = "toolUse"): LhMessage {
	return {
		id: `a_${id}`,
		role: "assistant",
		content: [{ type: "toolCall", id, name, arguments: {} }],
		stopReason,
		timestamp: Date.now(),
	} as unknown as LhMessage;
}

function nativeResult(name: string, callId: string, extra: { isError?: boolean; details?: unknown } = {}): LhMessage {
	return {
		id: `r_${callId}`,
		role: "toolResult",
		toolCallId: callId,
		toolName: name,
		content: [{ type: "text", text: "ok" }],
		isError: extra.isError ?? false,
		...(extra.details !== undefined ? { details: extra.details } : {}),
		timestamp: Date.now(),
	} as unknown as LhMessage;
}

test("chat → probe only through a CONCLUDED start_probe (view fold)", () => {
	assert.equal(phaseAt3([user("hi")]), "chat");
	assert.equal(phaseAt3([user("hi"), assistantTool("start_probe", "input-available")]), "chat", "a bare call is not concluded");
	assert.equal(phaseAt3([user("hi"), assistantTool("start_probe", "output-error", { ok: true })]), "chat", "an errored call concludes nothing");
	assert.equal(phaseAt3([user("hi"), assistantTool("start_probe", "output-available", { ok: false, error: "open question" })]), "chat", "a refusal concludes nothing");
	assert.equal(phaseAt3([user("hi"), STARTED()]), "probe");
	assert.equal(phaseAt3([user("hi"), STARTED(), assistantTool("probe_done", "output-available", DONE_ASSESSMENT)]), "plan");
});

test("legacy: a probe/recall/probe_done call while still chatting means the record was already probing", () => {
	for (const name of ["probe", "recall", "probe_done"]) {
		assert.equal(phaseAt3([user("hi"), assistantTool(name, "input-available")]), "probe", name);
	}
	// A legacy record that only chatted or framed stays in chat.
	assert.equal(phaseAt3([user("hi"), assistantTool("ask_user_question", "output-available"), user("20 min")]), "chat");
	// The same message can flip chat→probe→plan (a legacy probe_done is also the conclusion).
	assert.equal(phaseAt3([user("hi"), assistantTool("probe_done", "output-available", DONE_ASSESSMENT)]), "plan");
	assert.deepEqual(
		phaseTimeline([user("hi"), assistantTool("probe", "output-available"), assistantTool("probe_done", "output-available", DONE_ASSESSMENT)]),
		["chat", "probe", "plan"],
	);
});

test("phaseTimeline(m)[i] === phaseAt3(m, i) across chat, legacy and normal records", () => {
	const records: LhViewMessage[][] = [
		[],
		[user("hi"), user("more")],
		[user("hi"), STARTED(), assistantTool("probe_done", "output-available", DONE_ASSESSMENT), assistantQuiz({ nodeId: "n1" })],
		[user("hi"), assistantTool("recall", "output-available"), assistantTool("probe_done", "output-available", DONE_ASSESSMENT), assistantQuiz({ nodeId: "n1" })],
		[user("hi"), assistantTool("start_probe", "output-available", { ok: false }), STARTED()],
	];
	for (const messages of records) {
		const timeline = phaseTimeline(messages);
		assert.equal(timeline.length, messages.length);
		timeline.forEach((phase, i) => assert.equal(phase, phaseAt3(messages, i), `index ${i}`));
	}
});

test("phaseAt3Lh (native fold): chat → probe at the concluded start_probe result, legacy calls move to probe at the call", () => {
	const start = nativeCall("start_probe", "sp1");
	const startOk = nativeResult("start_probe", "sp1", { details: { ok: true } });
	const startRefused = nativeResult("start_probe", "sp1", { details: { ok: false } });
	const startErrored = nativeResult("start_probe", "sp1", { isError: true });
	assert.equal(phaseAt3Lh([]), "chat");
	assert.equal(phaseAt3Lh([start]), "chat", "the call alone concludes nothing");
	assert.equal(phaseAt3Lh([start, startRefused]), "chat");
	assert.equal(phaseAt3Lh([start, startErrored]), "chat");
	assert.equal(phaseAt3Lh([nativeCall("start_probe", "sp1", "aborted"), startOk]), "chat", "a call from an aborted generation grants nothing");
	assert.equal(phaseAt3Lh([start, startOk]), "probe");
	assert.equal(phaseAt3Lh([start, startOk], 0), "chat", "upToIndex stops before the result");
	assert.equal(phaseAt3Lh([start, startOk, assistantProbeCall(), toolResult("probe_done")]), "plan");
	for (const name of ["probe", "recall", "probe_done"]) {
		assert.equal(phaseAt3Lh([nativeCall(name, "c1")]), "probe", `legacy ${name}`);
	}
	assert.equal(phaseAt3Lh([nativeCall("ask_user_question", "q1")]), "chat");
	// Agreement with the view fold.
	assert.equal(
		phaseAt3Lh([start, startOk]),
		phaseAt3([{ parts: [{ type: "tool-start_probe", state: "output-available", output: { ok: true } } as never] }]),
	);
	assert.equal(
		phaseAt3Lh([nativeCall("probe", "c1")]),
		phaseAt3([{ parts: [{ type: "tool-probe", state: "input-available" } as never] }]),
	);
});
