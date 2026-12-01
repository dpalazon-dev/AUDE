/**
 * La sección `general` la escriben dos clientes a la vez (Ajustes guarda `autoUpdate`, el tutorial guarda `tutorial`):
 * el servidor la fusiona por clave, así que ninguno pisa al otro. El resto de secciones sigue reemplazándose entera.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, test } from "node:test";

const directory = fs.mkdtempSync(path.join(os.tmpdir(), "lh-general-merge-"));
process.env.HOME = path.join(directory, "home");
process.env.LH_DATA_DIR = path.join(directory, "data");
process.env.LH_AUTH_FILE = path.join(directory, "auth.json");
process.env.LH_IGNORE_ENV_KEYS = "1";
fs.mkdirSync(process.env.HOME, { recursive: true });
fs.mkdirSync(process.env.LH_DATA_DIR, { recursive: true });
fs.writeFileSync(process.env.LH_AUTH_FILE, "{}");
const settingsFile = path.join(process.env.LH_DATA_DIR, "settings.json");
fs.writeFileSync(settingsFile, JSON.stringify({ version: 1, general: { autoUpdate: false }, graph: { rendering: false } }));
const { PUT } = await import("../app/api/settings/[section]/route.ts");
after(() => fs.rmSync(directory, { recursive: true, force: true }));

const put = (section: string, body: unknown) => PUT(new Request(`http://localhost/api/settings/${section}`, {
	method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
}), { params: Promise.resolve({ section }) });
const guardado = () => JSON.parse(fs.readFileSync(settingsFile, "utf-8")) as { general?: unknown; graph?: unknown };

test("el tutorial guarda solo lo suyo y Ajustes guarda después sin borrarlo, y al revés", async () => {
	assert.ok((await put("general", { tutorial: { estado: "en-curso", paso: "plan", repeticion: true } })).status === 200, "tutorial");
	assert.deepEqual(guardado().general, { autoUpdate: false, tutorial: { estado: "en-curso", paso: "plan", repeticion: true } }, "conserva autoUpdate");
	assert.ok((await put("general", { autoUpdate: true })).status === 200, "ajustes");
	assert.deepEqual(guardado().general, { autoUpdate: true, tutorial: { estado: "en-curso", paso: "plan", repeticion: true } }, "conserva el tutorial");
	assert.ok((await put("general", { tutorial: { estado: "terminado" } })).status === 200);
	assert.deepEqual(guardado().general, { autoUpdate: true, tutorial: { estado: "terminado" } }, "el estado nuevo reemplaza al anterior");
});

test("un tutorial inválido se rechaza sin tocar lo guardado, y las demás secciones siguen reemplazándose enteras", async () => {
	const antes = fs.readFileSync(settingsFile, "utf-8");
	assert.ok((await put("general", { tutorial: { estado: "otro" } })).status === 400, "inválido");
	assert.ok(fs.readFileSync(settingsFile, "utf-8") === antes, "sin cambios");
	assert.ok((await put("graph", {})).status === 200);
	assert.deepEqual(guardado().graph, {}, "graph: reemplazo entero");
});
