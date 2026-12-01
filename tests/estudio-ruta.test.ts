/**
 * La ruta RPC `/api/estudio`: la interfaz llama a las operaciones de Estudio por ella (components/estudio/llamar.ts).
 * Se monta sobre la composición real de Estudio (`estudio()`), con los datos aislados en un LH_DATA_DIR temporal.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { after, describe, it } from "node:test";

const TMP_DATA = fs.mkdtempSync(path.join(os.tmpdir(), "lh-estudio-ruta-"));
process.env.LH_DATA_DIR = TMP_DATA;

const { POST } = await import("../app/api/estudio/route.ts");
const { llamarEstudio, cambiarPlan } = await import("../components/estudio/llamar.ts");
const { _canalDePrueba, PREFIJO_CANAL } = await import("../src/server/registro.ts");
const realFetch = globalThis.fetch;

after(() => {
	globalThis.fetch = realFetch;
	fs.rmSync(TMP_DATA, { recursive: true, force: true });
});

const peticion = (cuerpo: unknown) => new Request("http://test/api/estudio", {
	method: "POST", headers: { "Content-Type": "application/json" }, body: typeof cuerpo === "string" ? cuerpo : JSON.stringify(cuerpo),
});
const llamar = async (cuerpo: unknown) => { const res = await POST(peticion(cuerpo)); return { status: res.status, cuerpo: await res.json() as Record<string, unknown> }; };

describe("/api/estudio", () => {
	it("lleva cada operación de Estudio a su resultado", async () => {
		const espacios = await llamar({ operation: "espacios" });
		assert.equal(espacios.status, 200);
		assert.ok(espacios.cuerpo.result);
		const plan = (await llamar({ operation: "crear-plan", input: { goal: "Cálculo" } })).cuerpo.result as { id: string; revision: number };
		const estado = (await llamar({ operation: "estado" })).cuerpo.result as { plans: { id: string; goal: string }[] };
		assert.deepEqual(estado.plans.map(p => [p.id, p.goal]), [[plan.id, "Cálculo"]]);
	});

	it("una operación sin resultado responde result: null", async () => {
		const cuaderno = (await llamar({ operation: "crear-cuaderno", input: { title: "Notas", kind: "libre" } })).cuerpo.result as { id: string; revision: number };
		assert.deepEqual(await llamar({ operation: "borrar-cuaderno", input: { id: cuaderno.id, expectedRevision: cuaderno.revision } }), { status: 200, cuerpo: { result: null } });
	});

	it("rechaza lo que no es una petición válida", async () => {
		assert.equal((await llamar("no es json")).status, 400);
		assert.equal((await llamar([])).status, 400);
		assert.equal((await llamar({ input: {} })).status, 400);
		assert.equal((await llamar({ operation: "  " })).status, 400);
	});

	it("una operación desconocida es un 404, también los nombres heredados del prototipo", async () => {
		for (const operation of ["no-existe", "constructor", "__proto__", "toString"]) assert.equal((await llamar({ operation })).status, 404, operation);
	});

	it("el error de una operación llega a la interfaz como mensaje", async () => {
		const res = await llamar({ operation: "crear-plan", input: { goal: "" } });
		assert.equal(res.status, 500);
		assert.match(String(res.cuerpo.error), /must not be empty/);
	});

	it("con el registro local activo anota la duración y el resultado de cada operación, sin entrada ni resultado", async () => {
		const lineas: string[] = [];
		_canalDePrueba((l) => lineas.push(l));
		process.env.HA_REGISTRO_CANAL = "1";
		try {
			await llamar({ operation: "espacios" });
			await llamar({ operation: "crear-plan", input: { goal: "" } });
		} finally {
			delete process.env.HA_REGISTRO_CANAL;
		}
		const eventos = lineas.map((l) => JSON.parse(l.slice(PREFIJO_CANAL.length)) as Record<string, unknown>);
		assert.deepEqual(eventos.map((e) => [e.evento, e.operacion, e.ok, e.nivel]), [["estudio-op", "espacios", true, "info"], ["estudio-op", "crear-plan", false, "error"]]);
		assert.ok(typeof eventos[0]!.ms === "number", "lleva la duración");
		assert.ok(eventos.every((e) => !("input" in e) && !("result" in e)), "no vuelca la entrada ni el resultado");
	});

	it("la interfaz llama por /api/estudio y entiende sus respuestas", async () => {
		const urls: string[] = [];
		globalThis.fetch = (async (url: string, init: RequestInit) => { urls.push(url); return POST(new Request(`http://test${url}`, init)); }) as typeof fetch;
		const plan = await llamarEstudio<{ id: string; revision: number }>("crear-plan", { goal: "Probabilidad" });
		await cambiarPlan(plan, { op: "add", tipo: "tema", titulo: "Bayes" });
		const estado = await llamarEstudio<{ plans: { id: string; elementos: { titulo: string }[] }[] }>("estado");
		assert.deepEqual(estado.plans.find(p => p.id === plan.id)?.elementos.map(e => e.titulo), ["Bayes"]);
		await assert.rejects(llamarEstudio("crear-plan", { goal: "" }), /must not be empty/);
		assert.deepEqual([...new Set(urls)], ["/api/estudio"]);
	});
});
