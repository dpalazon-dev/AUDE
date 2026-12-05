/**
 * build-server.mjs — curate the Electron shell's server payload.
 *
 * `next build` (output: "standalone") produces .next/standalone/ with
 * server.js + the traced node_modules subset, but leaves two pieces
 * outside that the docs require us to copy: public/ and .next/static/.
 * This script finishes the job and sanity-checks the result — including
 * the exclusion that keeps the repo's real data/ OUT of the bundle
 * (see next.config.ts outputFileTracingExcludes). It also removes exact
 * build-only paths the tracer sweeps in: old installers and the
 * development Electron runtime. Broad trace exclusions break externals.
 */
import * as fs from "node:fs";
import * as path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const STANDALONE = path.join(ROOT, ".next", "standalone");

const copyTree = (from, to) => {
	fs.cpSync(from, to, { recursive: true });
};

const exists = (p) => fs.existsSync(p);

if (!exists(path.join(STANDALONE, "server.js"))) {
	console.error("[build-server] .next/standalone/server.js missing — run `next build` first (output: 'standalone').");
	process.exit(1);
}

// 1) Static assets: public/ → standalone/public, .next/static → standalone/.next/static
const staticFrom = path.join(ROOT, ".next", "static");
const staticTo = path.join(STANDALONE, ".next", "static");
if (!exists(staticFrom)) {
	console.error("[build-server] .next/static missing — the build looks incomplete.");
	process.exit(1);
}
copyTree(staticFrom, staticTo);
if (exists(path.join(ROOT, "public"))) {
	copyTree(path.join(ROOT, "public"), path.join(STANDALONE, "public"));
}

// 2) Safety: the repo's real data/ must NEVER ride along in the bundle.
const leakedData = path.join(STANDALONE, "data");
if (exists(leakedData)) {
	console.error("[build-server] REFUSING: standalone contains a data/ directory — repo session data would ship in the app.");
	console.error("             Check outputFileTracingExcludes in next.config.ts.");
	process.exit(1);
}

// 2b) Safety: the repo's dev SECRETS must never ride along either — the
// same trace sweep that catches data/ shipped the repo-root auth.json
// (the DEV BYOK key store, 0600) byte-identical into the DMG (caught in
// the 2026-10-08 payload audit; excluded in next.config.ts — this guard
// makes a regression loud instead of silent).
const subscriptionSecrets = fs.readdirSync(STANDALONE).filter((name) => /^(chatgpt|github-copilot|xai)-credentials\.json/.test(name));
for (const secret of ["auth.json", ...subscriptionSecrets, ".env", ".env.local"]) {
	if (exists(path.join(STANDALONE, secret))) {
		console.error(`[build-server] REFUSING: standalone contains ${secret} — dev secrets would ship in the app.`);
		console.error("             Check outputFileTracingExcludes in next.config.ts.");
		process.exit(1);
	}
}

// 2c) Payload curation (2026-10-11): the trace sweep can copy repo-root
// dist/ (previous installers) and the development Electron
// runtime (the demo helper's dev-only require). Neither belongs in the
// server: packaged helpers use process.execPath, the app's own binary.
// Remove ONLY these standalone-root paths AFTER tracing — excluding a
// generic dist/** earlier broke pi-ai / pi-agent-core's runtime dist/.
// Never touch ROOT/dist or ROOT/node_modules/electron (the running app
// and the build runtime); native canvas/resvg packages stay untouched.
for (const extra of ["dist", path.join("node_modules", "electron")]) {
	const target = path.join(STANDALONE, extra);
	if (exists(target)) {
		fs.rmSync(target, { recursive: true, force: true });
		console.log(`[build-server] removed build-only payload: ${extra}`);
	}
}

// 2d) Allow-list of the standalone root (R20, 2026-12): when the tracer cannot tell which folder a dynamic
// path.join/resolve reads, it copies the WHOLE repository into the standalone (468 MB, with tests, docs,
// vendor and a .git that held a personal path). Every other guard looks for one named leak; this one
// refuses anything that is not what the server really needs, so a new leak cannot pass by having a new name.
// Run after the build-only removals above (dist, node_modules/electron).
const ROOT_ENTRIES = new Map([
	["server.js", "entry point written by Next (output: standalone)"],
	["package.json", "manifest that server.js and the traced modules resolve against"],
	["node_modules", "the traced subset of dependencies"],
	[".next", "server build (and, copied by step 1, .next/static)"],
	["public", "copied by step 1: served as static files"],
	["src", "runtime assets read from disk (src/agent/prompts, src/agent/image-processing workers), see SRC_ENTRIES"],
	["build-commit.txt", "written by desktop-dist-win.mjs after this script, and checked against HEAD"],
]);
// The tracer copies only the files the server opens, and today they all live under src/agent.
const SRC_ENTRIES = new Set(["agent"]);
const FORBIDDEN_ROOT = /^(\.git|tests|docs|vendor|AGENTS\.md|package-lock\.json|.*\.tsbuildinfo)$/;
const stray = [];
for (const name of fs.readdirSync(STANDALONE)) {
	if (FORBIDDEN_ROOT.test(name)) stray.push(`${name} (forbidden: repository content, never part of the server)`);
	else if (!ROOT_ENTRIES.has(name)) stray.push(`${name} (not in the allow-list)`);
}
if (exists(path.join(STANDALONE, "src"))) {
	for (const name of fs.readdirSync(path.join(STANDALONE, "src"))) {
		if (!SRC_ENTRIES.has(name)) stray.push(`${path.join("src", name)} (not in the allow-list)`);
	}
}
if (stray.length) {
	console.error("[build-server] REFUSING: the standalone root contains entries the server does not need:");
	for (const entry of stray) console.error(`             ${entry}`);
	console.error("             The tracer probably swept the repository in: look for a dynamic path.join/resolve over a user or data folder");
	console.error("             without /*turbopackIgnore: true*/ (`next build` reports it as \"Dynamic filesystem access\").");
	process.exit(1);
}

// 3) Sanity: the runtime-read prompt assets must be present (the teacher
//    agent reads them from disk at request time).
for (const asset of [
	path.join("src", "agent", "system-prompt.md"),
	path.join("src", "agent", "prompts", "teacher", "20-teaching.md"),
	path.join("src", "agent", "prompts", "side-chat", "00-base.md"),
	path.join("src", "agent", "prompts", "side-chat", "90-style.md"),
]) {
	if (!exists(path.join(STANDALONE, asset))) {
		console.error(`[build-server] prompt asset missing from the trace: ${asset}`);
		process.exit(1);
	}
}

// 4) Third-party notices and SBOM (.next/third-party, packaged as resources/licenses/third-party by
//    electron-builder.yml). Generated here so that every build path has them before packaging; it fails
//    on an unknown licence (scripts/third-party.mjs). The Python SBOMs need network: no --offline-ok here.
const { generate } = await import("./third-party.mjs");
await generate();

console.log("[build-server] server payload ready:", STANDALONE);