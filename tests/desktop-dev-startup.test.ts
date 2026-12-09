/** Dev shell readiness and the REAL main-process boot path, without a display. */
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { readFileSync } from "node:fs";
import * as http from "node:http";
import { createRequire } from "node:module";
import type { AddressInfo, Socket } from "node:net";
import { dirname } from "node:path";
import { describe, it } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";

const mainFile = fileURLToPath(new URL("../electron/main.cjs", import.meta.url));
const mainSource = readFileSync(mainFile, "utf8"), mainRequire = createRequire(mainFile);
type Options = { signal?: AbortSignal; timeoutMs?: number; retryMs?: number };
const waitForDevServer = (url: string, options?: Options): Promise<void> => mainRequire("./dev-server-readiness.cjs").waitForDevServer(url, options);
const short = { timeoutMs: 200, retryMs: 10 };
async function endpoint(reply: http.RequestListener, test: (url: string, idle: () => Promise<void>) => Promise<void>) {
	const server = http.createServer(reply), sockets = new Set<Socket>();
	server.on("connection", socket => { sockets.add(socket); socket.once("close", () => sockets.delete(socket)); });
	await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
	const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
	try {
		await test(url, async () => {
			const deadline = Date.now() + 1000;
			while (sockets.size && Date.now() < deadline) await delay(10);
			assert.equal(sockets.size, 0, "readiness left an HTTP connection open");
		});
	} finally { server.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve())); }
}

describe("development server readiness", () => {
	it("accepts a running server and stops probing after success", async () => {
		let requests = 0;
		await endpoint((_req, res) => { requests++; res.end("ready"); }, async (url, idle) => {
			await waitForDevServer(url, { ...short, timeoutMs: 2000 }); await idle(); await delay(40);
			assert.equal(requests, 1);
		});
	});
	it("waits for a server that starts after the shell (the cold core-build race)", async () => {
		const server = http.createServer((_req, res) => res.end("ready"));
		await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
		const port = (server.address() as AddressInfo).port;
		await new Promise<void>(resolve => server.close(() => resolve()));
		let ready = false;
		const waiting = waitForDevServer(`http://127.0.0.1:${port}/`, { timeoutMs: 2000, retryMs: 10 }).then(() => { ready = true; });
		try {
			await delay(40); assert.equal(ready, false);
			await new Promise<void>(resolve => server.listen(port, "127.0.0.1", resolve)); await waiting;
		} finally { server.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve())); }
	});
	it("allows a cold route to compile without repeated requests, and accepts its development error page", async () => {
		let respond!: () => void, started!: () => void, requests = 0;
		const received = new Promise<void>(resolve => { started = resolve; });
		await endpoint((_req, res) => { requests++; respond = () => { res.writeHead(500); res.end("Next development error overlay"); }; started(); }, async (url, idle) => {
			let ready = false;
			const waiting = waitForDevServer(url, { timeoutMs: 2000, retryMs: 10 }).then(() => { ready = true; });
			await received; await delay(40); assert.equal(ready, false); assert.equal(requests, 1);
			respond(); await waiting; await idle();
		});
	});
	it("bounds hung connections by the TOTAL deadline and cleans up without further retries", async () => {
		let requests = 0;
		await endpoint(() => { requests++; }, async (url, idle) => {
			const start = Date.now();
			await assert.rejects(waitForDevServer(url, short), /Development server .* did not respond within 200ms/);
			assert.ok(Date.now() - start < 2000); await idle(); await delay(40); assert.equal(requests, 1);
		});
	});
	it("times out a refused connection with an actionable endpoint and last cause", async () => {
		await endpoint((_req, res) => res.end(), async url => {
			// Use an unbound local port, without assuming any fixed port is free.
			const reserve = http.createServer(); await new Promise<void>(resolve => reserve.listen(0, "127.0.0.1", resolve));
			const absent = url.replace(new URL(url).port, String((reserve.address() as AddressInfo).port));
			await new Promise<void>(resolve => reserve.close(() => resolve()));
			await assert.rejects(waitForDevServer(absent, short), (error: Error) => {
				assert.ok(error.message.includes(absent)); assert.match(String(error.cause), /ECONNREFUSED/); return true;
			});
		});
	});
	it("cancels active requests and retry timers when the application quits", async () => {
		const controller = new AbortController(); let started!: () => void, requests = 0;
		const received = new Promise<void>(resolve => { started = resolve; });
		await endpoint(() => { requests++; started(); }, async (url, idle) => {
			const waiting = waitForDevServer(url, { signal: controller.signal, ...short, timeoutMs: 2000 });
			await received; controller.abort(new Error("application quit"));
			await assert.rejects(waiting, /application quit/); await idle(); await delay(40); assert.equal(requests, 1);
		});
	});
	it("cancels a scheduled retry after a connection reset", async () => {
		const controller = new AbortController(); let started!: () => void, requests = 0;
		const received = new Promise<void>(resolve => { started = resolve; });
		await endpoint((_req, res) => { requests++; res.destroy(); started(); }, async (url, idle) => {
			const waiting = waitForDevServer(url, { signal: controller.signal, timeoutMs: 2000, retryMs: 200 });
			await received; await delay(30); controller.abort(new Error("quit during retry"));
			await assert.rejects(waiting, /quit during retry/); await idle(); await delay(250); assert.equal(requests, 1);
		});
	});
	it("does not contact the endpoint after an already-cancelled startup", async () => {
		const controller = new AbortController(); controller.abort(new Error("already quit")); let requests = 0;
		await endpoint(() => { requests++; }, async url => {
			await assert.rejects(waitForDevServer(url, { signal: controller.signal }), /already quit/); await delay(40); assert.equal(requests, 0);
		});
	});
});

describe("packaged server readiness", () => {
	const probe = (url: string, child: EventEmitter) => mainRequire("./dev-server-readiness.cjs")
		.waitForPackagedServer(url, child, "test-instance", short);
	it("accepts a successful response", async () => {
		await endpoint((_req, res) => { res.setHeader("x-harness-instance", "test-instance"); res.end(); }, async url => { await probe(url, new EventEmitter()); });
	});
	it("rejects a 200 response from an unrelated listener", async () => {
		await endpoint((_req, res) => res.end("other"), async url => {
			await assert.rejects(probe(url, new EventEmitter()), /unexpected server identity/);
		});
	});
	it("rejects a persistent server error and reports its status", async () => {
		await endpoint((_req, res) => { res.writeHead(500); res.end(); }, async url => {
			await assert.rejects(probe(url, new EventEmitter()), /HTTP 500/);
		});
	});
	it("bounds a connected server that never sends headers", async () => {
		await endpoint(() => {}, async (url, idle) => {
			await assert.rejects(probe(url, new EventEmitter()), /200ms/);
			await idle();
		});
	});
	it("stops waiting when the child exits before responding", async () => {
		const child = new EventEmitter();
		await endpoint(() => child.emit("exit", 17, null), async (url, idle) => {
			await assert.rejects(probe(url, child), /17/);
			await idle();
		});
	});
});
type Frame = { url: string };
function boot({ managed = false } = {}) {
	let ready!: () => void, fail!: (error: Error) => void;
	const readiness = new Promise<void>((resolve, reject) => { ready = resolve; fail = reject; });
	type Details = { url: string; resourceType: string; frame?: { parent: object | null } | null; initiatorOrigin?: string };
	let beforeRequest: ((details: Details, callback: (response: { cancel?: boolean }) => void) => void) | undefined;
	const contents: EventEmitter[] = [];
	const managedStarts: { env: Record<string, string> | undefined; url: string }[] = [];
	let beforeSendHeaders: ((details: Record<string, unknown>, callback: (response: { requestHeaders: Record<string, string> }) => void) => void) | undefined;
	const windows: string[] = [], exits: number[] = [], logs: string[] = [], probes: { url: string; signal: AbortSignal }[] = [];
	const app = Object.assign(new EventEmitter(), {
		setName() {}, getPath: () => "/fixture/LearnHarness", setPath() {}, requestSingleInstanceLock: () => false,
		quit() {}, whenReady: async () => {}, exit: (code: number) => exits.push(code), isPackaged: false,
	});
	class FakeWindow extends EventEmitter {
		mainFrame: Frame = { url: "" };
		webContents = Object.assign(new EventEmitter(), { id: 5, mainFrame: this.mainFrame, setWindowOpenHandler() {}, send() {}, getZoomFactor: () => 1, isDestroyed: () => false });
		constructor() { super(); contents.push(this.webContents); }
		isDestroyed() { return false; }
		loadURL(url: string) { windows.push(url); }
	}
	const electron = {
		app, BrowserWindow: FakeWindow, nativeTheme: { themeSource: "system" }, ipcMain: Object.assign(new EventEmitter(), { handle() {} }),
		Menu: { buildFromTemplate() {}, setApplicationMenu() {} },
		session: { defaultSession: {
			setPermissionRequestHandler() {}, setPermissionCheckHandler() {},
			webRequest: {
				onBeforeRequest(_filter: unknown, listener: typeof beforeRequest) { beforeRequest = listener; },
				onBeforeSendHeaders(_filter: unknown, listener: typeof beforeSendHeaders) { beforeSendHeaders = listener; },
			},
		} },
	};
	const context = {
		require: (id: string) => id === "electron" ? electron : id === "node:fs" ? { mkdirSync() {}, appendFileSync() {} }
			: id === "./cerrojo.cjs" ? { tomarCerrojo: () => ({ ok: true, liberar() {} }) } // tested in cerrojo.test.ts
			: id === "./appearance-chrome.cjs" ? { ...mainRequire(id), readAppearance: () => ({ mode: "dark", background: "#141414" }) }
			: id === "./managed-dev.cjs" ? { startManagedDev: async (_root: string, _node: unknown, _log: unknown, supervise: (child: EventEmitter) => void, env?: Record<string, string>) => {
				const child = new EventEmitter(); supervise(child); managedStarts.push({ env, url: "http://127.0.0.1:4321" });
				return { url: "http://127.0.0.1:4321", child };
			} }
			: id === "./dev-server-readiness.cjs" ? { waitForDevServer: (url: string, { signal }: { signal: AbortSignal }) => {
				probes.push({ url, signal }); signal.addEventListener("abort", () => fail(signal.reason), { once: true }); return readiness;
			} } : mainRequire(id),
		process: Object.assign(new EventEmitter(), { platform: "darwin", argv: managed ? ["--lh-managed-dev"] : [], env: managed ? {} : { LH_DEV_URL: "http://localhost:3000" } }),
		__dirname: dirname(mainFile), AbortController, URL,
		console: { log: (line: string) => logs.push(line) },
	};
	runInNewContext(mainSource, context, { filename: mainFile });
	const done = runInNewContext("main()", context) as Promise<void>;
	const request = (details: Details) => { let cancelled = false; beforeRequest!(details, (response) => { cancelled = response.cancel === true; }); return cancelled; };
	const sendHeaders = (details: Record<string, unknown>) => { let headers: Record<string, string> | undefined; beforeSendHeaders!(details, (response) => { headers = response.requestHeaders; }); return headers!; };
	return { app, windows, exits, logs, probes, ready, fail, done, contents, request, managedStarts, sendHeaders, hasHeaderHook: () => beforeSendHeaders !== undefined };
}

describe("real Electron main dev startup wiring", () => {
	it("does not create/load the window until readiness, and detaches its temporary quit listener", async () => {
		const f = boot(); await delay(0);
		assert.equal(f.probes.length, 1); assert.equal(f.probes[0]!.url, "http://localhost:3000"); assert.deepEqual(f.windows, []);
		f.ready(); await f.done;
		assert.deepEqual(f.windows, ["http://localhost:3000"]); assert.deepEqual(f.exits, []);
		assert.equal(f.app.listenerCount("before-quit"), 1, "only the existing server cleanup listener should remain");
	});
	it("logs and exits unsuccessfully on readiness failure instead of creating an empty window", async () => {
		const f = boot(); await delay(0); assert.equal(f.probes.length, 1);
		f.fail(new Error("Development server http://localhost:3000 did not respond within 30000ms")); await f.done;
		assert.deepEqual(f.windows, []); assert.deepEqual(f.exits, [1]);
		assert.ok(f.logs.some(line => /dev server startup failed:.*did not respond within 30000ms/.test(line)));
		assert.equal(f.app.listenerCount("before-quit"), 1);
	});
	it("user quit aborts startup without a new window or failure exit", async () => {
		const f = boot(); await delay(0); assert.equal(f.probes.length, 1);
		f.app.emit("before-quit"); await f.done;
		assert.equal(f.probes[0]!.signal.aborted, true); assert.deepEqual(f.windows, []); assert.deepEqual(f.exits, []);
		assert.equal(f.app.listenerCount("before-quit"), 1);
	});
	it("does not open a window if quit races the successful response", async () => {
		const f = boot(); await delay(0); assert.equal(f.probes.length, 1);
		f.ready(); f.app.emit("before-quit"); await f.done;
		assert.deepEqual(f.windows, []); assert.deepEqual(f.exits, []);
	});
});

describe("subframe guards wired by the real Electron main", () => {
	const navigation = (url: string, isMainFrame: boolean) => { let prevented = false; return { url, isMainFrame, preventDefault: () => { prevented = true; }, get prevented() { return prevented; } }; };
	async function started() { const f = boot(); await delay(0); f.ready(); await f.done; return f; }
	it("cancels a subframe navigation to an external site and logs only scheme and host", async () => {
		const f = await started(), event = navigation("https://evil.example/secret?token=1", false);
		f.contents[0]!.emit("will-frame-navigate", event);
		assert.ok(event.prevented, "external subframe navigation must be cancelled");
		assert.ok(f.logs.some(line => line.includes("https://evil.example") && !line.includes("secret") && !line.includes("token")), "log lacks scheme+host or leaks path/query");
	});
	it("lets a subframe stay on about:srcdoc and leaves the main frame to will-navigate", async () => {
		const f = await started(), srcdoc = navigation("about:srcdoc", false), main = navigation("https://evil.example/", true);
		f.contents[0]!.emit("will-frame-navigate", srcdoc); f.contents[0]!.emit("will-frame-navigate", main);
		assert.ok(!srcdoc.prevented, "about:srcdoc must be allowed");
		assert.ok(!main.prevented, "main-frame navigation is not this handler's business");
	});
	it("prevents a main-frame redirect to another origin, allows the app origin and ignores subframes", async () => {
		const f = await started();
		const away = navigation("https://evil.example/", true), same = navigation("http://localhost:3000/chat", true), sub = navigation("https://evil.example/", false);
		for (const event of [away, same, sub]) f.contents[0]!.emit("will-redirect", event);
		assert.ok(away.prevented, "cross-origin main-frame redirect must be prevented");
		assert.ok(!same.prevented, "same-origin redirect must pass");
		assert.ok(!sub.prevented, "subframe redirects are covered by onBeforeRequest");
	});
	it("filters only subframe requests: arbitrary hosts cancelled, vendor, data and main frame pass", async () => {
		const f = await started(), top = { parent: null }, child = { parent: top };
		assert.ok(f.request({ url: "https://evil.example/x", resourceType: "xhr", frame: child }), "subframe fetch must be cancelled");
		assert.ok(f.request({ url: "https://evil.example/", resourceType: "subFrame", frame: top }), "subFrame resource must be cancelled");
		assert.ok(f.request({ url: "https://evil.example/", resourceType: "xhr", frame: null, initiatorOrigin: "null" }), "opaque initiator counts as subframe");
		assert.ok(!f.request({ url: "https://evil.example/x", resourceType: "xhr", frame: top }), "main-frame requests are not filtered here");
		assert.ok(!f.request({ url: "http://localhost:3000/vendor/katex.js", resourceType: "script", frame: child }), "vendor must pass");
		assert.ok(!f.request({ url: "data:text/plain,hola", resourceType: "image", frame: child }), "data: must pass");
		assert.ok(f.logs.some(line => line.includes("subframe request blocked (https://evil.example)")), "blocked request not logged");
	});
});

describe("managed development gets the per-launch desktop secret", () => {
	const origin = "http://127.0.0.1:4321";
	async function started() { const f = boot({ managed: true }); await delay(0); f.ready(); await f.done; return f; }
	it("passes LH_DESKTOP_SERVER and a 256-bit secret to the Next child, and opens the window on the dev origin", async () => {
		const f = await started();
		assert.equal(f.managedStarts.length, 1);
		const env = f.managedStarts[0]!.env!;
		assert.equal(env.LH_DESKTOP_SERVER, "1");
		assert.equal(env.LH_SUSCRIPCIONES_WEB, "1", "no IPC in this child: web transport selected explicitly");
		assert.match(env.LH_DESKTOP_API_SECRET!, /^[0-9a-f]{64}$/);
		assert.deepEqual(f.windows, [origin]);
		assert.deepEqual(f.exits, []);
	});
	it("probes readiness on the root URL, never on /api, so it needs no secret", async () => {
		const f = boot({ managed: true }); await delay(0);
		assert.equal(f.probes.length, 1);
		assert.equal(f.probes[0]!.url, origin);
		f.ready(); await f.done;
	});
	it("injects the secret into API requests of the trusted main frame only", async () => {
		const f = await started(), secret = f.managedStarts[0]!.env!.LH_DESKTOP_API_SECRET!;
		const win = f.contents[0]!, mainFrame = { url: `${origin}/` };
		(win as unknown as { mainFrame: Frame }).mainFrame = mainFrame;
		const request = (extra: Record<string, unknown>) => f.sendHeaders({ url: `${origin}/api/chats`, webContentsId: 5, webContents: win, frame: mainFrame, initiatorOrigin: origin, requestHeaders: {}, ...extra });
		assert.equal(request({})["x-learnharness-desktop"], secret);
		assert.ok(!("x-learnharness-desktop" in request({ url: "https://evil.example/api/chats" })), "external origin must not receive the secret");
		assert.ok(!("x-learnharness-desktop" in request({ frame: { url: "about:srcdoc", parent: mainFrame } })), "a subframe must not receive the secret");
		assert.ok(!("x-learnharness-desktop" in request({ url: `${origin}/chat` })), "non-API paths carry no secret");
	});
	it("an external LH_DEV_URL server keeps the browser-only model: no secret, no header hook", async () => {
		const f = boot(); await delay(0); f.ready(); await f.done;
		assert.deepEqual(f.managedStarts, []);
		assert.equal(f.hasHeaderHook(), false);
	});
});
