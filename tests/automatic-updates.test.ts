/** Actualizaciones del shell. Funciones reales de electron/main.cjs con
 * Electron, sistema de ficheros y electron-updater simulados. No se arranca
 * ninguna app, perfil, red ni temporizador: el actualizador es un
 * EventEmitter falso que registra lo que el shell le pide. */
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createContext, runInContext } from "node:vm";
import { describe, it } from "node:test";

const mainFile = fileURLToPath(new URL("../electron/main.cjs", import.meta.url));
const mainSource = readFileSync(mainFile, "utf8");
const mainRequire = createRequire(mainFile);

class FakeUpdater extends EventEmitter {
	autoDownload = false;
	autoInstallOnAppQuit = false;
	allowPrerelease = true;
	allowDowngrade = true;
	logger: unknown = null;
	checks = 0;
	installs = 0;
	checkResult: () => Promise<unknown> = async () => ({ updateInfo: {} });
	checkForUpdates() { this.checks += 1; return this.checkResult(); }
	quitAndInstall() { this.installs += 1; }
}

function fixture({ packaged = true, settings = null as string | null, updaterFails = false } = {}) {
	const requested: string[] = [];
	const logLines: string[] = [];
	const intervals: { callback: () => void; delay: number }[] = [];
	const handles = new Map<string, (event: unknown) => unknown>();
	const windows: FakeWindow[] = [];
	const updater = new FakeUpdater();
	let userData = "/fixture/custom-user-data";
	let menu: { submenu?: { label?: string; click?: () => void }[] }[] = [];
	class FakeWebContents extends EventEmitter {
		mainFrame = { url: "http://127.0.0.1:9000/" };
		messages: { channel: string; value: unknown }[] = [];
		loading = false;
		send(channel: string, value: unknown) {
			this.messages.push({ channel, value: JSON.parse(JSON.stringify(value)) });
		}
		isLoadingMainFrame() { return this.loading; }
		setWindowOpenHandler() {}
		getZoomFactor() { return 1; }
	}
	class FakeWindow extends EventEmitter {
		webContents = new FakeWebContents();
		minimized = false;
		focused = false;
		constructor() { super(); windows.push(this); }
		loadURL() { this.webContents.loading = true; }
		isMinimized() { return this.minimized; }
		restore() { this.minimized = false; }
		focus() { this.focused = true; }
		show() {}
		static getAllWindows() { return windows; }
		static fromWebContents(contents: FakeWebContents) { return windows.find(win => win.webContents === contents); }
	}
	const app = Object.assign(new EventEmitter(), {
		isPackaged: packaged,
		name: "Aude",
		setName() {},
		getPath: () => userData,
		setPath: (_: string, value: string) => { userData = value; },
		requestSingleInstanceLock: () => false,
		quit() {},
		whenReady: async () => {},
	});
	const electron = {
		app, BrowserWindow: FakeWindow,
		Menu: { buildFromTemplate: (value: typeof menu) => value, setApplicationMenu: (value: typeof menu) => { menu = value; } },
		ipcMain: { on() {}, handle: (channel: string, fn: (event: unknown) => unknown) => handles.set(channel, fn) },
		nativeTheme: { shouldUseDarkColors: true, themeSource: "system", on() {} },
		session: { defaultSession: { setPermissionRequestHandler() {}, setPermissionCheckHandler() {}, webRequest: { onBeforeRequest() {} } } },
	};
	const context = createContext({
		require: (id: string) => {
			requested.push(id);
			if (id === "electron") return electron;
			if (id === "electron-updater") {
				if (updaterFails) throw new Error("módulo ausente");
				return { autoUpdater: updater };
			}
			// The actual dev readiness helper is tested separately; keep this
			// shell fixture entirely offline and already ready.
			if (id === "./dev-server-readiness.cjs") return { waitForDevServer: async () => {} };
			// The data lock (cerrojo.test.ts) must not write files from this fixture.
			if (id === "./cerrojo.cjs") return { tomarCerrojo: () => ({ ok: true, liberar() {} }) };
			if (id === "node:fs") return {
				readFileSync: (file: string) => {
					if (settings !== null && file.endsWith("settings.json")) return settings;
					throw new Error("ENOENT");
				},
				mkdirSync() {}, appendFileSync: (_: string, line: string) => { logLines.push(line); },
			};
			return mainRequire(id);
		},
		process: { argv: [], env: { LH_DEV_URL: "http://127.0.0.1:9000" }, platform: "win32", on() {} },
		__dirname: path.dirname(mainFile), URL, AbortController,
		setInterval: (callback: () => void, delay: number) => intervals.push({ callback, delay }),
		setTimeout() {},
	});
	runInContext(mainSource, context, { filename: mainFile });
	const run = (code: string) => runInContext(code, context);
	// En desarrollo la carpeta de datos la fija el arranque real; aquí se fija a mano.
	run("rutasServidor = { LH_DATA_DIR: '/fixture/data' }");
	return {
		run, windows, intervals, handles, requested, updater, logLines,
		window: () => new FakeWindow(),
		state: () => JSON.parse(JSON.stringify(run("updateState"))),
		menuLabels: () => menu[0]!.submenu!.map(item => item.label),
		menuCheck: () => run("checkForUpdatesFromMenu()"),
	};
}

const settled = () => new Promise(resolve => setImmediate(resolve));

describe("configuración del actualizador", () => {
	it("empaquetada: carga electron-updater con descarga automática, instalación al salir y sin prereleases ni downgrades", () => {
		const f = fixture();
		f.run("setupAutoUpdater()");
		assert.ok(f.requested.includes("electron-updater"));
		assert.equal(f.updater.autoDownload, true);
		assert.equal(f.updater.autoInstallOnAppQuit, true);
		assert.equal(f.updater.allowPrerelease, false);
		assert.equal(f.updater.allowDowngrade, false);
		assert.ok(f.updater.logger);
		assert.equal(f.state().status, "idle");
	});

	it("desarrollo: nunca carga electron-updater y Ajustes lo ve como desactivado", () => {
		const f = fixture({ packaged: false });
		f.run("setupAutoUpdater()");
		assert.ok(!f.requested.includes("electron-updater"));
		assert.equal(f.run("autoUpdater"), null);
		assert.equal(f.state().status, "disabled");
		f.run("checkForUpdates({ manual: true })");
		assert.equal(f.state().status, "disabled");
	});

	it("si electron-updater no carga, la app sigue: error registrado y comprobaciones inertes", () => {
		const f = fixture({ updaterFails: true });
		f.run("setupAutoUpdater()");
		assert.equal(f.run("autoUpdater"), null);
		assert.equal(f.state().status, "error");
		assert.doesNotThrow(() => f.run("checkForUpdates({ manual: true })"));
		assert.ok(f.logLines.some(line => line.includes("no se pudo iniciar")));
	});
});

describe("eventos del actualizador hacia el estado visible", () => {
	it("recorre comprobar, descargar y descargada, y la descargada no se pisa", () => {
		const f = fixture(); const win = f.window();
		f.run("setupAutoUpdater()");
		f.updater.emit("checking-for-update");
		assert.equal(f.state().status, "checking");
		f.updater.emit("update-available", { version: "0.2.0" });
		assert.deepEqual([f.state().status, f.state().version], ["downloading", "0.2.0"]);
		const revision = f.state().revision;
		f.updater.emit("download-progress", { percent: 40 });
		f.updater.emit("download-progress", { percent: 80 });
		assert.equal(f.state().revision, revision, "el progreso no inunda a la interfaz");
		f.updater.emit("update-downloaded", { version: "0.2.0" });
		assert.deepEqual([f.state().status, f.state().version], ["downloaded", "0.2.0"]);
		assert.deepEqual(win.webContents.messages.at(-1), { channel: "lh:update-status", value: f.state() });
		f.updater.emit("checking-for-update");
		f.updater.emit("error", new Error("sin red"));
		assert.equal(f.state().status, "downloaded");
	});

	it("sin versión nueva informa de que está al día; un error se registra y no se propaga", () => {
		const f = fixture();
		f.run("setupAutoUpdater()");
		f.updater.emit("update-not-available", { version: "0.1.0" });
		assert.equal(f.state().status, "up-to-date");
		assert.doesNotThrow(() => f.updater.emit("error", new Error("sin red")));
		assert.equal(f.state().status, "error");
		assert.ok(f.logLines.some(line => line.includes("sin red")));
	});

	it("un fallo de la comprobación se captura como error", async () => {
		const f = fixture();
		f.run("setupAutoUpdater()");
		f.updater.checkResult = async () => { throw new Error("feed caído"); };
		f.run("checkForUpdates({ manual: true })");
		await settled();
		assert.equal(f.state().status, "error");
	});
});

describe("cuándo se comprueba", () => {
	it("arranque: una comprobación y un intervalo de 6 horas", async () => {
		const f = fixture();
		await f.run("main()");
		assert.equal(f.updater.checks, 1);
		assert.deepEqual(f.intervals.map(interval => interval.delay), [6 * 60 * 60 * 1000]);
		f.intervals[0]!.callback();
		assert.equal(f.updater.checks, 2);
	});

	it("desarrollo: ni comprobación ni intervalo", async () => {
		const f = fixture({ packaged: false });
		await f.run("main()");
		assert.deepEqual(f.intervals, []);
		assert.equal(f.state().status, "disabled");
	});

	it("con «actualizaciones automáticas» apagado, las automáticas no consultan y la manual sí", async () => {
		const f = fixture({ settings: JSON.stringify({ general: { autoUpdate: false } }) });
		await f.run("main()");
		f.intervals[0]!.callback();
		assert.equal(f.updater.checks, 0);
		f.run("checkForUpdates({ manual: true })");
		assert.equal(f.updater.checks, 1);
	});

	it("un ajuste ilegible mantiene las actualizaciones activadas", async () => {
		const f = fixture({ settings: "{ no es json" });
		await f.run("main()");
		assert.equal(f.updater.checks, 1);
	});
});

describe("instalación", () => {
	it("«Reiniciar» llama a quitAndInstall tras parar el servidor", () => {
		const f = fixture();
		f.run("setupAutoUpdater()");
		f.run("installUpdateNow()");
		assert.equal(f.updater.installs, 1);
	});
});

describe("IPC de confianza y menú", () => {
	it("la instantánea y la comprobación manual solo atienden al marco principal propio", async () => {
		const f = fixture(); await f.run("main()");
		const sender = f.windows[0]!.webContents;
		const event = { sender, senderFrame: sender.mainFrame };
		const get = f.handles.get("lh:update:get")!; const check = f.handles.get("lh:update:check")!;
		const before = f.updater.checks;
		check(event);
		assert.equal(f.updater.checks, before + 1);
		assert.ok(["idle", "checking"].includes((get(event) as { status: string }).status));
		for (const bad of [
			{ sender: {}, senderFrame: sender.mainFrame },
			{ sender, senderFrame: { url: sender.mainFrame.url } },
		]) {
			assert.throws(() => get(bad), /Untrusted/); assert.throws(() => check(bad), /Untrusted/);
		}
		sender.mainFrame.url = "https://untrusted.invalid/";
		assert.throws(() => check(event), /Untrusted/);
		assert.equal(f.updater.checks, before + 1);
	});

	it("el menú ofrece «Buscar actualizaciones…» en la app instalada y no en desarrollo", async () => {
		const packaged = fixture(); await packaged.run("main()");
		assert.ok(packaged.menuLabels().includes("Buscar actualizaciones…"));
		assert.ok(!packaged.menuLabels().includes("Check for Updates…"));
		const dev = fixture({ packaged: false }); await dev.run("main()");
		assert.ok(!dev.menuLabels().includes("Buscar actualizaciones…"));
	});

	it("el elemento del menú restaura la ventana, abre General y comprueba a mano", async () => {
		const f = fixture(); await f.run("main()");
		const win = f.windows[0]!; win.webContents.loading = false; win.minimized = true;
		const before = f.updater.checks;
		f.menuCheck();
		assert.equal(win.minimized, false); assert.equal(win.focused, true);
		assert.ok(win.webContents.messages.some(message => message.channel === "lh:open-settings" && message.value === "general"));
		assert.equal(f.updater.checks, before + 1);
	});

	it("el menú reabre una ventana y entrega General tras la carga", async () => {
		const f = fixture(); await f.run("main()");
		f.windows.length = 0; f.menuCheck();
		assert.equal(f.windows.length, 1);
		const win = f.windows[0]!;
		assert.ok(!win.webContents.messages.some(message => message.channel === "lh:open-settings"));
		win.webContents.emit("did-finish-load");
		assert.ok(win.webContents.messages.some(message => message.channel === "lh:open-settings"));
	});
});

describe("empaquetado con feed de actualizaciones", () => {
	it("electron-builder.yml declara la identidad del fork y el feed de GitHub Releases del repo público", () => {
		const text = readFileSync(new URL("../electron-builder.yml", import.meta.url), "utf8");
		assert.match(text, /^productName: Aude\s*$/m);
		assert.match(text, /^appId: com\.harnessacademico\.app\s*$/m);
		assert.match(text, /^publish:\s*\r?\n\s+provider: github\s*\r?\n\s+owner: dpalazon-dev\s*\r?\n\s+repo: AUDE\s*\r?\n\s+releaseType: release\s*$/m);
		assert.doesNotMatch(text, /amosblomqvist/);
	});

	it("el empaquetado no sube nada por su cuenta", () => {
		const script = readFileSync(new URL("../scripts/desktop-dist-win.mjs", import.meta.url), "utf8");
		assert.match(script, /"--publish", "never"/);
	});

	it("el shell se llama Aude", () => {
		assert.match(mainSource, /const PRODUCT_NAME = "Aude";/);
		assert.match(mainSource, /app\.setName\(PRODUCT_NAME\)/);
	});

	it("la migración del nombre anterior va tras setName y antes del cerrojo de instancia y de cualquier lectura de userData", () => {
		const nombre = mainSource.indexOf("app.setName(PRODUCT_NAME)");
		const migracion = mainSource.indexOf("migrarNombre(");
		const cerrojo = mainSource.indexOf("app.requestSingleInstanceLock()");
		const primeraLecturaDeUserData = mainSource.indexOf('app.getPath("userData")');
		assert.ok(nombre >= 0 && migracion > nombre, "migrar después de fijar el nombre");
		assert.ok(cerrojo > migracion, "migrar antes del cerrojo de instancia");
		assert.ok(primeraLecturaDeUserData > migracion, "migrar antes de leer userData");
		assert.match(mainSource, /path\.join\(app\.getPath\("userData"\), "rutas\.json"\)/, "rutas.json se lee de userData, ya migrada");
	});
});
