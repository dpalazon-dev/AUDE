/** Política de licencias, deduplicación de textos y detección de ausentes de scripts/third-party.mjs. Sin red ni build. */
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, describe, it } from "node:test";
import { applyPolicy, dedupeTexts, embeddedComponents, installedPackages, isAllowed, licenseFileNames, licenseOfComponent, missingFromNotices, nativeLicenseReport, parseSpdx, specialLicenses } from "../scripts/third-party.mjs";

const scratch = mkdtempSync(join(tmpdir(), "third-party-test-"));
after(() => rmSync(scratch, { recursive: true, force: true }));

/** Crea un paquete falso en node_modules con los ficheros dados. */
function fakePackage(base: string, name: string, version: string, files: Record<string, string> = {}) {
	const dir = join(base, "node_modules", ...name.split("/"));
	mkdirSync(dir, { recursive: true });
	writeFileSync(join(dir, "package.json"), JSON.stringify({ name, version }));
	for (const [file, text] of Object.entries(files)) writeFileSync(join(dir, file), text);
	return dir;
}

describe("política SPDX", () => {
	it("acepta las licencias de la lista y rechaza las demás", () => {
		for (const id of ["MIT", "Apache-2.0", "BSD-3-Clause", "MPL-2.0", "LGPL-3.0-or-later", "CC-BY-4.0", "BlueOak-1.0.0"]) assert.equal(isAllowed(id), true, id);
		for (const id of ["GPL-3.0-only", "AGPL-3.0-only", "SEE LICENSE IN LICENSE.md", "UNLICENSED", "LGPL-3.0-only", "CC-BY-NC-4.0"]) assert.equal(isAllowed(id), false, id);
	});

	it("en un OR basta una alternativa permitida y en un AND hacen falta todas", () => {
		assert.equal(isAllowed("(MPL-2.0 OR Apache-2.0)"), true);
		assert.equal(isAllowed("GPL-3.0-only OR MIT"), true);
		assert.equal(isAllowed("GPL-3.0-only OR AGPL-3.0-only"), false);
		assert.equal(isAllowed("Apache-2.0 AND LGPL-3.0-or-later AND MIT"), true);
		assert.equal(isAllowed("MIT AND GPL-3.0-only"), false);
		assert.equal(isAllowed("MIT AND (GPL-3.0-only OR ISC)"), true);
	});

	it("una expresión mal formada no se acepta", () => {
		for (const bad of ["", "MIT AND", "(MIT", "MIT OR OR ISC", ") MIT"]) assert.equal(isAllowed(bad), false, bad);
		assert.throws(() => parseSpdx("MIT AND"));
	});

	it("la comparación no distingue mayúsculas y WITH se evalúa por su licencia base", () => {
		assert.equal(isAllowed("mit"), true);
		assert.equal(isAllowed("MIT or apache-2.0"), true);
		assert.equal(isAllowed("Apache-2.0 WITH LLVM-exception"), true);
	});

	it("licencias de varias entradas CycloneDX se exigen todas", () => {
		assert.equal(licenseOfComponent({ licenses: [{ license: { id: "MIT" } }] }), "MIT");
		assert.equal(licenseOfComponent({ licenses: [{ expression: "MIT OR ISC" }] }), "MIT OR ISC");
		assert.equal(licenseOfComponent({ licenses: [{ license: { id: "MIT" } }, { license: { name: "Custom" } }] }), "(MIT) AND (Custom)");
		assert.equal(licenseOfComponent({}), null);
	});
});

describe("obligaciones especiales", () => {
	it("detecta LGPL, MPL y CC-BY, y un OR con alternativa permisiva las elimina", () => {
		assert.deepEqual(specialLicenses("Apache-2.0 AND LGPL-3.0-or-later AND MIT"), ["LGPL-3.0-or-later"]);
		assert.deepEqual(specialLicenses("MPL-2.0"), ["MPL-2.0"]);
		assert.deepEqual(specialLicenses("CC-BY-4.0"), ["CC-BY-4.0"]);
		assert.deepEqual(specialLicenses("(MPL-2.0 OR Apache-2.0)"), []);
		assert.deepEqual(specialLicenses("MPL-2.0 OR LGPL-3.0-or-later"), ["MPL-2.0"]);
		assert.deepEqual(specialLicenses("MIT"), []);
	});
});

describe("textos de licencia", () => {
	it("reconoce ficheros de licencia y aviso sin importar mayúsculas ni extensión", () => {
		const names = ["LICENSE", "license", "LICENCE.md", "COPYING.LESSER", "NOTICE.txt", "UNLICENSE", "LICENSE-MIT", "license.js", "index.js", "licenses.json", "README.md"];
		assert.deepEqual(licenseFileNames(names), ["COPYING.LESSER", "LICENCE.md", "LICENSE", "LICENSE-MIT", "NOTICE.txt", "UNLICENSE", "license"].sort());
	});

	it("deduplica textos idénticos aunque cambien los saltos de línea o los espacios", () => {
		const { unique, idOf } = dedupeTexts([
			{ owner: "a@1.0.0", file: "LICENSE", text: "MIT License\r\n\r\nCopyright (c) A\n" },
			{ owner: "b@2.0.0", file: "LICENSE", text: "MIT License\n\nCopyright (c) A" },
			{ owner: "c@3.0.0", file: "LICENSE", text: "MIT License\n\nCopyright (c) C" },
			{ owner: "a@1.0.0", file: "COPYING", text: "MIT License  Copyright (c) A" },
		]);
		assert.deepEqual(idOf, ["L001", "L001", "L002", "L001"]);
		assert.equal(unique.length, 2);
		assert.deepEqual(unique[0]?.usedBy, ["a@1.0.0", "b@2.0.0"]);
	});
});

describe("ausentes frente a los avisos", () => {
	const notices = "## npm packages\n\n### @scope/pkg@1.2.3\nLicence: MIT\n\n### plain@0.1.0\nLicence: ISC\n";

	it("lista los paquetes sin entrada, o con otra versión, ordenados y sin repetir", () => {
		const present = [{ name: "@scope/pkg", version: "1.2.3" }, { name: "plain", version: "0.1.0" }];
		assert.deepEqual(missingFromNotices(present, notices), []);
		const inventory = [...present, { name: "plain", version: "0.2.0" }, { name: "zeta", version: "1.0.0" }, { name: "zeta", version: "1.0.0" }, { name: "@scope/other", version: "1.0.0" }];
		assert.deepEqual(missingFromNotices(inventory, notices), ["@scope/other@1.0.0", "plain@0.2.0", "zeta@1.0.0"]);
	});

	it("recorre node_modules anidados y con scope en un árbol real", () => {
		const tree = join(scratch, "tree");
		const outer = fakePackage(tree, "outer", "1.0.0");
		fakePackage(outer, "inner", "2.0.0");
		fakePackage(tree, "@scope/pkg", "3.0.0");
		mkdirSync(join(tree, ".next", "node_modules", "alias"), { recursive: true });
		writeFileSync(join(tree, ".next", "node_modules", "alias", "package.json"), JSON.stringify({ name: "shiki", version: "4.0.0" }));
		const found = installedPackages(tree).packages.map((p: { name: string; version: string }) => `${p.name}@${p.version}`).sort();
		assert.deepEqual(found, ["@scope/pkg@3.0.0", "inner@2.0.0", "outer@1.0.0", "shiki@4.0.0"]);
	});
});

describe("aplicación de la política a paquetes", () => {
	const pkg = (dir: string, name: string, version: string, license: string | null) => ({ name, version, dir, license, repository: null, tarball: null });

	it("acepta un paquete permitido con su texto", () => {
		const dir = fakePackage(join(scratch, "ok"), "good", "1.0.0", { LICENSE: "MIT License" });
		const { errors, resolved } = applyPolicy([pkg(dir, "good", "1.0.0", "MIT")], {});
		assert.deepEqual(errors, []);
		assert.equal(resolved[0]?.files.length, 1);
	});

	it("falla con una licencia desconocida, ausente o fuera de la lista", () => {
		const base = join(scratch, "bad");
		const fake = fakePackage(base, "fake", "1.0.0", { LICENSE: "Totally Free License" });
		const none = fakePackage(base, "none", "1.0.0", { LICENSE: "text" });
		const gpl = fakePackage(base, "gpl", "1.0.0", { LICENSE: "GPL" });
		const { errors } = applyPolicy([pkg(fake, "fake", "1.0.0", "Totally-Free-1.0"), pkg(none, "none", "1.0.0", null), pkg(gpl, "gpl", "1.0.0", "GPL-3.0-only")], {});
		assert.equal(errors.length, 3);
		assert.match(errors[0] ?? "", /fake@1\.0\.0.*Totally-Free-1\.0/);
		assert.match(errors[1] ?? "", /none@1\.0\.0.*sin licencia/);
		assert.match(errors[2] ?? "", /gpl@1\.0\.0.*GPL-3\.0-only/);
	});

	it("falla si no hay ningún fichero de licencia ni texto, y una excepción verificada lo resuelve", () => {
		const dir = fakePackage(join(scratch, "notext"), "bare", "1.0.0");
		assert.match(applyPolicy([pkg(dir, "bare", "1.0.0", "MIT")], {}).errors[0] ?? "", /sin ningún fichero de licencia/);
		const exception = { license: "MIT", verified: { on: "2026-01-01", source: "https://example.invalid/LICENSE" }, texts: [{ name: "(verified text)", text: "MIT License" }] };
		const { errors, resolved } = applyPolicy([pkg(dir, "bare", "1.0.0", null)], { "bare@1.0.0": exception });
		assert.deepEqual(errors, []);
		assert.equal(resolved[0]?.license, "MIT");
	});

	it("una excepción sirve para la versión exacta, no para otra", () => {
		const dir = fakePackage(join(scratch, "version"), "odd", "2.0.0", { LICENSE: "text" });
		const exception = { license: "MIT", verified: { on: "2026-01-01", source: "https://example.invalid/LICENSE" }, texts: [] };
		assert.equal(applyPolicy([pkg(dir, "odd", "1.0.0", null)], { "odd@1.0.0": exception }).errors.length, 0);
		assert.equal(applyPolicy([pkg(dir, "odd", "2.0.0", null)], { "odd@1.0.0": exception }).errors.length, 1);
	});

	it("falla si cambia el fichero de licencia que verificó la excepción", () => {
		const dir = fakePackage(join(scratch, "pinned"), "pinned", "1.0.0", { LICENSE: "changed text" });
		const exception = { license: "MIT", packageLicenseSha256: "0".repeat(64), verified: { on: "2026-01-01", source: "https://example.invalid/LICENSE" }, texts: [] };
		assert.match(applyPolicy([pkg(dir, "pinned", "1.0.0", null)], { "pinned@1.0.0": exception }).errors[0] ?? "", /sha256/);
	});

	it("una licencia LGPL exige que algún texto sea el de la LGPL", () => {
		const base = join(scratch, "lgpl");
		const lib = fakePackage(base, "lib", "1.0.0", { LICENSE: "Apache License" });
		assert.match(applyPolicy([pkg(lib, "lib", "1.0.0", "Apache-2.0 AND LGPL-3.0-or-later")], {}).errors[0] ?? "", /LGPL/);
		const withText = fakePackage(base, "withtext", "1.0.0", { COPYING: "GNU LESSER GENERAL PUBLIC LICENSE Version 3" });
		assert.deepEqual(applyPolicy([pkg(lib, "lib", "1.0.0", "Apache-2.0 AND LGPL-3.0-or-later"), pkg(withText, "withtext", "1.0.0", "LGPL-3.0-or-later")], {}).errors, []);
	});
});

describe("componentes embebidos en binarios nativos", () => {
	const sbom = {
		components: [
			{ type: "file", name: "skia.node" },
			{ type: "library", name: "serde", version: "1.0.0", licenses: [{ expression: "MIT OR Apache-2.0" }] },
			{ type: "library", name: "canvas", version: "0.1.0", properties: [{ name: "cdx:rust:source", value: "local" }] },
			{ type: "library", name: "freetype", version: "abc", licenses: [{ expression: "FTL" }] },
			{ type: "library", name: "clap", version: "4.0.0" },
		],
	};

	it("omite el propio fichero y el código local, y lee la licencia de cada componente", () => {
		const found = embeddedComponents(sbom);
		assert.deepEqual(found.map((c: { name: string; license: string | null }) => [c.name, c.license]), [["serde", "MIT OR Apache-2.0"], ["freetype", "FTL"], ["clap", null]]);
		assert.deepEqual(embeddedComponents(undefined), []);
	});

	it("informa de las licencias fuera de la lista y de las que no declaran ninguna, sin forzar nada", () => {
		const pkg = { name: "@x/native", version: "1.0.0", dir: "unused", license: "MIT", repository: null, tarball: null };
		const { outside, missing } = nativeLicenseReport({ withSbom: [{ pkg, components: embeddedComponents(sbom) }], withoutSbom: [] });
		assert.deepEqual([...outside.keys()], ["FTL"]);
		assert.deepEqual(missing.get("@x/native@1.0.0"), ["clap 4.0.0"]);
	});
});
