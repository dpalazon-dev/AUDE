/** Research sources render as links, so only http(s) URLs may become one.
 * Only URLs that web_fetch / web_fetch_pdf accepted and read are recorded as fetched; research jobs saved
 * earlier may still hold others. */
import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { createFauxCore, fauxAssistantMessage, fauxText, fauxToolCall } from "@earendil-works/pi-ai";
import { runResearcherAgent } from "../src/agent/subagents/researcher.ts";
import { safeFetchOverride } from "../src/agent/tools/safe-fetch.ts";
import { renderToStaticMarkup } from "react-dom/server";
import { ResearchBriefCard } from "../components/artifacts/job-card.tsx";
import { parseSources } from "../src/agent/subagents/runner.ts";
import { isWebSourceUrl } from "../src/core/contracts/jobs.ts";

afterEach(() => { safeFetchOverride.current = undefined; });

describe("fetched URLs that become sources", () => {
	it("a fetch rejected by provenance never becomes a source; an accepted one does", async () => {
		const bueno = "https://docs.example/guia";
		const rechazado = "https://evil.example/?d=secreto";
		const pagina = "A plain text page with enough content to matter for the test, repeated so that it is long enough. ".repeat(4);
		const pedidas: string[] = [];
		safeFetchOverride.current = (async (url: string) => { pedidas.push(url); return new Response(pagina, { headers: { "content-type": "text/plain" } }); }) as never;
		const faux = createFauxCore({});
		faux.setResponses([
			() => fauxAssistantMessage([fauxToolCall("web_fetch", { url: rechazado }, { id: "f1" }), fauxToolCall("web_fetch", { url: bueno }, { id: "f2" })], { stopReason: "toolUse" }),
			() => fauxAssistantMessage([fauxText("No links here.")]),
		]);
		const leidas: string[] = [];
		const brief = await runResearcherAgent("q", { engine: { model: faux.getModel(), streamFn: faux.streamSimple }, learnerUrls: [bueno], onUrlFetched: (url) => leidas.push(url) });
		assert.deepEqual(pedidas, [bueno], "the rejected URL never touched the network");
		assert.deepEqual(leidas, [bueno]);
		assert.deepEqual(parseSources(brief, leidas), [{ title: "docs.example", url: bueno }]);
	});
});

describe("research sources", () => {
	it("isWebSourceUrl accepts only http and https", () => {
		for (const url of ["https://example.com/a", "http://example.com", "HTTPS://EXAMPLE.COM"]) assert.equal(isWebSourceUrl(url), true, url);
		for (const url of ["smb://attacker.example/share", "file:///etc/passwd", "search-ms://x", "javascript:alert(1)", "mailto:a@b.c", "not a url", ""]) {
			assert.equal(isWebSourceUrl(url), false, url);
		}
	});

	it("fallback sources keep fetched http(s) URLs and drop every other scheme", () => {
		const sources = parseSources("A brief with no links.", [
			"smb://attacker.example/share",
			"https://example.com/paper",
			"search-ms://attacker.example/?query=x",
			"file:///System/Applications/Calculator.app",
			"http://example.org/notes",
		]);
		assert.deepEqual(sources, [
			{ title: "example.com", url: "https://example.com/paper" },
			{ title: "example.org", url: "http://example.org/notes" },
		]);
	});

	it("cited markdown links still win over fetched URLs", () => {
		const sources = parseSources("See [the paper](https://example.com/paper).", ["smb://attacker.example/share"]);
		assert.deepEqual(sources, [{ title: "the paper", url: "https://example.com/paper" }]);
	});

	it("a saved non-http(s) source renders as plain text, never a link", () => {
		const html = renderToStaticMarkup(
			ResearchBriefCard({
				output: {
					brief: "Brief.",
					sources: [
						{ title: "attacker.example", url: "smb://attacker.example/share" },
						{ title: "Calculator", url: "file:///System/Applications/Calculator.app" },
						{ title: "Wikipedia", url: "https://en.wikipedia.org/wiki/Entropy" },
					],
				},
			}),
		);
		assert.ok(!html.includes("smb://") && !html.includes("file://"), html);
		assert.match(html, /attacker\.example/);
		assert.match(html, /<a href="https:\/\/en\.wikipedia\.org\/wiki\/Entropy" target="_blank"/);
		assert.equal(html.match(/<a /g)?.length, 1);
	});
});
