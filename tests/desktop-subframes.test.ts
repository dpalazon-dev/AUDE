/** Decisiones puras sobre navegación y peticiones de subframes (electron/subframes.cjs). */
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { describe, it } from "node:test";

const subframes = createRequire(import.meta.url)("../electron/subframes.cjs");
const ORIGIN = "http://127.0.0.1:4310";
const allowed = (url: string) => subframes.subframeRequestAllowed(url, ORIGIN) as boolean;

describe("subframe navigation", () => {
	it("allows only the embedded document", () => {
		assert.ok(subframes.subframeNavigationAllowed("about:srcdoc"));
		assert.ok(subframes.subframeNavigationAllowed("about:blank"));
	});
	it("denies external, local-file, script and data targets", () => {
		for (const url of ["https://evil.example/", "http://127.0.0.1:4310/", "file:///C:/x", "javascript:alert(1)", "data:text/html,x", "about:srcdoc#x", "about:foo"]) {
			assert.ok(!subframes.subframeNavigationAllowed(url), `${url} must be denied`);
		}
	});
});

describe("subframe requests", () => {
	it("allows data:, blob: and about: URLs", () => {
		for (const url of ["data:image/png;base64,AAAA", "blob:null/1234", "about:blank", "about:srcdoc"]) assert.ok(allowed(url), `${url} must pass`);
	});
	it("allows the app origin only under /vendor/", () => {
		assert.ok(allowed(`${ORIGIN}/vendor/katex/katex.min.js`));
		assert.ok(!allowed(`${ORIGIN}/api/chats`));
		assert.ok(!allowed(`${ORIGIN}/vendors/x.js`));
		assert.ok(!allowed(`${ORIGIN}/vendor`));
		assert.ok(!allowed(`${ORIGIN}/vendor/../api/chats`), "dot segments normalise to /api");
		assert.ok(!allowed(`${ORIGIN}/vendor/..%2fapi/chats`), "encoded slash must be refused");
		assert.ok(!allowed(`${ORIGIN}/vendor/%5c..%5capi`), "encoded backslash must be refused");
	});
	it("denies another port, host or scheme of the app origin", () => {
		assert.ok(!allowed("http://127.0.0.1:4311/vendor/x.js"));
		assert.ok(!allowed("http://localhost:4310/vendor/x.js"));
		assert.ok(!allowed("https://127.0.0.1:4310/vendor/x.js"));
	});
	it("denies userinfo tricks", () => {
		assert.ok(!allowed("http://127.0.0.1:4310@evil.example/vendor/x.js"));
		assert.ok(!allowed("http://user:pass@127.0.0.1:4310/vendor/x.js"));
		assert.ok(!allowed("https://cdnjs.cloudflare.com@evil.example/ajax/libs/KaTeX/x.js"));
	});
	it("denies external hosts, file: and javascript:", () => {
		for (const url of ["https://evil.example/", "http://evil.example/vendor/x.js", "file:///C:/Windows/win.ini", "javascript:alert(1)", "ws://127.0.0.1:4310/vendor/x", "not a url"]) {
			assert.ok(!allowed(url), `${url} must be denied`);
		}
	});
	it("TEMPORAL: keeps exactly the two cdnjs prefixes used today", () => {
		assert.ok(allowed("https://cdnjs.cloudflare.com/ajax/libs/KaTeX/0.16.9/katex.min.js"));
		assert.ok(allowed("https://cdnjs.cloudflare.com/ajax/libs/Chart.js/4.4.0/chart.umd.min.js"));
		assert.ok(!allowed("https://cdnjs.cloudflare.com/ajax/libs/jquery/3.7.1/jquery.min.js"));
		assert.ok(!allowed("http://cdnjs.cloudflare.com/ajax/libs/KaTeX/0.16.9/katex.min.js"));
	});
});

describe("which requests count as subframe requests", () => {
	const top = { parent: null };
	it("recognises subFrame resources, non-top frames and opaque initiators", () => {
		assert.ok(subframes.isSubframeRequest({ resourceType: "subFrame", frame: top }));
		assert.ok(subframes.isSubframeRequest({ resourceType: "xhr", frame: { parent: top } }));
		assert.ok(subframes.isSubframeRequest({ resourceType: "xhr", frame: null, initiatorOrigin: "null" }));
	});
	it("does not flag the top frame or requests without frame information", () => {
		assert.ok(!subframes.isSubframeRequest({ resourceType: "mainFrame", frame: top }));
		assert.ok(!subframes.isSubframeRequest({ resourceType: "xhr", frame: top, initiatorOrigin: ORIGIN }));
		assert.ok(!subframes.isSubframeRequest({ resourceType: "xhr" }));
	});
});

describe("main-frame redirects and log text", () => {
	it("blocks a redirect off the app origin and keeps the app origin", () => {
		assert.ok(subframes.mainFrameRedirectBlocked("https://evil.example/", ORIGIN));
		assert.ok(subframes.mainFrameRedirectBlocked("http://127.0.0.1:4310@evil.example/", ORIGIN));
		assert.ok(!subframes.mainFrameRedirectBlocked(`${ORIGIN}/chat`, ORIGIN));
	});
	it("describes URLs by scheme and host only", () => {
		assert.equal(subframes.describeForLog("https://evil.example:8443/path?token=1"), "https://evil.example:8443");
		assert.equal(subframes.describeForLog("data:text/html,secret"), "data:");
		assert.equal(subframes.describeForLog("not a url"), "(url no válida)");
	});
});
