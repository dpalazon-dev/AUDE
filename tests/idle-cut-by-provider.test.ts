import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, mock, test } from "node:test";
import { normalizeContext } from "@earendil-works/pi-ai";
import { IDLE_TIMEOUT_MESSAGE } from "../src/core/error-del-proveedor.ts";

// Isolated like the other engine tests: the only boundary is fetch, which here never answers.
const directory = fs.mkdtempSync(path.join(os.tmpdir(), "lh-idle-cut-"));
const originalEnv = process.env, originalFetch = globalThis.fetch;
process.env = { PATH: originalEnv.PATH, HOME: directory, NODE_ENV: "test", NODE_TEST_CONTEXT: originalEnv.NODE_TEST_CONTEXT, LH_DATA_DIR: directory, LH_AUTH_FILE: path.join(directory, "auth.json"), ANTHROPIC_API_KEY: "fixture" };
fs.writeFileSync(process.env.LH_AUTH_FILE!, "{}");
globalThis.fetch = (_input, init) => new Promise((_resolve, reject) => {
	init?.signal?.addEventListener("abort", () => reject(new Error("aborted")));
});
const { piEngineForSpec } = await import("../src/agent/models.ts");
after(() => { process.env = originalEnv; globalThis.fetch = originalFetch; fs.rmSync(directory, { recursive: true, force: true }); });

test("an API-key provider that goes silent for 90 s ends in the idle-timeout error", async (t) => {
	mock.timers.enable({ apis: ["setTimeout"] });
	t.after(() => mock.timers.reset());
	const engine = piEngineForSpec({ provider: "anthropic", id: "claude-sonnet-4-6" });
	const result = engine.streamFn(engine.model, normalizeContext({ systemPrompt: "s", messages: [{ role: "user", content: "hi", timestamp: 1 }] })).result();
	await new Promise<void>((resolve) => setImmediate(resolve));
	mock.timers.tick(90_000);
	const final = await result;
	assert.equal(final.stopReason, "error");
	assert.equal(final.errorMessage, IDLE_TIMEOUT_MESSAGE);
});

// ChatGPT, native subscriptions and Claude Code are deliberately not cut: they run the app's tools inside the
// stream. They need real auth or a spawned CLI, so their absence of a cut is not exercised here without test-only seams.
