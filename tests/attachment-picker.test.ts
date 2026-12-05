import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, it } from "node:test";
import { verificarConcesion } from "../src/server/concesiones.ts";
const { pickAttachmentPath } = createRequire(import.meta.url)("../electron/attachment-picker.cjs");

const secreto = "e".repeat(64);
const carpeta = process.platform === "win32" ? "C:\\course\\empty folder" : "/course/empty folder";
const previo = process.env.LH_DESKTOP_API_SECRET;
beforeEach(() => { process.env.LH_DESKTOP_API_SECRET = secreto; });
afterEach(() => { if (previo === undefined) delete process.env.LH_DESKTOP_API_SECRET; else process.env.LH_DESKTOP_API_SECRET = previo; });

function fixture() {
	const win = {};
	const mainFrame = { url: "http://127.0.0.1:1234/" };
	const event = { sender: { mainFrame }, senderFrame: mainFrame };
	const calls: unknown[][] = [];
	const deps = {
		BrowserWindow: { fromWebContents: (sender: unknown) => sender === event.sender ? win : null },
		trustedAppWindows: new Set([win]), origin: "http://127.0.0.1:1234", secreto,
		dialog: { showOpenDialog: async (...args: unknown[]) => { calls.push(args); return { canceled: false, filePaths: [carpeta] }; } },
	};
	return { win, mainFrame, event, deps, calls };
}

it("native attachment picker owns the dialog parent/options and returns ONE original directory with a verifiable chat-path token", async () => {
	const f = fixture();
	const elegido = await pickAttachmentPath(f.event, "folder", f.deps) as { path: string; token: string };
	assert.equal(elegido.path, carpeta);
	assert.deepEqual(Object.keys(elegido).sort(), ["path", "token"], "ni el secreto ni la clave salen de main");
	assert.deepEqual(f.calls, [[f.win, { properties: ["openDirectory"] }]]);
	const payload = verificarConcesion(elegido.token, "chat-path");
	assert.equal(payload.path, carpeta);
});
for (const [canceled, filePaths] of [[true, ["/ignored"]], [false, []]] as const) it(`native cancellation/empty result returns null and mints nothing (${canceled})`, async () => {
	const f = fixture();
	f.deps.dialog.showOpenDialog = async () => ({ canceled, filePaths: [...filePaths] });
	assert.equal(await pickAttachmentPath(f.event, "folder", f.deps), null);
});
for (const mode of [undefined, null, "files", "openDirectory", { mode: "folder" }, { properties: ["openFile"] }]) it(`rejects unsupported renderer mode ${JSON.stringify(mode)} before opening a dialog`, async () => {
	const f = fixture();
	await assert.rejects(pickAttachmentPath(f.event, mode, f.deps), /Unsupported attachment picker mode/);
	assert.deepEqual(f.calls, []);
});
for (const kind of ["unregistered window", "foreign origin", "subframe", "malformed origin", "unknown sender"] as const) it(`rejects ${kind} before opening a dialog`, async () => {
	const f = fixture();
	if (kind === "unregistered window") f.deps.trustedAppWindows.clear();
	if (kind === "foreign origin") f.mainFrame.url = "http://127.0.0.1:5678/";
	if (kind === "malformed origin") f.mainFrame.url = "not-a-url";
	if (kind === "subframe") f.event.senderFrame = { ...f.mainFrame };
	if (kind === "unknown sender") f.deps.BrowserWindow.fromWebContents = () => null;
	await assert.rejects(pickAttachmentPath(f.event, "folder", f.deps), /Untrusted desktop request/);
	assert.deepEqual(f.calls, []);
});
it("sin secreto de escritorio (servidor externo de desarrollo) responde 'no disponible' sin abrir el dialogo", async () => {
	const f = fixture();
	await assert.rejects(pickAttachmentPath(f.event, "folder", { ...f.deps, secreto: null }), /no estan disponibles/);
	assert.deepEqual(f.calls, []);
});
it("dialog errors propagate without manufacturing a path", async () => {
	const f = fixture();
	f.deps.dialog.showOpenDialog = async () => { throw new Error("fixture failure"); };
	await assert.rejects(pickAttachmentPath(f.event, "folder", f.deps), /fixture failure/);
});
it("production IPC registration supplies the owned windows, the exact application origin and the desktop secret", () => {
	const main = readFileSync(new URL("../electron/main.cjs", import.meta.url), "utf8");
	assert.match(main, /const concesionesDeps = \(\) => \(\{ BrowserWindow, dialog, trustedAppWindows, origin: new URL\(url\)\.origin, secreto: desktopAPISecret \}\);/);
	assert.match(main, /ipcMain\.handle\("lh:attachment:pick", \(event, mode\) => pickAttachmentPath\(event, mode, concesionesDeps\(\)\)\);/);
});
