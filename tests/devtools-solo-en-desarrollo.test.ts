/** DevTools solo en desarrollo (H13): el menú, las preferencias de la ventana y los atajos reales de electron/main.cjs,
 * ejecutados contra un Electron falso con `app.isPackaged` a un valor u otro. */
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

type MenuItem = { role?: string; label?: string; submenu?: MenuItem[] };
type Input = { type: string; key: string; control?: boolean; meta?: boolean; shift?: boolean };

function main(isPackaged: boolean) {
	let plantilla: MenuItem[] = [];
	let opciones: { webPreferences?: { devTools?: boolean } } = {};
	class FakeWebContents extends EventEmitter {
		setWindowOpenHandler() {}
		send() {}
		getZoomFactor() { return 1; }
		setZoomFactor() {}
	}
	class FakeWindow extends EventEmitter {
		webContents = new FakeWebContents();
		constructor(o: typeof opciones) { super(); opciones = o; }
		loadURL() {}
		show() {}
		static getAllWindows() { return []; }
	}
	const app = Object.assign(new EventEmitter(), {
		isPackaged, name: "Aude", setName() {}, getPath: () => "/fixture/user-data", setPath() {},
		requestSingleInstanceLock: () => false, quit() {}, whenReady: async () => {},
	});
	const electron = {
		app, BrowserWindow: FakeWindow,
		Menu: { buildFromTemplate: (valor: MenuItem[]) => { plantilla = valor; return valor; }, setApplicationMenu() {} },
		ipcMain: { on() {}, handle() {} },
		session: { defaultSession: { setPermissionRequestHandler() {}, setPermissionCheckHandler() {} } },
		shell: { openExternal: async () => {} },
	};
	const context = createContext({
		require: (id: string) => {
			if (id === "electron") return electron;
			if (id === "node:fs") return { readFileSync: () => "{}", mkdirSync() {}, appendFileSync() {} };
			return mainRequire(id);
		},
		process: { argv: [], env: {}, platform: "win32", on() {}, stdout: { write() {} } },
		__dirname: path.dirname(mainFile), URL,
		setInterval() {}, setTimeout() {},
	});
	runInContext(mainSource, context, { filename: mainFile });
	runInContext("installMenu()", context);
	const win = runInContext(`createWindow("http://127.0.0.1:9000")`, context) as FakeWindow;
	/** ¿Se canceló la tecla antes de llegar a Chromium? */
	const cancela = (input: Input) => {
		let cancelada = false;
		win.webContents.emit("before-input-event", { preventDefault: () => { cancelada = true; } }, input);
		return cancelada;
	};
	const vista = plantilla.find((item) => item.label === "View");
	return { opciones, roles: (vista?.submenu ?? []).map((item) => item.role).filter(Boolean), cancela };
}

const F12: Input = { type: "keyDown", key: "F12" };
const CTRL_SHIFT_I: Input = { type: "keyDown", key: "I", control: true, shift: true };
const CMD_ALT_I: Input = { type: "keyDown", key: "i", meta: true, shift: true };
const CTRL_R: Input = { type: "keyDown", key: "r", control: true };

describe("app instalada (isPackaged)", () => {
	const m = main(true);

	it("el menú View no ofrece las herramientas de desarrollo, pero conserva lo demás", () => {
		assert.ok(!m.roles.includes("toggleDevTools"));
		assert.ok(m.roles.includes("reload"));
		assert.ok(m.roles.includes("togglefullscreen"));
	});

	it("la ventana se crea con devTools desactivado: ni por menú, atajo ni API", () => {
		assert.equal(m.opciones.webPreferences?.devTools, false);
	});

	it("F12 y Ctrl/Cmd+Shift+I se cancelan; una tecla cualquiera no", () => {
		assert.equal(m.cancela(F12), true);
		assert.equal(m.cancela(CTRL_SHIFT_I), true);
		assert.equal(m.cancela(CMD_ALT_I), true);
		assert.equal(m.cancela(CTRL_R), false);
		assert.equal(m.cancela({ type: "keyUp", key: "F12" }), false, "solo la pulsación");
	});
});

describe("desarrollo (sin empaquetar)", () => {
	const m = main(false);

	it("el menú View lleva toggleDevTools", () => {
		assert.ok(m.roles.includes("toggleDevTools"));
	});

	it("la ventana permite DevTools y los atajos no se cancelan", () => {
		assert.equal(m.opciones.webPreferences?.devTools, true);
		assert.equal(m.cancela(F12), false);
		assert.equal(m.cancela(CTRL_SHIFT_I), false);
	});
});
