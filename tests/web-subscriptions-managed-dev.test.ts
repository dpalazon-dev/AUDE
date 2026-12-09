/** H9: en desarrollo gestionado el transporte web de suscripciones se elige explicitamente, con secreto de escritorio activo. */
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import test, { after } from "node:test";
import { NextRequest } from "next/server";

const directory = await fs.mkdtemp(path.join(os.tmpdir(), "lh-web-sub-dev-"));
process.env.LH_AUTH_FILE = path.join(directory, "auth.json");
process.env.LH_DATA_DIR = path.join(directory, "data");
await fs.writeFile(process.env.LH_AUTH_FILE, "{}", { mode: 0o600 });
const require = createRequire(import.meta.url);
const { openWebSubscriptionBrowser } = require("../electron/web-subscription-browser.cjs");
const { webSubscriptionOwner, webSubscriptionsEnabled } = await import("../src/server/web-subscriptions.ts");
const { subscriptionControlsResponse } = await import("../src/server/web-subscription-http.ts");
const { proxy } = await import("../proxy.ts");
after(async () => { await fs.rm(directory, { recursive: true, force: true }); });

const secret = "d".repeat(64);
const KEYS = ["LH_DESKTOP_SERVER", "LH_DESKTOP_API_SECRET", "LH_SUSCRIPCIONES_WEB"] as const;
function withEnv<T>(env: Partial<Record<(typeof KEYS)[number], string>>, run: () => T): T {
	const saved = Object.fromEntries(KEYS.map((key) => [key, process.env[key]]));
	for (const key of KEYS) { if (env[key] === undefined) delete process.env[key]; else process.env[key] = env[key]; }
	const restore = () => { for (const key of KEYS) { if (saved[key] === undefined) delete process.env[key]; else process.env[key] = saved[key]; } };
	try { const result = run(); if (result instanceof Promise) return result.finally(restore) as T; restore(); return result; } catch (error) { restore(); throw error; }
}
const managedDev = { LH_DESKTOP_SERVER: "1", LH_DESKTOP_API_SECRET: secret, LH_SUSCRIPCIONES_WEB: "1" };
const packaged = { LH_DESKTOP_SERVER: "1", LH_DESKTOP_API_SECRET: secret };
const origin = "http://127.0.0.1:4321";
function webRequest(extra: Record<string, string> = {}) {
	return new Request(`${origin}/api/subscriptions`, { headers: { host: "127.0.0.1:4321", origin, "sec-fetch-site": "same-origin", "x-learnharness-subscriptions": "1", ...extra } });
}

test("the web transport is explicit: browser mode and managed dev enable it, the installed app does not", () => {
	assert.equal(withEnv({}, webSubscriptionsEnabled), true, "browser mode");
	assert.equal(withEnv(managedDev, webSubscriptionsEnabled), true, "managed dev: secret + flag");
	assert.equal(withEnv(packaged, webSubscriptionsEnabled), false, "packaged: secret, no flag");
	assert.equal(withEnv({ LH_DESKTOP_SERVER: "1", LH_DESKTOP_API_SECRET: secret, LH_SUSCRIPCIONES_WEB: "0" }, webSubscriptionsEnabled), false, "only the exact value 1 counts");
});

test("managed dev: the subscriptions route answers a same-origin request, and the packaged app answers 404", async () => {
	const ok = await withEnv(managedDev, () => subscriptionControlsResponse(webRequest({ "x-learnharness-desktop": secret })));
	assert.equal(ok.status, 200);
	const desktopOwned = await withEnv(packaged, () => subscriptionControlsResponse(webRequest({ "x-learnharness-desktop": secret })));
	assert.equal(desktopOwned.status, 404);
});

test("managed dev keeps the origin and custom-header checks of the web controls", async () => {
	await withEnv(managedDev, async () => {
		const noMarker = new Request(`${origin}/api/subscriptions`, { headers: { host: "127.0.0.1:4321", origin, "sec-fetch-site": "same-origin" } });
		assert.equal((await subscriptionControlsResponse(noMarker)).status, 403);
		assert.equal((await subscriptionControlsResponse(webRequest({ origin: "https://evil.example" }))).status, 403);
		assert.equal((await subscriptionControlsResponse(webRequest({ "sec-fetch-site": "cross-site" }))).status, 403);
	});
});

test("proxy: with the secret on, the subscriptions API needs the desktop header; the flag alone grants nothing", () => {
	withEnv(managedDev, () => {
		const url = `${origin}/api/subscriptions`, headers = { "x-learnharness-subscriptions": "1" };
		assert.equal(proxy(new NextRequest(url, { headers })).status, 403, "a local process without the header");
		assert.equal(proxy(new NextRequest(url, { headers: { ...headers, "x-learnharness-desktop": "e".repeat(64) } })).status, 403, "wrong secret");
		assert.equal(proxy(new NextRequest(url, { headers: { ...headers, "x-learnharness-desktop": secret } })).headers.get("x-middleware-next"), "1");
	});
});

test("the main-process sign-in fetch carries the desktop secret only when one exists", async () => {
	const action = "/api/subscriptions/browser?id=00000000-0000-4000-8000-000000000001";
	const seen: Record<string, string>[] = [], opened: string[] = [];
	const fetch = async (_url: URL, init: { headers: Record<string, string> }) => { seen.push(init.headers); return new Response(null, { status: 303, headers: { location: "https://auth.example/login" } }); };
	await openWebSubscriptionBrowser(action, origin, { fetch, openExternal: async (target: string) => { opened.push(target); }, desktopSecret: secret });
	await openWebSubscriptionBrowser(action, origin, { fetch, openExternal: async (target: string) => { opened.push(target); } });
	assert.equal(seen[0]!["x-learnharness-desktop"], secret);
	assert.equal(seen[0]!["x-learnharness-subscriptions"], "1");
	assert.ok(!("x-learnharness-desktop" in seen[1]!), "external dev server: no secret to send");
	assert.equal(opened.length, 2);
});
