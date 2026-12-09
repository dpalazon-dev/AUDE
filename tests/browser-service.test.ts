/**
 * Wave E stage 3 (owner 2026-10-10): demos run in the app's own Chromium
 * via a --browser-service helper (main.cjs boots a hidden window with a CDP
 * port), system Chrome as fallback. These pin the pure halves of that
 * chain: the handshake line parser and the spawn-env sanitizer. The live
 * chain (spawn → connect → pages() → run) is exercised on dev machines,
 * not in the suite.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { browserServiceSpawnEnv, parseBrowserServiceLine } from "../src/agent/subagents/headless.ts";

describe("browser-service helper (pure halves)", () => {
	it("parses the handshake line into a port", () => {
		assert.equal(parseBrowserServiceLine("BROWSER_SERVICE_CDP 54321"), 54321);
	});

	it("rejects non-handshake lines", () => {
		assert.equal(parseBrowserServiceLine("DevTools listening on ws://127.0.0.1:57983/devtools/browser/x"), null);
		assert.equal(parseBrowserServiceLine(""), null);
		assert.equal(parseBrowserServiceLine("BROWSER_SERVICE_CDP 0"), null);
		assert.equal(parseBrowserServiceLine("BROWSER_SERVICE_CDP 99999"), null);
	});

	it("spawn env strips ELECTRON_RUN_AS_NODE — the helper must be a full app", () => {
		const env = browserServiceSpawnEnv({
			ELECTRON_RUN_AS_NODE: "1",
			LH_DEV_URL: "http://localhost:3000",
			PATH: "/usr/bin",
		});
		assert.equal("ELECTRON_RUN_AS_NODE" in env, false);
		assert.equal("LH_DEV_URL" in env, false);
		assert.equal(env.PATH, "/usr/bin");
	});

	it("spawn env: a canary API key and the desktop secret never reach the helper (it loads untrusted demo pages)", () => {
		const env = browserServiceSpawnEnv({
			FOO_API_KEY: "canario-clave",
			OPENAI_API_KEY: "canario-openai",
			LH_DESKTOP_API_SECRET: "canario-secreto",
			LH_DESKTOP_SERVER: "1",
			NODE_OPTIONS: "--require ajeno.js",
			PATH: "/usr/bin",
		});
		assert.equal("FOO_API_KEY" in env, false);
		assert.equal("OPENAI_API_KEY" in env, false);
		assert.equal("LH_DESKTOP_API_SECRET" in env, false);
		assert.equal("LH_DESKTOP_SERVER" in env, false);
		assert.equal("NODE_OPTIONS" in env, false);
		assert.ok(!Object.values(env).some((v) => String(v).includes("canario")));
		assert.equal(env.PATH, "/usr/bin");
	});

	it("spawn env keeps what Electron needs to start on Windows, macOS and Linux", () => {
		const env = browserServiceSpawnEnv({
			SystemRoot: "C:\Windows", TEMP: "t", APPDATA: "a", LOCALAPPDATA: "l", USERPROFILE: "u", ComSpec: "c",
			HOME: "/home/u", TMPDIR: "/tmp", LANG: "es_ES.UTF-8",
			DISPLAY: ":0", WAYLAND_DISPLAY: "wayland-0", XAUTHORITY: "/x", XDG_RUNTIME_DIR: "/run/user/1000", DBUS_SESSION_BUS_ADDRESS: "unix:path=/run/bus",
			ELECTRON_ENABLE_LOGGING: "1", ELECTRON_RUN_AS_NODE: "1",
		});
		for (const name of ["SystemRoot", "TEMP", "APPDATA", "LOCALAPPDATA", "USERPROFILE", "HOME", "TMPDIR", "LANG", "DISPLAY", "WAYLAND_DISPLAY", "XAUTHORITY", "XDG_RUNTIME_DIR", "DBUS_SESSION_BUS_ADDRESS", "ELECTRON_ENABLE_LOGGING"]) {
			assert.ok(name in env, name);
		}
		assert.equal("ELECTRON_RUN_AS_NODE" in env, false);
	});

	it("spawn env never mutates the caller's env object", () => {
		const original = { ELECTRON_RUN_AS_NODE: "1", KEEP: "yes" };
		browserServiceSpawnEnv(original);
		assert.equal(original.ELECTRON_RUN_AS_NODE, "1");
		assert.equal(original.KEEP, "yes");
	});
});
