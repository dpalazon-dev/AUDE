/** El ayudante --browser-service usa un userData temporal por lanzamiento y lo borra al salir (H1/H7). */
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { describe, it } from "node:test";

const { useTemporaryProfile, TEMPORARY_PROFILE_PREFIX } = createRequire(import.meta.url)("../electron/browser-service-profile.cjs");

function fakeApp() {
	const paths: Record<string, string> = {};
	const once: Record<string, () => void> = {};
	return {
		paths,
		quit: () => once.quit?.(),
		setPath: (name: string, value: string) => void (paths[name] = value),
		once: (event: string, handler: () => void) => void (once[event] = handler),
	};
}

describe("browser-service temporary profile", () => {
	it("sets a fresh userData under the temp folder, distinct per launch", () => {
		const a = fakeApp(), b = fakeApp();
		const first = useTemporaryProfile(a), second = useTemporaryProfile(b);
		try {
			assert.equal(a.paths.userData, first);
			assert.ok(path.dirname(first) === os.tmpdir() && path.basename(first).startsWith(TEMPORARY_PROFILE_PREFIX));
			assert.ok(fs.statSync(first).isDirectory());
			assert.notEqual(first, second);
		} finally {
			a.quit();
			b.quit();
		}
	});

	it("removes the profile on quit, files included", () => {
		const app = fakeApp();
		const dir = useTemporaryProfile(app);
		fs.writeFileSync(path.join(dir, "Cookies"), "x");
		app.quit();
		assert.ok(!fs.existsSync(dir));
	});

	it("sweeps the leftovers of dead launches and keeps those of live ones", () => {
		const dead = fs.mkdtempSync(path.join(os.tmpdir(), `${TEMPORARY_PROFILE_PREFIX}2147483646-`));
		const live = fs.mkdtempSync(path.join(os.tmpdir(), `${TEMPORARY_PROFILE_PREFIX}${process.pid}-`));
		const unrelated = fs.mkdtempSync(path.join(os.tmpdir(), "lh-other-"));
		const app = fakeApp();
		const mine = useTemporaryProfile(app);
		try {
			assert.ok(!fs.existsSync(dead), "dead owner: removed");
			assert.ok(fs.existsSync(live), "live owner: kept");
			assert.ok(fs.existsSync(unrelated), "other folders are never touched");
		} finally {
			app.quit();
			fs.rmSync(live, { recursive: true, force: true });
			fs.rmSync(unrelated, { recursive: true, force: true });
			fs.rmSync(dead, { recursive: true, force: true });
			assert.ok(!fs.existsSync(mine));
		}
	});

	it("is wired before app ready and only in the --browser-service branch of main.cjs", () => {
		const main = fs.readFileSync(path.join(import.meta.dirname, "..", "electron", "main.cjs"), "utf8");
		const branch = main.slice(main.indexOf('process.argv.includes("--browser-service")'));
		const helperBranch = branch.slice(0, branch.indexOf("} else {"));
		const call = helperBranch.indexOf("useTemporaryProfile(app)");
		assert.ok(call > 0, "main.cjs calls useTemporaryProfile in the helper branch");
		assert.ok(call < helperBranch.indexOf("await app.whenReady()"), "before app ready");
		assert.equal(main.match(/useTemporaryProfile\(app\)/g)?.length, 1, "not in the normal boot");
		assert.ok(helperBranch.includes('setWindowOpenHandler(() => ({ action: "deny" }))'), "demos cannot open windows");
	});
});
