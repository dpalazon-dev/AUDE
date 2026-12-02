/** H9: el desarrollo gestionado arranca Next con el secreto por lanzamiento en su entorno. */
import assert from "node:assert/strict";
import childProcess from "node:child_process";
import { EventEmitter } from "node:events";
import { createRequire } from "node:module";
import { dirname } from "node:path";
import { PassThrough } from "node:stream";
import { afterEach, describe, it, mock } from "node:test";
import { fileURLToPath } from "node:url";
import { apiRequestRefusal, browserOnlyMode, desktopAPIAuthorized } from "../src/server/desktop-access.ts";

const require = createRequire(import.meta.url);
const root = dirname(dirname(fileURLToPath(import.meta.url)));
const secret = "b".repeat(64);

type SpawnCall = { command: string; args: string[]; options: { env: Record<string, string | undefined>; cwd: string } };
/** Carga managed-dev.cjs de nuevo con child_process.spawn simulado (el cliente externo). */
function loadWithFakeSpawn(): { startManagedDev: (...args: unknown[]) => Promise<{ url: string }>; calls: SpawnCall[] } {
	const calls: SpawnCall[] = [];
	mock.method(childProcess, "spawn", ((command: string, args: string[], options: SpawnCall["options"]) => {
		calls.push({ command, args, options });
		const child = Object.assign(new EventEmitter(), { stdout: new PassThrough(), stderr: new PassThrough(), pid: 4242, exitCode: null, signalCode: null, kill() {} });
		setImmediate(() => child.stdout.write("   - Local:        http://127.0.0.1:4321\n"));
		return child;
	}) as never);
	const file = require.resolve("../electron/managed-dev.cjs");
	delete require.cache[file];
	return { ...require(file), calls };
}
afterEach(() => { mock.restoreAll(); delete require.cache[require.resolve("../electron/managed-dev.cjs")]; });

describe("startManagedDev child environment", () => {
	it("passes the desktop capability to `next dev` and keeps the rest of the environment", async () => {
		const { startManagedDev, calls } = loadWithFakeSpawn();
		const result = await startManagedDev(root, process.execPath, () => {}, () => {}, { LH_DESKTOP_SERVER: "1", LH_DESKTOP_API_SECRET: secret });
		assert.equal(result.url, "http://127.0.0.1:4321");
		assert.equal(calls.length, 1);
		const { args, options } = calls[0]!;
		assert.ok(args.includes("dev") && args.includes("127.0.0.1"), "must still run `next dev` on loopback");
		assert.equal(options.env.LH_DESKTOP_SERVER, "1");
		assert.equal(options.env.LH_DESKTOP_API_SECRET, secret);
		assert.equal(options.env.FORCE_COLOR, "0");
		assert.equal(options.env.PATH ?? options.env.Path, process.env.PATH ?? process.env.Path);
	});
	it("without a capability the child does not inherit a secret from nowhere", async () => {
		const saved = { server: process.env.LH_DESKTOP_SERVER, secret: process.env.LH_DESKTOP_API_SECRET };
		delete process.env.LH_DESKTOP_SERVER; delete process.env.LH_DESKTOP_API_SECRET;
		try {
			const { startManagedDev, calls } = loadWithFakeSpawn();
			await startManagedDev(root, process.execPath, () => {}, () => {});
			assert.equal(calls[0]!.options.env.LH_DESKTOP_API_SECRET, undefined);
			assert.equal(calls[0]!.options.env.LH_DESKTOP_SERVER, undefined);
		} finally {
			if (saved.server !== undefined) process.env.LH_DESKTOP_SERVER = saved.server;
			if (saved.secret !== undefined) process.env.LH_DESKTOP_API_SECRET = saved.secret;
		}
	});
});

describe("server behaviour with the managed-dev environment", () => {
	const env = { LH_DESKTOP_SERVER: "1", LH_DESKTOP_API_SECRET: secret };
	const api = (headers: Record<string, string> = {}) => new Request("http://127.0.0.1:4321/api/chats", { method: "POST", headers });
	it("leaves browser-only mode and requires the secret header", () => {
		assert.equal(browserOnlyMode(env), false);
		assert.equal(apiRequestRefusal(api({ "x-learnharness-desktop": secret }), env), undefined);
		assert.match(apiRequestRefusal(api(), env) ?? "", /trusted HarnessAcademico window/);
		assert.match(apiRequestRefusal(api({ "x-learnharness-desktop": "c".repeat(64) }), env) ?? "", /trusted HarnessAcademico window/);
		assert.equal(desktopAPIAuthorized(new Headers(), env), false);
	});
	it("a local process without the header is refused even with a same-origin looking request", () => {
		const forged = api({ origin: "http://127.0.0.1:4321", "sec-fetch-site": "same-origin" });
		assert.match(apiRequestRefusal(forged, env) ?? "", /trusted HarnessAcademico window/);
	});
	it("the external dev server (no flag, no secret) stays browser-only", () => {
		assert.equal(browserOnlyMode({}), true);
		assert.equal(apiRequestRefusal(api(), {}), undefined);
	});
});
