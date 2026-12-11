#!/usr/bin/env node
// Local CI: the checks GitHub Actions used to run, run on this machine.
//
//   npm run ci          typecheck, lint and the whole test suite
//   npm run ci -- --full   the above plus the standalone build and its smoke tests
//
// The `pre-push` hook in .githooks runs `npm run ci` before anything is pushed to main.
//
// On Windows a handful of tests fail for reasons of the platform, not of the code (a file mode that NTFS does not
// have, the claude-code CLI missing, path separators). Their names live in scripts/ci-known-failures.win32.txt and
// are tolerated there only; a failure with any other name, or a crashed batch, fails the run.
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const full = process.argv.includes("--full");
const node = process.execPath;
// A git hook runs with GIT_DIR, GIT_INDEX_FILE and friends set for the repository being pushed. Tests that create
// their own temporary repositories would inherit them and operate on the wrong one, so the checks get a clean git environment.
const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith("GIT_")));
const bin = (...parts) => join(root, "node_modules", ...parts);

const quality = [
	{ name: "Typecheck", args: [bin("typescript", "bin", "tsc"), "--noEmit"] },
	{ name: "Lint", args: [bin("eslint", "bin", "eslint.js"), "."] },
	{ name: "Tests", args: [join(root, "scripts", "run-tests.mjs")], collectFailures: true },
];
// The same steps as the "Standalone" job of the old workflow, for this platform.
const standalone = [
	{ name: "Build", args: [bin("next", "dist", "bin", "next"), "build"] },
	{ name: "Provider runtime smoke", args: [join(root, "scripts", "smoke-provider-runtime.mjs")] },
	{ name: "Server bundle", args: [join(root, "scripts", "build-server.mjs")] },
	{ name: "Server smoke", args: [join(root, "scripts", "smoke-server.mjs"), "--electron"] },
];

function run(step) {
	return new Promise((resolve) => {
		const failures = new Set();
		let pending = "";
		const child = spawn(node, step.args, {
			cwd: root,
			stdio: ["ignore", "pipe", "inherit"],
			env: { ...env, NEXT_TELEMETRY_DISABLED: "1" },
		});
		const scan = (line) => {
			const hit = /^\s*✖ (.+?)(?: \(\d+(?:\.\d+)?ms\))?$/.exec(line);
			if (hit && hit[1] !== "failing tests:") failures.add(hit[1]);
		};
		child.stdout.on("data", (chunk) => {
			process.stdout.write(chunk);
			if (!step.collectFailures) return;
			pending += chunk.toString("utf8");
			const lines = pending.split(/\r?\n/);
			pending = lines.pop() ?? "";
			lines.forEach(scan);
		});
		child.on("close", (status) => {
			if (pending) scan(pending);
			resolve({ status: status ?? 1, failures: [...failures] });
		});
		child.on("error", () => resolve({ status: 1, failures: [] }));
	});
}

function knownFailures() {
	if (process.platform !== "win32") return new Set();
	const text = readFileSync(join(root, "scripts", "ci-known-failures.win32.txt"), "utf8");
	return new Set(text.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith("#")));
}

const summary = [];
let failed = false;
for (const step of full ? [...quality, ...standalone] : quality) {
	if (failed) break;
	console.log(`\n=== ${step.name} ===`);
	const started = Date.now();
	const { status, failures } = await run(step);
	let note = "";
	let ok = status === 0;
	if (step.collectFailures && !ok) {
		const tolerated = knownFailures();
		const unexpected = failures.filter((name) => !tolerated.has(name));
		if (failures.length === 0) {
			note = "the test run failed without reporting a failing test";
		} else if (unexpected.length > 0) {
			note = `${unexpected.length} unexpected failure(s):\n${unexpected.map((n) => `    ✖ ${n}`).join("\n")}`;
		} else {
			ok = true;
			note = `${failures.length} known Windows failure(s) tolerated`;
		}
	}
	const seconds = Math.round((Date.now() - started) / 1000);
	summary.push(`${ok ? "ok  " : "FAIL"} ${step.name} (${seconds}s)${note ? ` — ${note}` : ""}`);
	if (!ok) failed = true;
}

console.log(`\n=== Local CI ===\n${summary.join("\n")}`);
process.exit(failed ? 1 : 0);
