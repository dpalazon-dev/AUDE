/**
 * Demo pages run model-written markup. They must load in memory (opaque origin), never as a file:// document that can
 * read local files, with no network at all: only data/blob/about URLs and the local libraries (served from
 * public/vendor under a fixed, non-resolvable origin) get through; everything else is aborted while they run. The
 * helper's page is reused, so the filter must come off again.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { hardenDemoHtml } from "../src/core/sandbox-html.ts";
import { chromeFallbackArgs, decideIsolatedPageRequest, HEADLESS_VENDOR_ORIGIN, loadIsolatedPage } from "../src/agent/subagents/headless.ts";

const VENDOR = HEADLESS_VENDOR_ORIGIN;
/** What loadIsolatedPage actually writes for a given demo: hardened, with the fixed base. */
const written = (html: string) => hardenDemoHtml(html, VENDOR, { baseHref: `${VENDOR}/` });

type RequestHandler = (request: unknown) => void;

function fakePage(opts: { url?: string; setContentError?: Error; resetError?: Error } = {}) {
	const calls: string[] = [];
	const handlers = new Set<RequestHandler>();
	let current = opts.url ?? "about:blank";
	const page = {
		url: () => current,
		goto: async (url: string) => {
			calls.push(`goto ${url}`);
			if (opts.resetError) throw opts.resetError;
			current = url;
			return null;
		},
		setContent: async (html: string, options: { waitUntil?: string }) => {
			calls.push(`setContent ${html} ${options.waitUntil}`);
			if (opts.setContentError) throw opts.setContentError;
		},
		setRequestInterception: async (on: boolean) => {
			calls.push(`interception ${on}`);
		},
		on: (event: string, handler: RequestHandler) => {
			calls.push(`on ${event}`);
			if (event === "request") handlers.add(handler);
			return page;
		},
		off: (event: string, handler: RequestHandler) => {
			calls.push(`off ${event}`);
			if (event === "request") handlers.delete(handler);
			return page;
		},
	};
	/** Send one request through every registered handler; returns what they decided. */
	const request = (url: string) => {
		const decisions: string[] = [];
		const req = {
			url: () => url,
			continue: async () => void decisions.push("continue"),
			abort: async (reason: string) => void decisions.push(`abort ${reason}`),
			respond: async (response: { status: number; contentType: string; body: Buffer }) =>
				void decisions.push(`respond ${response.status} ${response.contentType} ${response.body.length > 0}`),
		};
		for (const handler of handlers) handler(req);
		return decisions;
	};
	return { page: page as unknown as Parameters<typeof loadIsolatedPage>[0], calls, handlers, request };
}

describe("isolated page request filter", () => {
	const action = (url: string) => decideIsolatedPageRequest(url).action;

	it("allows data, blob and about URLs", () => {
		for (const url of ["data:image/png;base64,AAAA", "blob:null/1b4e28ba-2fa1-11d2-883f-0016d3cca427", "about:blank"]) {
			assert.equal(action(url), "continue", url);
		}
	});

	it("serves the local libraries from public/vendor under the fixed origin", () => {
		const css = decideIsolatedPageRequest(`${VENDOR}/vendor/katex/katex.min.css`);
		assert.ok(css.action === "respond" && css.contentType.startsWith("text/css") && css.body.length > 1000);
		const js = decideIsolatedPageRequest(`${VENDOR}/vendor/chartjs/chart.umd.min.js`);
		assert.ok(js.action === "respond" && js.contentType.startsWith("text/javascript") && js.body.toString("utf8").includes("Chart.js"));
		assert.equal(action(`${VENDOR}/vendor/katex/contrib/auto-render.min.js`), "respond");
		const font = decideIsolatedPageRequest(`${VENDOR}/vendor/katex/fonts/KaTeX_Main-Regular.woff2`);
		assert.ok(font.action === "respond" && font.contentType === "font/woff2");
		assert.equal(action(`${VENDOR}/vendor/katex/katex.min.css?v=1`), "respond", "a query does not change the file");
	});

	it("denies traversal, encoded tricks, other types, missing files and other hosts under /vendor/", () => {
		for (const url of [
			`${VENDOR}/vendor/../package.json`,
			`${VENDOR}/vendor/katex/../../package.json`,
			`${VENDOR}/vendor/%2e%2e/package.json`,
			`${VENDOR}/vendor/katex/..%2f..%2fpackage.json`,
			`${VENDOR}/vendor/katex%5c..%5cx.js`,
			`${VENDOR}/vendor/katex/fonts/`,
			`${VENDOR}/vendor/katex/LICENSE`,
			`${VENDOR}/vendor/chartjs/LICENSE.md`,
			`${VENDOR}/vendor/katex/nope.js`,
			`${VENDOR}/vendor/`,
			`${VENDOR}/vendors/katex/katex.min.js`,
			`${VENDOR}/api/chats`,
			`${VENDOR}/x/vendor/katex/katex.min.js`,
			"https://vendor.lh.invalid:8443/vendor/katex/katex.min.js",
			"http://vendor.lh.invalid/vendor/katex/katex.min.js",
			"https://user:pw@vendor.lh.invalid/vendor/katex/katex.min.js",
			"https://vendor.lh.invalid.evil.example/vendor/katex/katex.min.js",
		]) assert.equal(action(url), "abort", url);
	});

	it("denies real http and https, CDNs, file and browser-internal URLs, whatever their case", () => {
		for (const url of [
			"https://cdn.jsdelivr.net/npm/d3@7/dist/d3.min.js",
			"https://cdnjs.cloudflare.com/ajax/libs/KaTeX/0.16.9/katex.min.js",
			"http://example.com/x.js",
			"http://127.0.0.1:4310/vendor/katex/katex.min.js",
			"ws://example.com/socket",
			"file:///etc/passwd",
			"FILE:///Users/someone/.ssh/id_ed25519",
			"file://localhost/C:/Users/someone/auth.json",
			"chrome://settings",
			"devtools://devtools/bundled/inspector.html",
			"chrome-extension://abc/x.js",
			"not a url",
		]) assert.equal(action(url), "abort", url);
	});
});

describe("Chrome fallback flags", () => {
	it("keeps Chrome's sandbox on Windows, macOS and ordinary Linux users", () => {
		for (const [platform, uid] of [["win32", undefined], ["darwin", 501], ["linux", 1000]] as const) {
			assert.ok(!chromeFallbackArgs(platform, uid).includes("--no-sandbox"), `${platform}/${uid}`);
		}
	});
	it("drops the sandbox only on Linux as root, where Chrome cannot start it", () => {
		assert.ok(chromeFallbackArgs("linux", 0).includes("--no-sandbox"));
		assert.ok(!chromeFallbackArgs("darwin", 0).includes("--no-sandbox"));
	});
});

describe("loadIsolatedPage", () => {
	it("writes the markup into about:blank with the filter on, never navigating to a file", async () => {
		const fake = fakePage();
		const cleanup = await loadIsolatedPage(fake.page, "<p>demo</p>");
		assert.deepEqual(fake.calls, ["on request", "interception true", `setContent ${written("<p>demo</p>")} load`]);
		assert.ok(!fake.calls.some((call) => call.includes("file:")));
		assert.deepEqual(fake.request("https://cdn.example/lib.js"), ["abort accessdenied"]);
		assert.deepEqual(fake.request("http://example.com/x"), ["abort accessdenied"]);
		assert.deepEqual(fake.request("file:///etc/passwd"), ["abort accessdenied"]);
		assert.deepEqual(fake.request("data:text/plain,x"), ["continue"]);
		assert.deepEqual(fake.request(`${VENDOR}/vendor/katex/katex.min.js`), ["respond 200 text/javascript; charset=utf-8 true"]);
		assert.deepEqual(fake.request(`${VENDOR}/vendor/../package.json`), ["abort accessdenied"]);
		await cleanup();
	});

	it("injects the fixed base and the app's CSP, with the CSP first in the head", async () => {
		const fake = fakePage();
		const demo = '<script src="https://cdnjs.cloudflare.com/ajax/libs/KaTeX/0.16.9/katex.min.js"></script><base href="https://evil.example/">';
		const cleanup = await loadIsolatedPage(fake.page, demo);
		const html = fake.calls.find((call) => call.startsWith("setContent"))!;
		const base = `<base href="${VENDOR}/">`;
		assert.ok(html.includes('<head><meta http-equiv="Content-Security-Policy"'));
		assert.ok(html.includes(base));
		assert.ok(html.indexOf("Content-Security-Policy") < html.indexOf(base));
		assert.ok(html.indexOf(base) < html.indexOf("https://evil.example/"), "the model's base cannot win");
		assert.ok(html.includes('src="/vendor/katex/katex.min.js"'), "old CDN URLs are rewritten");
		assert.ok(html.includes("connect-src 'none'"));
		await cleanup();
	});

	it("cleanup removes the filter so the reused helper page is left as it was", async () => {
		const fake = fakePage();
		const cleanup = await loadIsolatedPage(fake.page, "<p>demo</p>");
		fake.calls.length = 0;
		await cleanup();
		assert.deepEqual(fake.calls, ["goto about:blank", "interception false", "off request"]);
		await cleanup();
		assert.equal(fake.calls.length, 3, "retirement is idempotent");
		assert.equal(fake.handlers.size, 0);
	});

	it("moves off any other document first, since setContent keeps the current origin", async () => {
		const fake = fakePage({ url: "file:///tmp/previous.html" });
		const cleanup = await loadIsolatedPage(fake.page, "<p>demo</p>");
		assert.deepEqual(fake.calls.slice(0, 3), ["on request", "interception true", "goto about:blank"]);
		assert.ok(fake.calls.indexOf("goto about:blank") < fake.calls.findIndex((call) => call.startsWith("setContent")));
		await cleanup();
	});

	it("cleans up and rethrows when the page fails to load", async () => {
		const fake = fakePage({ setContentError: new Error("Navigation timeout of 30000 ms exceeded") });
		await assert.rejects(loadIsolatedPage(fake.page, "<p>demo</p>"), /Navigation timeout/);
		assert.deepEqual(fake.calls.slice(-3), ["goto about:blank", "interception false", "off request"]);
		assert.equal(fake.handlers.size, 0);
	});

	it("keeps guarding if retirement fails rather than releasing a live document", async () => {
		const fake = fakePage({ resetError: new Error("reset failed") });
		const cleanup = await loadIsolatedPage(fake.page, "<p>demo</p>");
		await assert.rejects(cleanup(), /Could not retire/);
		assert.equal(fake.handlers.size, 1);
		assert.deepEqual(fake.request("file:///canary"), ["abort accessdenied"]);
		assert.ok(!fake.calls.includes("interception false"));
	});
});
