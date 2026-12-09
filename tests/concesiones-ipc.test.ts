// Manejadores IPC de concesiones (electron/concesiones-ipc.cjs): el gesto nativo -> ficha que verifica el servidor.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import * as path from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { ErrorConcesion, verificarConcesion } from "../src/server/concesiones.ts";

const ipc = createRequire(import.meta.url)("../electron/concesiones-ipc.cjs") as {
	concederArchivos(event: unknown, rutas: unknown, deps: unknown): Array<{ path: string; token: string }>;
	elegirCarpetaPermitida(event: unknown, deps: unknown): Promise<{ path: string; token: string } | null>;
	confirmarAccesoAmplio(event: unknown, deps: unknown): Promise<{ token: string } | null>;
	permitirInvestigar(event: unknown, chatId: unknown, deps: unknown): Promise<{ token: string } | null>;
	MAX_ARCHIVOS: number;
};

const secreto = "f".repeat(64);
const previo = process.env.LH_DESKTOP_API_SECRET;
beforeEach(() => { process.env.LH_DESKTOP_API_SECRET = secreto; });
afterEach(() => { if (previo === undefined) delete process.env.LH_DESKTOP_API_SECRET; else process.env.LH_DESKTOP_API_SECRET = previo; });

const abs = (...partes: string[]) => path.resolve("fixtures-ipc", ...partes);

function fixture(respuesta: { open?: { canceled: boolean; filePaths: string[] }; box?: { response: number } } = {}) {
	const win = {};
	const mainFrame = { url: "http://127.0.0.1:1234/" };
	const event = { sender: { mainFrame }, senderFrame: mainFrame };
	const abiertos: unknown[][] = [];
	const avisos: Array<[unknown, Record<string, unknown>]> = [];
	const deps = {
		BrowserWindow: { fromWebContents: (sender: unknown) => sender === event.sender ? win : null },
		trustedAppWindows: new Set([win]), origin: "http://127.0.0.1:1234", secreto,
		dialog: {
			showOpenDialog: async (...args: unknown[]) => { abiertos.push(args); return respuesta.open ?? { canceled: false, filePaths: [abs("carpeta")] }; },
			showMessageBox: async (ventana: unknown, opciones: Record<string, unknown>) => { avisos.push([ventana, opciones]); return respuesta.box ?? { response: 1 }; },
		},
	};
	return { win, mainFrame, event, deps, abiertos, avisos };
}

const rechazos = ["unregistered window", "foreign origin", "subframe", "unknown sender"] as const;
function estropear(f: ReturnType<typeof fixture>, kind: (typeof rechazos)[number]) {
	if (kind === "unregistered window") f.deps.trustedAppWindows.clear();
	if (kind === "foreign origin") f.mainFrame.url = "http://127.0.0.1:5678/";
	if (kind === "subframe") f.event.senderFrame = { ...f.mainFrame };
	if (kind === "unknown sender") f.deps.BrowserWindow.fromWebContents = () => null;
}

describe("concederArchivos (rutas resueltas por el preload desde File reales)", () => {
	it("emite una ficha chat-path por ruta, verificable por el servidor, y no devuelve nada mas que {path, token}", () => {
		const f = fixture();
		const rutas = [abs("a.pdf"), abs("b", "c.md")];
		const salida = ipc.concederArchivos(f.event, rutas, f.deps);
		assert.deepEqual(salida.map((s) => s.path), rutas);
		for (const s of salida) assert.deepEqual(Object.keys(s).sort(), ["path", "token"]);
		assert.deepEqual(salida.map((s) => verificarConcesion(s.token, "chat-path").path), rutas);
		assert.ok(!JSON.stringify(salida).includes(secreto));
	});
	it("descarta lo que no es una ruta absoluta utilizable (relativa, vacia, NUL, no texto, demasiado larga)", () => {
		const f = fixture();
		const buena = abs("ok.txt");
		const salida = ipc.concederArchivos(f.event, ["relativa/x.txt", "", `${abs("n")}\0.txt`, 42, null, { path: buena }, "x".repeat(5000), buena], f.deps);
		assert.deepEqual(salida.map((s) => s.path), [buena]);
	});
	it("rechaza una lista que no es array y mas de MAX_ARCHIVOS elementos", () => {
		const f = fixture();
		assert.throws(() => ipc.concederArchivos(f.event, "/etc/passwd", f.deps), /Invalid file list/);
		assert.throws(() => ipc.concederArchivos(f.event, Array.from({ length: ipc.MAX_ARCHIVOS + 1 }, (_, i) => abs(`${i}.txt`)), f.deps), /Demasiados/);
		assert.equal(ipc.concederArchivos(f.event, Array.from({ length: ipc.MAX_ARCHIVOS }, (_, i) => abs(`${i}.txt`)), f.deps).length, ipc.MAX_ARCHIVOS);
	});
	for (const kind of rechazos) it(`rechaza ${kind}`, () => {
		const f = fixture();
		estropear(f, kind);
		assert.throws(() => ipc.concederArchivos(f.event, [abs("a.pdf")], f.deps), /Untrusted desktop request/);
	});
	it("sin secreto de escritorio responde 'no disponible'", () => {
		const f = fixture();
		assert.throws(() => ipc.concederArchivos(f.event, [abs("a.pdf")], { ...f.deps, secreto: null }), /no estan disponibles/);
	});
	it("una ficha emitida con otro secreto no la acepta el servidor", () => {
		const f = fixture();
		const [s] = ipc.concederArchivos(f.event, [abs("a.pdf")], { ...f.deps, secreto: "9".repeat(64) });
		assert.throws(() => verificarConcesion(s!.token, "chat-path"), (e) => e instanceof ErrorConcesion && e.codigo === "invalida");
	});
});

describe("elegirCarpetaPermitida (Ajustes)", () => {
	it("abre el dialogo de carpeta de la ventana y devuelve {path, token} settings-folder", async () => {
		const f = fixture();
		const r = await ipc.elegirCarpetaPermitida(f.event, f.deps);
		assert.deepEqual(f.abiertos, [[f.win, { properties: ["openDirectory"] }]]);
		assert.equal(r?.path, abs("carpeta"));
		assert.equal(verificarConcesion(r!.token, "settings-folder").path, abs("carpeta"));
	});
	it("la ficha de carpeta de Ajustes no sirve como chat-path", async () => {
		const f = fixture();
		const r = await ipc.elegirCarpetaPermitida(f.event, f.deps);
		assert.throws(() => verificarConcesion(r!.token, "chat-path"), (e) => e instanceof ErrorConcesion && e.codigo === "tipo");
	});
	for (const [canceled, filePaths] of [[true, ["/x"]], [false, []]] as const) it(`cancelar o resultado vacio -> null (${canceled})`, async () => {
		const f = fixture({ open: { canceled, filePaths: [...filePaths] } });
		assert.equal(await ipc.elegirCarpetaPermitida(f.event, f.deps), null);
	});
	for (const kind of rechazos) it(`rechaza ${kind} antes de abrir el dialogo`, async () => {
		const f = fixture();
		estropear(f, kind);
		await assert.rejects(ipc.elegirCarpetaPermitida(f.event, f.deps), /Untrusted desktop request/);
		assert.deepEqual(f.abiertos, []);
	});
	it("sin secreto: 'no disponible' y sin dialogo", async () => {
		const f = fixture();
		await assert.rejects(ipc.elegirCarpetaPermitida(f.event, { ...f.deps, secreto: undefined }), /no estan disponibles/);
		assert.deepEqual(f.abiertos, []);
	});
});

describe("confirmarAccesoAmplio (dialogo nativo de aviso)", () => {
	it("confirmar -> ficha unrestrict verificable; el aviso es modal sobre la ventana, con Cancelar por defecto", async () => {
		const f = fixture({ box: { response: 1 } });
		const r = await ipc.confirmarAccesoAmplio(f.event, f.deps);
		assert.equal(verificarConcesion(r!.token, "unrestrict").kind, "unrestrict");
		assert.equal(f.avisos.length, 1);
		const [ventana, o] = f.avisos[0]!;
		assert.equal(ventana, f.win);
		assert.equal(o.type, "warning");
		assert.deepEqual(o.buttons, ["Cancelar", "Permitir acceso amplio"]);
		assert.equal(o.defaultId, 0, "por defecto: Cancelar");
		assert.equal(o.cancelId, 0, "Esc / cerrar: Cancelar");
		const texto = `${String(o.message)} ${String(o.detail)}`;
		assert.match(texto, /cualquier archivo/);
		assert.match(texto, /ubicaciones protegidas/);
		assert.match(texto, /proveedor del modelo/);
	});
	it("cancelar (boton 0) o cerrar -> null y no emite ficha", async () => {
		const f = fixture({ box: { response: 0 } });
		assert.equal(await ipc.confirmarAccesoAmplio(f.event, f.deps), null);
	});
	for (const kind of rechazos) it(`rechaza ${kind} antes de mostrar el aviso`, async () => {
		const f = fixture();
		estropear(f, kind);
		await assert.rejects(ipc.confirmarAccesoAmplio(f.event, f.deps), /Untrusted desktop request/);
		assert.deepEqual(f.avisos, []);
	});
	it("sin secreto: 'no disponible' y sin aviso", async () => {
		const f = fixture();
		await assert.rejects(ipc.confirmarAccesoAmplio(f.event, { ...f.deps, secreto: null }), /no estan disponibles/);
		assert.deepEqual(f.avisos, []);
	});
});

describe("permitirInvestigar (confirmacion nativa del permiso de investigar en un chat)", () => {
	it("muestra el aviso en espanol (que sale y a quien, por defecto Cancelar) y emite una ficha research-disclosure del chat", async () => {
		const f = fixture({ box: { response: 1 } });
		const salida = await ipc.permitirInvestigar(f.event, "chat_abc-1", f.deps);
		assert.deepEqual(Object.keys(salida!), ["token"]);
		const payload = verificarConcesion(salida!.token, "research-disclosure");
		assert.equal(payload.chatId, "chat_abc-1");
		assert.equal(payload.exp - Date.now() <= 5 * 60 * 1000 + 1000, true, "5 minutos");
		assert.ok(!JSON.stringify(salida).includes(secreto));
		const [ventana, o] = f.avisos[0]!;
		assert.equal(ventana, f.win);
		assert.deepEqual(o.buttons, ["Cancelar", "Permitir investigar"]);
		assert.equal(o.defaultId, 0, "por defecto: Cancelar");
		assert.equal(o.cancelId, 0, "Esc / cerrar: Cancelar");
		const texto = `${String(o.message)} ${String(o.detail)}`;
		assert.match(texto, /tus archivos/);
		assert.match(texto, /proveedor de búsqueda/);
		assert.match(texto, /sitios web/);
		assert.match(texto, /r\.jina\.ai/);
	});
	it("cancelar o cerrar -> null y no emite ficha", async () => {
		const f = fixture({ box: { response: 0 } });
		assert.equal(await ipc.permitirInvestigar(f.event, "chat_1", f.deps), null);
	});
	for (const malo of ["", "../x", "chat 1", "chat/1", 42, null, undefined, { id: "chat_1" }, "a".repeat(200)]) {
		it(`rechaza un id de conversacion no valido (${JSON.stringify(malo)?.slice(0, 20)}) antes del aviso`, async () => {
			const f = fixture();
			await assert.rejects(ipc.permitirInvestigar(f.event, malo, f.deps), /Invalid conversation id/);
			assert.deepEqual(f.avisos, []);
		});
	}
	for (const kind of rechazos) it(`rechaza ${kind} antes de mostrar el aviso`, async () => {
		const f = fixture();
		estropear(f, kind);
		await assert.rejects(ipc.permitirInvestigar(f.event, "chat_1", f.deps), /Untrusted desktop request/);
		assert.deepEqual(f.avisos, []);
	});
	it("sin secreto: 'no disponible' y sin aviso", async () => {
		const f = fixture();
		await assert.rejects(ipc.permitirInvestigar(f.event, "chat_1", { ...f.deps, secreto: null }), /no estan disponibles/);
		assert.deepEqual(f.avisos, []);
	});
});

describe("registro en main.cjs", () => {
	const main = readFileSync(new URL("../electron/main.cjs", import.meta.url), "utf8");
	it("registra los canales y pasa el secreto de escritorio (que existe empaquetado y en desarrollo gestionado)", () => {
		for (const canal of ["lh:concesiones:archivos", "lh:concesiones:carpeta", "lh:concesiones:amplio", "lh:concesiones:investigar"]) assert.ok(main.includes(`ipcMain.handle("${canal}"`), canal);
		assert.match(main, /secreto: desktopAPISecret/);
	});
});
