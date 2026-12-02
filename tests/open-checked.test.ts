import assert from "node:assert/strict";
import fsDefault from "node:fs";
import * as fs from "node:fs/promises";
import fsPromisesDefault from "node:fs/promises";
import { syncBuiltinESMExports } from "node:module";
import * as os from "node:os";
import * as path from "node:path";
import { after, afterEach, describe, it, mock } from "node:test";
import { createCanvas } from "@napi-rs/canvas";
import { createFauxCore, fauxAssistantMessage, fauxText, fauxToolCall, type FauxResponseStep } from "@earendil-works/pi-ai";
import type { PiEngine } from "../src/agent/models.ts";

// H3 (TOCTOU / sustitucion): se abre el descriptor del fichero comprobado, se compara con el stat de la ruta y se
// recalcula el realpath tras abrir. Se simula en el cliente externo (node:fs) un cambio entre la comprobacion y la apertura.
const root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), "lh-open-checked-")));
const home = path.join(root, "home");
const prior = Object.fromEntries(["HOME", "USERPROFILE", "LH_AUTH_FILE", "LH_DATA_DIR"].map((key) => [key, process.env[key]]));
Object.assign(process.env, { HOME: home, USERPROFILE: home, LH_AUTH_FILE: path.join(root, "private", "keys.json"), LH_DATA_DIR: path.join(root, "private", "data") });
async function write(file: string, content: string | Buffer): Promise<void> { await fs.mkdir(path.dirname(file), { recursive: true }); await fs.writeFile(file, content); }
const junction = (target: string, alias: string) => fs.symlink(target, alias, process.platform === "win32" ? "junction" : "dir");
const png = createCanvas(4, 4).toBuffer("image/png");
const pdfFixture = path.join(import.meta.dirname, "fixtures", "sample-3page.pdf");

const { setFileAccessPolicy } = await import("../src/agent/tools/file-access.ts");
const { resolveSourcePath } = await import("../src/agent/tools/fs-shared.ts");
const { openCheckedFile, assertSameFile, identityOf } = await import("../src/agent/tools/open-checked.ts");
const { readTool } = await import("../src/agent/tools/read.ts");
const { loadLearnerImage, checkLearnerImage } = await import("../src/agent/tools/learner-image.ts");
const { runPdfReaderAgent } = await import("../src/agent/subagents/pdf-reader.ts");

setFileAccessPolicy(() => ({ restricted: false, folders: [] }));
afterEach(() => { mock.restoreAll(); syncBuiltinESMExports(); });
after(async () => {
	for (const [key, value] of Object.entries(prior)) { if (value === undefined) delete process.env[key]; else process.env[key] = value; }
	await fs.rm(root, { recursive: true, force: true });
});

/** Un BigIntStats con campos cambiados: el spread perderia los metodos del prototipo, por eso un Proxy. */
function withStat<T extends object>(real: T, changes: Record<string, unknown>): T {
	return new Proxy(real, { get(target, prop) { if (prop in changes) return changes[prop as string]; const value = Reflect.get(target, prop); return typeof value === "function" ? value.bind(target) : value; } });
}
/** Fabrica dos carpetas con un fichero del mismo nombre y devuelve como cambiar la primera por una union a la segunda. */
async function paresParaSustituir(name: string, file: string, original: string | Buffer, intruso: string | Buffer) {
	const real = path.join(home, `${name}-real`);
	const otra = path.join(home, `${name}-otra`);
	await write(path.join(real, file), original);
	await write(path.join(otra, file), intruso);
	return {
		checked: path.join(real, file),
		swap: async () => { await fs.rename(real, `${real}.apartada`); await junction(otra, real); },
	};
}

describe("openCheckedFile", () => {
	it("un fichero normal se abre y se lee por el descriptor", async () => {
		const file = path.join(home, "normal", "a.txt");
		await write(file, "contenido");
		const { handle, stat } = await openCheckedFile(file);
		try {
			assert.equal((await handle.readFile()).toString(), "contenido");
			assert.equal(stat.size, 9n);
			assert.ok(stat.isFile());
		} finally { await handle.close(); }
	});

	it("un directorio y un fichero ausente fallan sin abrir nada", async () => {
		await assert.rejects(openCheckedFile(path.join(home, "normal")), /not a regular file/);
		await assert.rejects(openCheckedFile(path.join(home, "normal", "no-existe.txt")), /ENOENT/);
	});

	it("el stat de la ruta (antes de abrir) distinto del fstat deniega y cierra el descriptor", async () => {
		const file = path.join(home, "swap-stat", "a.txt");
		await write(file, "x");
		let llamadas = 0;
		const original = fsPromisesDefault.stat;
		mock.method(fsPromisesDefault, "stat", (async (...args: Parameters<typeof original>) => {
			const real = await original(...args);
			return ++llamadas === 1 ? withStat(real, { ino: (real as { ino: bigint }).ino + 1n }) : real;
		}) as never);
		let abierto: fs.FileHandle | undefined;
		const abrir = fsPromisesDefault.open;
		mock.method(fsPromisesDefault, "open", (async (...args: Parameters<typeof abrir>) => (abierto = await abrir(...args))) as never);
		syncBuiltinESMExports();
		await assert.rejects(openCheckedFile(file), /changed between the access check and opening/);
		assert.ok(abierto && abierto.fd === -1, "el descriptor se cerro");
	});

	it("un cambio detectado justo despues de abrir tambien deniega", async () => {
		const file = path.join(home, "swap-post", "a.txt");
		await write(file, "x");
		let llamadas = 0;
		const original = fsPromisesDefault.stat;
		mock.method(fsPromisesDefault, "stat", (async (...args: Parameters<typeof original>) => {
			const real = await original(...args);
			return ++llamadas === 2 ? withStat(real, { ino: (real as { ino: bigint }).ino + 1n }) : real;
		}) as never);
		syncBuiltinESMExports();
		await assert.rejects(openCheckedFile(file), /changed while it was being opened/);
	});

	it("sin numero de indice (ino 0) se exige el mismo tamano y la misma fecha", async () => {
		const file = path.join(home, "ino-cero", "a.txt");
		await write(file, "x");
		const original = fsPromisesDefault.stat;
		const sinIndice = (cambios: Record<string, unknown>) => async (...args: Parameters<typeof original>) => withStat(await original(...args), { ino: 0n, ...cambios });
		mock.method(fsPromisesDefault, "stat", sinIndice({}) as never);
		const abrir = fsPromisesDefault.open;
		let mtimeDelDescriptor: bigint | undefined;
		mock.method(fsPromisesDefault, "open", (async (...args: Parameters<typeof abrir>) => {
			const handle = await abrir(...args);
			const stat = handle.stat.bind(handle);
			handle.stat = (async (...a: Parameters<typeof stat>) => { const real = (await stat(...a)) as object; return withStat(real, { ino: 0n, ...(mtimeDelDescriptor === undefined ? {} : { mtimeNs: mtimeDelDescriptor }) }); }) as never;
			return handle;
		}) as never);
		syncBuiltinESMExports();
		const ok = await openCheckedFile(file);
		await ok.handle.close();
		mtimeDelDescriptor = 1n;
		await assert.rejects(openCheckedFile(file), /changed between the access check and opening/);
	});

	it("un componente de la ruta cambiado por una union entre la comprobacion y la apertura se deniega (realpath tras abrir)", async () => {
		const { checked, swap } = await paresParaSustituir("realpath-despues", "f.txt", "ORIGINAL", "INTRUSO");
		resolveSourcePath(checked); // paso la comprobacion
		await swap();
		try { await assert.rejects(openCheckedFile(checked), /different location/); }
		finally { await fs.rm(path.dirname(checked), { recursive: true, force: true }); await fs.rename(`${path.dirname(checked)}.apartada`, path.dirname(checked)); }
	});
});

describe("assertSameFile", () => {
	it("acepta el mismo fichero y deniega si cambia su contenido, se reemplaza o se desvia", async () => {
		const file = path.join(home, "mismo", "a.txt");
		await write(file, "uno");
		const { handle, stat } = await openCheckedFile(file);
		await handle.close();
		const identidad = identityOf(stat);
		await assertSameFile(file, identidad);
		await new Promise((r) => setTimeout(r, 20));
		await fs.appendFile(file, "mas");
		await assert.rejects(assertSameFile(file, identidad), /changed while it was being read/);
	});
});

describe("las herramientas leen por el descriptor comprobado", () => {
	it("read: una lectura normal sigue funcionando", async () => {
		const file = path.join(home, "read-ok", "n.md");
		await write(file, "linea uno\nlinea dos\n");
		const result = await readTool.execute!("s", { path: file });
		assert.match((result.content[0] as { text: string }).text, /linea uno/);
		const foto = path.join(home, "read-ok", "foto.png");
		await write(foto, png);
		const imagen = await readTool.execute!("s", { path: foto });
		assert.equal(imagen.content.some((part) => part.type === "image"), true);
	});

	it("read: sustituir la carpeta entre la comprobacion y la apertura no desvia la lectura al otro fichero", async () => {
		const { checked, swap } = await paresParaSustituir("read-swap", "n.md", "ORIGINAL", "SECRETO-DEL-INTRUSO");
		const abrir = fsPromisesDefault.open;
		let cambiado = false;
		mock.method(fsPromisesDefault, "open", (async (...args: Parameters<typeof abrir>) => {
			if (!cambiado) { cambiado = true; await swap(); } // justo despues de resolveSourcePath, antes de abrir
			return abrir(...args);
		}) as never);
		syncBuiltinESMExports();
		try {
			await assert.rejects(readTool.execute!("s", { path: checked }), (error: Error) => /Access denied/.test(error.message) && !/SECRETO/.test(error.message));
			assert.ok(cambiado);
		} finally { mock.restoreAll(); syncBuiltinESMExports(); await fs.rm(path.dirname(checked), { recursive: true, force: true }); await fs.rename(`${path.dirname(checked)}.apartada`, path.dirname(checked)); }
	});

	it("imagen del alumno: lectura normal y sustitucion entre la comprobacion y la apertura", async () => {
		const ok = path.join(home, "img-ok", "p.png");
		await write(ok, png);
		assert.equal(await checkLearnerImage(ok), ok);
		const image = await loadLearnerImage(ok);
		assert.equal(image.path, ok);
		assert.equal(image.mimeType, "image/png");

		const { checked, swap } = await paresParaSustituir("img-swap", "p.png", png, png);
		const abrir = fsPromisesDefault.open;
		let cambiado = false;
		mock.method(fsPromisesDefault, "open", (async (...args: Parameters<typeof abrir>) => {
			if (!cambiado) { cambiado = true; await swap(); }
			return abrir(...args);
		}) as never);
		syncBuiltinESMExports();
		try {
			await assert.rejects(loadLearnerImage(checked), /Cannot open image .*Access denied/);
			assert.ok(cambiado);
		} finally { mock.restoreAll(); syncBuiltinESMExports(); await fs.rm(path.dirname(checked), { recursive: true, force: true }); await fs.rename(`${path.dirname(checked)}.apartada`, path.dirname(checked)); }
	});

	it("lector de pdf: sustitucion antes de abrir; y un fichero que cambia a mitad del job no entrega resultados", async () => {
		const faux = (steps: FauxResponseStep[]): PiEngine => { const core = createFauxCore({ tokenSize: { min: 64, max: 64 } }); core.setResponses(steps); return { model: core.getModel(), streamFn: core.streamSimple }; };
		const headless = {} as never;

		// 1. Sustitucion de la carpeta antes de la apertura inicial: el job falla sin llamar al modelo.
		const par = await paresParaSustituir("pdf-swap", "d.pdf", await fs.readFile(pdfFixture), await fs.readFile(pdfFixture));
		const abrir = fsPromisesDefault.open;
		let cambiado = false;
		mock.method(fsPromisesDefault, "open", (async (...args: Parameters<typeof abrir>) => {
			if (!cambiado) { cambiado = true; await par.swap(); }
			return abrir(...args);
		}) as never);
		syncBuiltinESMExports();
		let llamadas = 0;
		const sinModelo = faux([]);
		sinModelo.streamFn = () => { llamadas++; throw new Error("no debe llamarse al modelo"); };
		try {
			const result = await runPdfReaderAgent({ path: par.checked, question: "q" }, { engine: sinModelo, headless });
			assert.match(result.brief, /^PDF failed: Access denied/);
			assert.equal(llamadas, 0);
		} finally { mock.restoreAll(); syncBuiltinESMExports(); await fs.rm(path.dirname(par.checked), { recursive: true, force: true }); await fs.rename(`${path.dirname(par.checked)}.apartada`, path.dirname(par.checked)); }

		// 2. El fichero cambia entre dos operaciones del job: la siguiente se rechaza y no entrega contenido.
		const copia = path.join(home, "pdf-cambia", "d.pdf");
		await write(copia, await fs.readFile(pdfFixture));
		const motor = faux([
			fauxAssistantMessage([fauxToolCall("pdf_info", {}, { id: "i1" })], { stopReason: "toolUse" }),
			fauxAssistantMessage([fauxToolCall("pdf_extract", { pages: "1" }, { id: "e1" })], { stopReason: "toolUse" }),
			fauxAssistantMessage([fauxText("Sin nada que citar.")]),
			fauxAssistantMessage([fauxText("Sin nada que citar.")]),
		]);
		const flujo = motor.streamFn;
		const contextos: string[] = [];
		let turnos = 0;
		motor.streamFn = (...args) => {
			contextos.push(JSON.stringify(args[1]));
			if (++turnos === 2) fsDefault.appendFileSync(copia, "\n%cambio"); // entre pdf_info y pdf_extract
			return flujo(...args);
		};
		const result = await runPdfReaderAgent({ path: copia, question: "q" }, { engine: motor, headless });
		assert.deepEqual(result.pagesRead, [], "la extraccion tras el cambio no se entrego");
		assert.match(contextos[2] ?? "", /ERROR: Access denied.*changed while it was being read/);
	});
});

describe("los recorridos de directorio no siguen enlaces ni uniones", () => {
	it("walkFiles no entra en una union aunque apunte a un fichero permitido", async () => {
		const { walkFiles } = await import("../src/agent/tools/fs-shared.ts");
		const carpeta = path.join(home, "recorrido");
		await write(path.join(carpeta, "dentro.txt"), "dentro");
		await write(path.join(home, "recorrido-fuera", "fuera.txt"), "fuera");
		await junction(path.join(home, "recorrido-fuera"), path.join(carpeta, "enlace"));
		const vistos: string[] = [];
		await walkFiles(carpeta, (file) => { vistos.push(path.basename(file)); return false; });
		assert.deepEqual(vistos, ["dentro.txt"]);
	});
});
