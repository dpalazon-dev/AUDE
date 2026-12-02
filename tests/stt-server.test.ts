import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, truncateSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, afterEach, describe, it } from "node:test";
import { DICTADO_MODELO, FALTA_DICTADO } from "../src/core/dictado-modelo.ts";
import { carpetaDictado } from "../src/server/stt-modelo.ts";
import {
	findSttEngine,
	handleTranscribe,
	pcmToWav,
	STT_MAX_PCM_BYTES,
	STT_MISSING_MESSAGE,
	STT_MODEL_FILE,
	findSttModel,
	SttUnavailableError,
	sttDir,
	type Transcriber,
} from "../src/server/stt.ts";

const post = (body: Uint8Array) => new Request("http://127.0.0.1/api/stt/transcribe", { method: "POST", body: body as BodyInit });

describe("local dictation route (ticket 12i)", () => {
	it("passes the raw PCM to the transcriber and returns its text", async () => {
		let seen: Buffer | undefined;
		const fake: Transcriber = async (pcm) => { seen = pcm; return "hola mundo"; };
		const res = await handleTranscribe(post(new Uint8Array([1, 0, 2, 0])), fake);
		assert.equal(res.status, 200);
		assert.deepEqual(await res.json(), { text: "hola mundo" });
		assert.deepEqual([...seen!], [1, 0, 2, 0]);
	});

	it("rejects empty, odd-length and oversized bodies without running the engine", async () => {
		let calls = 0;
		const fake: Transcriber = async () => { calls++; return ""; };
		for (const body of [new Uint8Array(0), new Uint8Array(3), new Uint8Array(STT_MAX_PCM_BYTES + 2)]) {
			const res = await handleTranscribe(post(body), fake);
			assert.equal(res.status, 400);
		}
		assert.equal(calls, 0);
	});

	it("a missing engine is a 503 with the user-facing explanation", async () => {
		const res = await handleTranscribe(post(new Uint8Array(2)), async () => { throw new SttUnavailableError(); });
		assert.equal(res.status, 503);
		assert.deepEqual(await res.json(), { message: STT_MISSING_MESSAGE });
	});

	it("an engine failure is a 500 carrying its message", async () => {
		const res = await handleTranscribe(post(new Uint8Array(2)), async () => { throw new Error("El motor de voz terminó con código 1"); });
		assert.equal(res.status, 500);
		assert.match((await res.json() as { message: string }).message, /código 1/);
	});
});

describe("engine discovery", () => {
	const dir = mkdtempSync(path.join(tmpdir(), "lh-stt-test-"));
	// The downloaded model lives under the user's local app data: point it at a temporary folder.
	const home = mkdtempSync(path.join(tmpdir(), "lh-stt-home-"));
	const saved = { LOCALAPPDATA: process.env.LOCALAPPDATA, HOME: process.env.HOME, USERPROFILE: process.env.USERPROFILE };
	process.env.LOCALAPPDATA = path.join(home, "Local");
	process.env.HOME = process.env.USERPROFILE = home;
	const restore = (key: keyof typeof saved) => { if (saved[key] === undefined) delete process.env[key]; else process.env[key] = saved[key]; };
	const cli = path.join(dir, "bin", process.platform === "win32" ? "parakeet-cli.exe" : "parakeet-cli");
	after(() => {
		for (const key of Object.keys(saved) as (keyof typeof saved)[]) restore(key);
		rmSync(dir, { recursive: true, force: true });
		rmSync(home, { recursive: true, force: true });
	});
	afterEach(() => {
		rmSync(path.join(dir, "models"), { recursive: true, force: true });
		rmSync(carpetaDictado(), { recursive: true, force: true });
	});

	it("LH_STT_DIR wins; otherwise vendor/stt under the working directory", () => {
		assert.equal(sttDir({ LH_STT_DIR: "C:/x/stt" }), path.resolve("C:/x/stt"));
		assert.equal(sttDir({}), path.join(process.cwd(), "vendor", "stt"));
	});

	it("needs both the CLI and a model", () => {
		assert.equal(findSttEngine(dir), null);
		mkdirSync(path.dirname(cli), { recursive: true });
		writeFileSync(cli, "");
		assert.equal(findSttEngine(dir), null, "no model yet");
		mkdirSync(path.join(dir, "models"), { recursive: true });
		writeFileSync(path.join(dir, "models", STT_MODEL_FILE), "");
		assert.deepEqual(findSttEngine(dir), { cli, model: path.join(dir, "models", STT_MODEL_FILE) });
	});

	it("the model the app downloaded counts only when it has the pinned size", () => {
		mkdirSync(path.dirname(cli), { recursive: true });
		writeFileSync(cli, "");
		const managed = path.join(carpetaDictado(), DICTADO_MODELO.file);
		mkdirSync(path.dirname(managed), { recursive: true });
		writeFileSync(managed, "a partial download promoted by mistake");
		assert.equal(findSttModel(dir), null);
		writeFileSync(`${managed}.part`, "still downloading");
		assert.equal(findSttModel(dir), null, "a .part is not the model");
		truncateSync(managed, DICTADO_MODELO.size); // extends the file to its size without writing 670 MB
		assert.deepEqual(findSttEngine(dir), { cli, model: managed });
	});

	it("a model under the engine folder (development) wins over the downloaded one", () => {
		mkdirSync(path.join(dir, "models"), { recursive: true });
		const local = path.join(dir, "models", STT_MODEL_FILE);
		writeFileSync(local, "");
		assert.equal(findSttModel(dir), local);
	});

	it("the engine without the model is unavailable with the message that makes the app offer the download", async () => {
		assert.equal(new SttUnavailableError(FALTA_DICTADO).message, FALTA_DICTADO);
		const res = await handleTranscribe(post(new Uint8Array(2)), async () => { throw new SttUnavailableError(FALTA_DICTADO); });
		assert.equal(res.status, 503);
		assert.deepEqual(await res.json(), { message: FALTA_DICTADO });
	});
});

describe("pcmToWav", () => {
	it("writes a 16 kHz mono 16-bit RIFF header in front of the samples", () => {
		const wav = pcmToWav(Buffer.from([1, 0, 2, 0]));
		assert.equal(wav.length, 48);
		assert.equal(wav.toString("ascii", 0, 4), "RIFF");
		assert.equal(wav.readUInt32LE(4), 40);
		assert.equal(wav.toString("ascii", 8, 12), "WAVE");
		assert.equal(wav.readUInt16LE(20), 1);
		assert.equal(wav.readUInt16LE(22), 1);
		assert.equal(wav.readUInt32LE(24), 16000);
		assert.equal(wav.readUInt32LE(28), 32000);
		assert.equal(wav.readUInt16LE(34), 16);
		assert.equal(wav.toString("ascii", 36, 40), "data");
		assert.equal(wav.readUInt32LE(40), 4);
		assert.deepEqual([...wav.subarray(44)], [1, 0, 2, 0]);
	});
});
