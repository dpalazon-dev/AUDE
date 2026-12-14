import assert from "node:assert/strict";
import { test } from "node:test";
import { isModelReplyError, ModelReplyError, StudyError } from "../src/estudio/study/types.ts";

/** What a second copy of the class (another bundle chunk) produces: same name and fields, but not an instance of ours. */
class CopiedModelReplyError extends Error {
	summary: string; detail: string; model: string; kind: string;
	constructor(summary = "Resumen", detail = "Detalle", model = "m", kind = "provider") {
		super(`${summary}: ${detail}`);
		this.name = "ModelReplyError";
		this.summary = summary; this.detail = detail; this.model = model; this.kind = kind;
	}
}

test("isModelReplyError accepts the real class and a copy of it from another module instance", () => {
	assert.ok(isModelReplyError(new ModelReplyError("a", "b", "m", "format")));
	const copy = new CopiedModelReplyError();
	assert.equal(copy instanceof ModelReplyError, false);
	assert.ok(isModelReplyError(copy));
});

test("isModelReplyError rejects other errors and malformed shapes", () => {
	assert.equal(isModelReplyError(new Error("x")), false);
	assert.equal(isModelReplyError(new StudyError("INVALID_INPUT", "x")), false);
	assert.equal(isModelReplyError({ name: "ModelReplyError", summary: "a", detail: "b", model: "m", kind: "provider" }), false);
	assert.equal(isModelReplyError(new CopiedModelReplyError("a", "b", "m", "other")), false);
	const noDetail = new CopiedModelReplyError(); (noDetail as { detail: unknown }).detail = 3;
	assert.equal(isModelReplyError(noDetail), false);
	assert.equal(isModelReplyError(null), false);
});

test("the Estudio route returns the failure parts for a model error from another module copy", async () => {
	const { mkdtempSync, rmSync } = await import("node:fs");
	const { tmpdir } = await import("node:os");
	const { join } = await import("node:path");
	const root = mkdtempSync(join(tmpdir(), "lh-estudio-error-"));
	process.env.LH_DATA_DIR = join(root, "data");
	process.env.LH_AUTH_FILE = join(root, "auth.json");
	try {
		const { llamarEstudio } = await import("../src/server/estudio.ts");
		const global = globalThis as typeof globalThis & { __lhEstudio?: unknown };
		const previous = global.__lhEstudio;
		global.__lhEstudio = { operaciones: { falla: async () => { throw new CopiedModelReplyError("Sin saldo", "quota", "gpt", "provider"); } } };
		try {
			const response = await llamarEstudio(new Request("http://localhost/api/estudio", { method: "POST", body: JSON.stringify({ operation: "falla" }) }));
			assert.equal(response.status, 500);
			const body = await response.json() as { error: string; failure?: unknown };
			assert.deepEqual(body.failure, { summary: "Sin saldo", detail: "quota", model: "gpt", kind: "provider" });
			assert.equal(body.error, "Sin saldo: quota");
		} finally { global.__lhEstudio = previous; }
	} finally { rmSync(root, { recursive: true, force: true }); }
});
