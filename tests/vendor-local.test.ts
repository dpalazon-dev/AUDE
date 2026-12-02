/** Las bibliotecas locales de widgets y demos (public/vendor) no se desvian de node_modules (H1/H7). */
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { describe, it } from "node:test";
import { VENDOR_DIR, VENDOR_FILES, vendorDrift, vendorStray } from "../scripts/vendor-sync.mjs";

describe("public/vendor", () => {
	it("coincide byte a byte con node_modules (si falla: node scripts/vendor-sync.mjs)", () => {
		assert.deepEqual(vendorDrift(), []);
	});
	it("no contiene ficheros fuera del manifiesto", () => {
		assert.deepEqual(vendorStray(), []);
	});
	it("trae lo que cargan los widgets y las licencias", () => {
		const present = (rel: string) => fs.existsSync(path.join(VENDOR_DIR, rel));
		for (const rel of [
			"katex/katex.min.js",
			"katex/katex.min.css",
			"katex/contrib/auto-render.min.js",
			"katex/fonts/KaTeX_Main-Regular.woff2",
			"katex/LICENSE",
			"chartjs/chart.umd.min.js",
			"chartjs/LICENSE.md",
		]) assert.ok(present(rel), `${rel} debe existir`);
		assert.ok(VENDOR_FILES.length > 10);
	});
	it("va bajo public/, que el servidor empaquetado copia, y fuera de /api", () => {
		const root = path.resolve(import.meta.dirname, "..");
		assert.equal(path.relative(path.join(root, "public"), VENDOR_DIR), "vendor");
		const build = fs.readFileSync(path.join(root, "scripts", "build-server.mjs"), "utf8");
		assert.match(build, /path\.join\(ROOT, "public"\), path\.join\(STANDALONE, "public"\)/);
	});
});
