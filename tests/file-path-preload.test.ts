import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { runInNewContext } from "node:vm";

interface PathBridge {
	platform: string;
	concederArchivos(files: unknown): Promise<unknown>;
	chooseAttachmentFolder(...args: unknown[]): Promise<unknown>;
	elegirCarpetaPermitida(...args: unknown[]): Promise<unknown>;
	confirmarAccesoAmplio(...args: unknown[]): Promise<unknown>;
	permitirInvestigar(...args: unknown[]): Promise<unknown>;
	[key: string]: unknown;
}

/** Execute the actual preload in a VM, without Electron, IPC or app startup. */
function fixture(resolve: (file: unknown) => string, answer: (args: unknown[]) => unknown = () => undefined) {
	let bridge!: PathBridge;
	const supplied: unknown[] = [];
	const sent: unknown[][] = [];
	const invoked: unknown[][] = [];
	const imports: string[] = [];
	const exposed: string[] = [];
	const electron = {
		contextBridge: { exposeInMainWorld(name: string, surface: PathBridge) { exposed.push(name); bridge = surface; } },
		webUtils: { getPathForFile(file: unknown) { supplied.push(file); return resolve(file); } },
		ipcRenderer: {
			on() {}, removeListener() {},
			send: (...args: unknown[]) => { sent.push(args); },
			invoke: (...args: unknown[]) => { invoked.push(args); return Promise.resolve(answer(args)); },
		},
	};
	runInNewContext(readFileSync(new URL("../electron/preload.cjs", import.meta.url), "utf8"), {
		process: { platform: "darwin", argv: [] },
		require: (name: string) => { imports.push(name); assert.equal(name, "electron"); return electron; },
	});
	return { bridge, supplied, sent, invoked, imports, exposed, electron };
}

describe("preload de concesiones: solo funciones con gesto nativo detras", () => {
	it("concederArchivos resuelve la ruta aqui con webUtils y manda a main solo las rutas, sin leer el contenido", async () => {
		const file = new File(["synthetic fixture"], "display-name.pdf", { type: "application/pdf" });
		let reads = 0;
		for (const method of ["text", "arrayBuffer", "stream"] as const) {
			Object.defineProperty(file, method, { value: () => { reads++; throw new Error("Must not read file content"); } });
		}
		const fullPath = "/actual/course/notes with `backticks`.pdf";
		const fichas = [{ path: fullPath, token: "t" }];
		const f = fixture((supplied) => { assert.equal(supplied, file); return fullPath; }, () => fichas);
		assert.deepEqual(f.exposed, ["lh"]);
		assert.deepEqual(f.imports, ["electron"]);
		assert.equal(JSON.stringify(await f.bridge.concederArchivos([file])), JSON.stringify(fichas));
		assert.equal(f.supplied.length, 1);
		assert.equal(f.supplied[0], file);
		assert.equal(reads, 0);
		assert.deepEqual(f.sent, []);
		assert.equal(JSON.stringify(f.invoked), JSON.stringify([["lh:concesiones:archivos", [fullPath]]]));
	});

	it("un File sin ruta de sistema (construido en JS) se descarta y, si no queda nada, no hay IPC", async () => {
		const virtual = new File(["virtual"], "/misleading/full/path.pdf");
		const f = fixture(() => "");
		assert.equal((await f.bridge.concederArchivos([virtual]) as unknown[]).length, 0);
		assert.equal(f.supplied[0], virtual);
		assert.deepEqual(f.invoked, []);
	});

	it("mezcla: solo viajan las rutas respaldadas por el sistema; lo que no es un File se descarta sin inventar ruta", async () => {
		const real = new File(["a"], "a.pdf");
		const virtual = new File(["b"], "b.pdf");
		const noFile = { name: "/misleading/filename.pdf", path: "/not/a/capability.pdf" };
		const f = fixture((supplied) => {
			if (supplied === noFile) throw new TypeError("Expected a File");
			return supplied === real ? "/real/a.pdf" : "";
		});
		await f.bridge.concederArchivos([virtual, noFile, real]);
		assert.equal(JSON.stringify(f.invoked), JSON.stringify([["lh:concesiones:archivos", ["/real/a.pdf"]]]));
	});

	it("la superficie expuesta no incluye ninguna funcion que acepte rutas como texto para conceder, ni getPathForFile, ni Electron", () => {
		const f = fixture(() => "");
		assert.deepEqual(Object.keys(f.bridge).sort(), [
			"chatgpt", "checkForUpdates", "chooseAttachmentFolder", "concederArchivos", "confirmarAccesoAmplio", "elegirCarpetaPermitida", "expandWindow",
			"getUpdateState", "getZoom", "installUpdate", "onOpenSettings", "onRecorrerApp", "onRepetirTutorial", "onUpdateStatus", "onZoom", "permitirInvestigar", "platform", "setAppearance", "subscriptions",
		]);
		assert.equal(f.bridge.platform, "darwin");
		for (const name of ["getPathForFile", "webUtils", "ipcRenderer", "electron", "fs", "require", "readFile", "writeFile", "uploadFile", "openPath", "conceder", "concederRuta", "grant"]) {
			assert.equal(Object.hasOwn(f.bridge, name), false, name);
		}
	});

	it("las funciones de concesion no reenvian argumentos del renderer (ni opciones de dialogo ni rutas)", async () => {
		const f = fixture(() => "");
		await f.bridge.chooseAttachmentFolder({ properties: ["openFile", "multiSelections"], defaultPath: "/private" });
		await f.bridge.elegirCarpetaPermitida("/private", { defaultPath: "/private" });
		await f.bridge.confirmarAccesoAmplio({ kind: "unrestrict" }, "/private");
		assert.deepEqual(f.invoked, [["lh:attachment:pick", "folder"], ["lh:concesiones:carpeta"], ["lh:concesiones:amplio"]]);
		assert.deepEqual(f.supplied, []);
	});

	it("permitirInvestigar recibe solo el id de la conversacion: no expone ni reenvia rutas ni opciones", async () => {
		const f = fixture(() => "", () => ({ token: "t" }));
		assert.equal(f.bridge.permitirInvestigar.length, 1, "un unico parametro");
		await f.bridge.permitirInvestigar("chat_1", "/private", { defaultPath: "/private" });
		assert.deepEqual(f.invoked, [["lh:concesiones:investigar", "chat_1"]]);
		assert.deepEqual(f.supplied, []);
	});

	it("retains context isolation, sandbox and disabled Node integration in the production window", () => {
		const main = readFileSync(new URL("../electron/main.cjs", import.meta.url), "utf8");
		assert.match(main, /webPreferences:\s*\{\s*contextIsolation:\s*true,\s*sandbox:\s*true,\s*nodeIntegration:\s*false,/);
		assert.match(main, /preload:\s*path\.join\(__dirname,\s*"preload\.cjs"\)/);
	});
});
