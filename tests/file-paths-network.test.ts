/** H3 (CWE-73/CWE-522): rutas de red o de dispositivo se rechazan antes de cualquier llamada al sistema de ficheros. */
import assert from "node:assert/strict";
import fsDefault from "node:fs";
import * as fs from "node:fs/promises";
import fsPromisesDefault from "node:fs/promises";
import { syncBuiltinESMExports } from "node:module";
import * as os from "node:os";
import * as path from "node:path";
import { after, afterEach, beforeEach, describe, it, mock } from "node:test";
import { createFauxCore } from "@earendil-works/pi-ai";
import type { FileAccessPolicy, ResolvedFileAccessPolicy } from "../src/agent/tools/file-access.ts";

const root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), "lh-network-paths-")));
const home = path.join(root, "home");
const prior = Object.fromEntries(["HOME", "USERPROFILE", "LH_AUTH_FILE", "LH_DATA_DIR"].map((key) => [key, process.env[key]]));
Object.assign(process.env, { HOME: home, USERPROFILE: home, LH_AUTH_FILE: path.join(root, "private", "keys.json"), LH_DATA_DIR: path.join(root, "private", "data") });
const notes = path.join(home, "Study", "notes.md");
await fs.mkdir(path.dirname(notes), { recursive: true });
await fs.writeFile(notes, "local notes\n");

const { lexicalSourcePath, setFileAccessPolicy } = await import("../src/agent/tools/file-access.ts");
const { resolveSourcePath, sourceSearchRoots, walkFiles } = await import("../src/agent/tools/fs-shared.ts");
const { readTool } = await import("../src/agent/tools/read.ts");
const { lsTool } = await import("../src/agent/tools/ls.ts");
const { findTool } = await import("../src/agent/tools/find.ts");
const { grepTool } = await import("../src/agent/tools/grep.ts");
const { loadLearnerImage } = await import("../src/agent/tools/learner-image.ts");
const { runPdfReaderAgent } = await import("../src/agent/subagents/pdf-reader.ts");

let policy: FileAccessPolicy = { restricted: false, folders: [] };
beforeEach(() => { policy = { restricted: false, folders: [] }; setFileAccessPolicy(() => policy); });

// Espía en el cliente externo (node:fs): cuenta las llamadas que mencionan el texto prohibido.
const WATCHED_SYNC = ["realpathSync", "statSync", "lstatSync", "openSync", "readdirSync", "accessSync", "existsSync", "readFileSync"] as const;
const WATCHED_ASYNC = ["realpath", "stat", "lstat", "open", "readdir", "readFile", "access"] as const;
let touched: string[] = [];
let realpathOverride: ((input: string) => string | undefined) | undefined;
function spyOnFilesystem(): void {
	touched = [];
	const note = (name: string, args: unknown[]) => { touched.push(`${name}:${String(args[0])}`); };
	for (const name of WATCHED_SYNC) mock.method(fsDefault, name as "statSync", ((...args: unknown[]) => { note(name, args); return (fsDefault as any)[name].mock.original(...args); }) as never);
	for (const name of WATCHED_ASYNC) mock.method(fsPromisesDefault, name as "stat", ((...args: unknown[]) => { note(`promises.${name}`, args); return (fsPromisesDefault as any)[name].mock.original(...args); }) as never);
	const originalNative = fsDefault.realpathSync.native;
	mock.method(fsDefault.realpathSync, "native", ((input: string, ...rest: unknown[]) => {
		note("realpathSync.native", [input]);
		return realpathOverride?.(String(input)) ?? (originalNative as (...a: unknown[]) => string)(input, ...rest);
	}) as never);
	syncBuiltinESMExports();
}
afterEach(() => { mock.restoreAll(); syncBuiltinESMExports(); realpathOverride = undefined; });
after(async () => {
	setFileAccessPolicy(() => ({ restricted: false, folders: [] }));
	for (const [key, value] of Object.entries(prior)) { if (value === undefined) delete process.env[key]; else process.env[key] = value; }
	await fs.rm(root, { recursive: true, force: true });
});
const mentioning = (needle: string) => touched.filter((call) => call.includes(needle));

const NETWORK_FORMS = [
	"\\\\attacker\\share\\x.txt",
	"//attacker/share/x.txt",
	"\\\\attacker",
	"\\\\?\\UNC\\attacker\\share\\x.txt",
	"\\\\.\\pipe\\attacker",
	"\\\\.\\C:\\x.txt",
	"\\\\?\\Volume{01234567-89ab-cdef-0123-456789abcdef}\\x.txt",
	"//?/UNC/attacker/share/x.txt",
	"//./PhysicalDrive0",
];
const DEVICE_NAMES = ["nul", "CON", "C:\\Users\\x\\AUX", "dir/PRN.txt", "C:\\x\\com1.log", "lpt9", "x\\NUL .txt", "x\\CON...", "x\\Aux:stream", "~/COM9.md"];
const msg = /Access denied: .* (a network or device path|a reserved device name|not a valid path)/;

describe("rejection happens before any filesystem call", () => {
	it("refuses UNC and device-namespace forms without touching the filesystem", () => {
		spyOnFilesystem();
		for (const form of NETWORK_FORMS) {
			assert.throws(() => resolveSourcePath(form), msg, form);
			assert.throws(() => sourceSearchRoots(form), msg, form);
			assert.deepEqual(mentioning("attacker").concat(mentioning("Volume{"), mentioning("PhysicalDrive")), [], `${form} reached the filesystem`);
		}
		assert.deepEqual(touched, [], "no filesystem function may run for a rejected path");
	});
	it("refuses NUL bytes", () => {
		spyOnFilesystem();
		assert.throws(() => resolveSourcePath("notes\0.md"), /not a valid path/);
		assert.deepEqual(touched, []);
	});
	it("refuses reserved DOS device names as any component, on Windows", { skip: process.platform !== "win32" }, () => {
		spyOnFilesystem();
		for (const form of DEVICE_NAMES) assert.throws(() => resolveSourcePath(form), msg, form);
		assert.deepEqual(touched, []);
	});
	it("applies to every agent-facing entry: walk root, tools, image and PDF readers", async () => {
		spyOnFilesystem();
		const target = "\\\\attacker\\share\\x.txt";
		await assert.rejects(walkFiles(target, () => assert.fail("must not walk")), msg);
		await assert.rejects(readTool.execute!("x", { path: target }), msg);
		await assert.rejects(lsTool.execute!("x", { path: target }), msg);
		await assert.rejects(findTool.execute!("x", { path: target, pattern: "*" }), msg);
		await assert.rejects(grepTool.execute!("x", { path: target, pattern: "x" }), msg);
		await assert.rejects(loadLearnerImage(target), msg);
		const faux = createFauxCore({ tokenSize: { min: 64, max: 64 } });
		const result = await runPdfReaderAgent({ path: target, question: "?" }, { engine: { model: faux.getModel(), streamFn: (() => { throw new Error("must not call the model"); }) as typeof faux.streamSimple } });
		assert.match(result.brief, /^PDF failed: Access denied: .*network or device path/);
		assert.deepEqual(mentioning("attacker"), [], "an entry point reached the filesystem with the attacker path");
	});
	it("a network folder in the learner's list does not open other shares", { skip: process.platform !== "win32" }, () => {
		const snapshot: ResolvedFileAccessPolicy = { restricted: true, folders: ["\\\\nas\\share\\docs"], unavailable: [] };
		spyOnFilesystem();
		assert.throws(() => resolveSourcePath("\\\\attacker\\share\\x.txt", snapshot), msg);
		assert.throws(() => resolveSourcePath("\\\\nas\\share\\docs-evil\\x.txt", snapshot), msg);
		assert.throws(() => resolveSourcePath("\\\\nas\\share\\docs\\..\\..\\other\\x.txt", snapshot), msg);
		assert.throws(() => resolveSourcePath("\\\\?\\UNC\\nas\\share\\docs\\x.txt", snapshot), msg);
		assert.deepEqual(touched, []);
	});
});

describe("local paths keep working", () => {
	it("accepts a normal absolute path and ~/ relative to home", () => {
		assert.equal(resolveSourcePath(notes), notes);
		assert.equal(resolveSourcePath("~/Study/notes.md"), notes);
		assert.equal(resolveSourcePath("Study/notes.md"), notes);
	});
	it("normalises \\\\?\\X:\\ to the plain drive form", { skip: process.platform !== "win32" }, () => {
		assert.equal(lexicalSourcePath("\\\\?\\C:\\Users\\x\\a.txt", () => []), "C:\\Users\\x\\a.txt");
		assert.equal(lexicalSourcePath("//?/c:/Users/x", () => []), "c:\\Users/x");
		assert.equal(resolveSourcePath(`\\\\?\\${notes}`), notes);
	});
	it("accepts a mapped drive letter lexically and ordinary names that merely contain a reserved word", () => {
		assert.equal(lexicalSourcePath("Z:\\share\\x.txt", () => []), "Z:\\share\\x.txt");
		for (const fine of ["console.log", "C:\\x\\connect.md", "nullable\\aux2.txt", "com10.txt", "lpt.md", "C:\\Users\\x\\.config"]) {
			assert.equal(lexicalSourcePath(fine, () => []), fine);
		}
	});
});

describe("after realpath, a share is denied unless the learner added it", { skip: process.platform !== "win32" }, () => {
	const mapped = "Z:\\docs\\x.txt", real = "\\\\nas\\share\\docs\\x.txt";
	beforeEach(() => { spyOnFilesystem(); realpathOverride = (input) => input.toLowerCase().startsWith("z:\\") ? input.replace(/^z:\\/i, "\\\\nas\\share\\") : input.startsWith("\\\\nas\\share") ? input : undefined; });
	it("denies a mapped drive that resolves to a share when no network folder is allowed", () => {
		assert.throws(() => resolveSourcePath(mapped), /Access denied: .* resolves to a network location/);
		assert.throws(() => resolveSourcePath(mapped, { restricted: true, folders: [path.join(home, "Study")], unavailable: [] }), /resolves to a network location/);
		assert.throws(() => resolveSourcePath(mapped, { restricted: true, folders: ["\\\\nas\\share\\other"], unavailable: [] }), /resolves to a network location/);
	});
	it("allows it inside a folder whose own canonical path is a share", () => {
		const snapshot: ResolvedFileAccessPolicy = { restricted: true, folders: ["\\\\nas\\share\\docs"], unavailable: [] };
		assert.equal(resolveSourcePath(mapped, snapshot), real);
		assert.equal(resolveSourcePath("\\\\nas\\share\\docs\\x.txt", snapshot), real);
	});
});
