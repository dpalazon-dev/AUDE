import assert from "node:assert/strict";
import { mock, test } from "node:test";
import type { Api, AssistantMessage, Model, StreamFunction } from "@earendil-works/pi-ai";
import { AssistantMessageEventStream } from "@earendil-works/pi-ai/utils/event-stream";
import { IDLE_TIMEOUT_MESSAGE } from "../src/core/error-del-proveedor.ts";
import { withIdleTimeout } from "../src/agent/idle-timeout.ts";

const model = { id: "fixture-model", provider: "fixture", api: "openai-completions" } as unknown as Model<Api>;
const context = { messages: [] } as never;
const usage = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 0, cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } };
const message = (text: string, stopReason: AssistantMessage["stopReason"] = "stop"): AssistantMessage => ({ role: "assistant", api: "openai-completions", provider: "fixture", model: "fixture-model", content: [{ type: "text", text }], stopReason, timestamp: Date.now(), usage } as AssistantMessage);
const settle = () => new Promise<void>((resolve) => setImmediate(resolve));
async function advance(ms: number) { mock.timers.tick(ms); await settle(); }

/** A model call the test drives by hand: it never emits on its own. */
function silentCall() {
	const upstream = new AssistantMessageEventStream();
	let seen: AbortSignal | undefined;
	const inner: StreamFunction = (_model, _context, options) => { seen = options?.signal; return upstream; };
	return { upstream, inner, signal: () => seen };
}

test("a call that emits nothing for 90 s is aborted and ends in an error", async (t) => {
	mock.timers.enable({ apis: ["setTimeout"] });
	t.after(() => mock.timers.reset());
	const call = silentCall();
	const stream = withIdleTimeout(call.inner)(model, context);
	const result = stream.result();
	await advance(89_000);
	assert.equal(call.signal()?.aborted, false);
	await advance(1_000);
	const final = await result;
	assert.equal(final.stopReason, "error");
	assert.equal(final.errorMessage, IDLE_TIMEOUT_MESSAGE);
	assert.equal(call.signal()?.aborted, true);
});

test("the partial answer that did arrive is kept when the call goes silent", async (t) => {
	mock.timers.enable({ apis: ["setTimeout"] });
	t.after(() => mock.timers.reset());
	const call = silentCall();
	const stream = withIdleTimeout(call.inner)(model, context);
	const result = stream.result();
	call.upstream.push({ type: "start", partial: message("half an ans") });
	await settle();
	await advance(90_000);
	const final = await result;
	assert.equal(final.errorMessage, IDLE_TIMEOUT_MESSAGE);
	assert.deepEqual(final.content, [{ type: "text", text: "half an ans" }]);
});

test("a call that keeps emitting every 60 s for five minutes is never cut", async (t) => {
	mock.timers.enable({ apis: ["setTimeout"] });
	t.after(() => mock.timers.reset());
	const call = silentCall();
	const stream = withIdleTimeout(call.inner)(model, context);
	const result = stream.result();
	for (let minute = 0; minute < 5; minute++) {
		await advance(60_000);
		call.upstream.push({ type: "start", partial: message(`part ${minute}`) });
		await settle();
		assert.equal(call.signal()?.aborted, false);
	}
	call.upstream.push({ type: "done", reason: "stop", message: message("whole answer") });
	const final = await result;
	assert.equal(final.stopReason, "stop");
	assert.equal(final.errorMessage, undefined);
});

test("an abort by the caller passes through without the silence message", async (t) => {
	mock.timers.enable({ apis: ["setTimeout"] });
	t.after(() => mock.timers.reset());
	const call = silentCall();
	const caller = new AbortController();
	const stream = withIdleTimeout(call.inner)(model, context, { signal: caller.signal });
	const result = stream.result();
	caller.abort();
	assert.equal(call.signal()?.aborted, true);
	call.upstream.push({ type: "error", reason: "aborted", error: message("", "aborted") });
	const final = await result;
	assert.equal(final.stopReason, "aborted");
	assert.notEqual(final.errorMessage, IDLE_TIMEOUT_MESSAGE);
});
