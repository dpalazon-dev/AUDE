/** Run the real payload-curation script in throwaway repository fixtures. */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { describe, it } from "node:test";

const source = fs.readFileSync(new URL("../scripts/build-server.mjs", import.meta.url), "utf8");
const STANDALONE = path.join(".next", "standalone");
const PROMPT = path.join("src", "agent", "system-prompt.md");

function withPayload(test: (fixture: {
	root: string;
	write: (relative: string, content?: string) => void;
	run: () => ReturnType<typeof spawnSync>;
}) => void) {
	const root = fs.mkdtempSync(path.join(os.tmpdir(), "lh-payload-test-"));
	const write = (relative: string, content = "fixture") => {
		const target = path.join(root, relative);
		fs.mkdirSync(path.dirname(target), { recursive: true });
		fs.writeFileSync(target, content);
	};
	try {
		write(path.join("scripts", "build-server.mjs"), source);
		// The notices generator needs npm, network and the real dependency tree: it is simulated here, and has its own tests.
		write(path.join("scripts", "third-party.mjs"), "export const generate = async () => {};\n");
		write("package.json", JSON.stringify({ version: "0.4.1" }));
		write(path.join(STANDALONE, "server.js"));
		write(path.join(".next", "static", "runtime.js"));
		write(path.join("public", "asset.txt"));
		write(path.join(STANDALONE, PROMPT));
		write(path.join(STANDALONE, "src", "agent", "prompts", "teacher", "20-teaching.md"));
		write(path.join(STANDALONE, "src", "agent", "prompts", "chat", "00-base.md"));
		write(path.join(STANDALONE, "src", "agent", "prompts", "side-chat", "00-base.md"));
		write(path.join(STANDALONE, "src", "agent", "prompts", "side-chat", "90-style.md"));
		for (const file of ["jbig2.wasm", "openjpeg.wasm", "qcms_bg.wasm"]) write(path.join(STANDALONE, "node_modules", "pdfjs-dist", "wasm", file));
		test({ root, write, run: () => spawnSync(process.execPath, [path.join(root, "scripts", "build-server.mjs")], {
			cwd: root, encoding: "utf8", timeout: 10_000,
		}) });
	} finally {
		fs.rmSync(root, { recursive: true, force: true });
	}
}

describe("desktop standalone payload", () => {
	it("removes traced installers/dev Electron, preserving runtime modules and native binaries", () => {
		withPayload(({ root, write, run }) => {
			for (const extra of [path.join("dist", "old.app", "nested.dmg"), path.join("node_modules", "electron", "dist", "electron.exe")]) {
				// BOTH copies exist: curation must not touch the real repo's build/runtime.
				write(extra);
				write(path.join(STANDALONE, extra));
			}
			const runtime = [
				"node_modules/@earendil-works/pi-ai/dist/index.js",
				"node_modules/@earendil-works/pi-agent-core/dist/index.js",
				"node_modules/@napi-rs/canvas-darwin-arm64/skia.darwin-arm64.node",
				"node_modules/@resvg/resvg-js-win32-x64-msvc/resvgjs.win32-x64-msvc.node",
				"node_modules/electron-updater/out/main.js",
			];
			for (const file of runtime) write(path.join(STANDALONE, file));
			const result = run();
			assert.equal(result.status, 0, String(result.stderr));
			assert.equal(fs.existsSync(path.join(root, STANDALONE, "dist")), false);
			assert.equal(fs.existsSync(path.join(root, STANDALONE, "node_modules", "electron")), false);
			assert.ok(fs.existsSync(path.join(root, "dist", "old.app", "nested.dmg")));
			assert.ok(fs.existsSync(path.join(root, "node_modules", "electron", "dist", "electron.exe")));
			for (const file of runtime) assert.ok(fs.existsSync(path.join(root, STANDALONE, file)), file);
			assert.ok(fs.existsSync(path.join(root, STANDALONE, ".next", "static", "runtime.js")));
			assert.ok(fs.existsSync(path.join(root, STANDALONE, "public", "asset.txt")));
		});
	});

	it("accepts a clean payload and is idempotent", () => {
		withPayload(({ run }) => {
			for (let i = 0; i < 2; i++) {
				const result = run();
				assert.equal(result.status, 0, String(result.stderr));
				assert.match(String(result.stdout), /server payload ready/);
			}
		});
	});

	it("still refuses leaked developer data or keys", () => {
		for (const leaked of ["data/chat.json", "auth.json", ".env", ".env.local"]) {
			withPayload(({ write, run }) => {
				write(path.join(STANDALONE, leaked));
				const result = run();
				assert.equal(result.status, 1, leaked);
				assert.match(String(result.stderr), /REFUSING/);
			});
		}
	});

	it("refuses missing runtime prompt and PDF.js WASM assets", () => {
		for (const asset of [
			PROMPT,
			path.join("src", "agent", "prompts", "side-chat", "90-style.md"),
			...["jbig2.wasm", "openjpeg.wasm", "qcms_bg.wasm"].map((file) => path.join("node_modules", "pdfjs-dist", "wasm", file)),
		]) withPayload(({ root, run }) => {
			fs.rmSync(path.join(root, STANDALONE, asset));
			const result = run();
			assert.equal(result.status, 1);
			assert.match(String(result.stderr), /runtime asset missing/);
			assert.ok(String(result.stderr).includes(asset));
		});
	});

	it("refuses a standalone root with anything outside the allow-list, naming each leftover", () => {
		const leaks = [path.join(".git", "HEAD"), path.join("tests", "x.test.ts"), path.join("docs", "a.md"), path.join("vendor", "v.txt"),
			"AGENTS.md", "package-lock.json", "tsconfig.tsbuildinfo", "unexpected.txt", path.join("src", "app", "page.tsx")];
		for (const leaked of leaks) withPayload(({ write, run }) => {
			write(path.join(STANDALONE, leaked));
			const result = run();
			assert.equal(result.status, 1, leaked);
			assert.match(String(result.stderr), /REFUSING: the standalone root contains/);
			assert.ok(String(result.stderr).includes(leaked.split(path.sep).slice(0, leaked.startsWith("src") ? 2 : 1).join(path.sep)), leaked);
		});
	});

	it("accepts the entries the server needs, including the commit marker", () => {
		withPayload(({ write, run }) => {
			write(path.join(STANDALONE, "build-commit.txt"), "abc");
			write(path.join(STANDALONE, "node_modules", "pkg", "index.js"));
			const result = run();
			assert.equal(result.status, 0, String(result.stderr));
		});
	});

	it("replaces the build directory's path in the embedded Next config instead of shipping it", () => {
		withPayload(({ root, write, run }) => {
			const config = JSON.stringify({ outputFileTracingRoot: root, turbopack: { root } });
			write(path.join(STANDALONE, "server.js"), `const nextConfig = ${config};`);
			write(path.join(STANDALONE, ".next", "required-server-files.json"), JSON.stringify({ appDir: root }));
			const result = run();
			assert.equal(result.status, 0, String(result.stderr));
			for (const file of ["server.js", path.join(".next", "required-server-files.json")]) {
				const text = fs.readFileSync(path.join(root, STANDALONE, file), "utf8");
				assert.equal(text.includes(root.replaceAll("\\", "\\\\")), false, file);
				assert.equal(text.includes(root), false, file);
				assert.match(text, /\/build-root/);
			}
		});
	});

	it("refuses any other text file of the payload that carries the build directory's path", () => {
		withPayload(({ root, write, run }) => {
			write(path.join(STANDALONE, "src", "agent", "leak.json"), JSON.stringify({ dir: root }));
			const result = run();
			assert.equal(result.status, 1);
			assert.match(String(result.stderr), /build directory's absolute path/);
			assert.match(String(result.stderr), /leak\.json/);
		});
	});
});
