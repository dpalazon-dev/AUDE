/**
 * `Trabajo` e `Imagen` (ticket 21): las plantillas, el adaptador de los steers antiguos con los datos reales de `golden-data`
 * (investigación, demo, visual y PDF entregados; un aborto), que la superficie lleve solo la referencia (nunca el HTML, el SVG
 * ni el informe), que la proyección del steer conserve la superficie, y las vistas: el estado vivo de la pendiente (el feed de
 * trabajos), la línea resuelta (plegada o abierta según el tipo y el turno), el resultado de la demo en iframe aislado y el SVG
 * saneado, el fallo sin cuerpo, y la imagen por referencia.
 */

import React from "react";
(globalThis as Record<string, unknown>).React = React;

import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { JobsContext } from "../components/jobs-context.ts";
import { TrabajoVista } from "../components/a2ui/trabajo-vista.tsx";
import { buildAbortSteer, buildSubagentSteer, isSubagentFailure, type JobRecord } from "../src/core/contracts/jobs.ts";
import { surfaceOfDetails } from "../src/core/a2ui/protocolo.ts";
import { esHerramientaDeTrabajo, trabajoPendiente, trabajoResuelta } from "../src/core/a2ui/trabajo.ts";
import { superficieDeSteer } from "../src/core/a2ui/trabajo-antiguo.ts";
import { esDetallesDeImagen, imagenResuelta, imagenResueltaAntigua } from "../src/core/a2ui/imagen.ts";
import { crearProcesador } from "../components/a2ui/procesador.ts";
import { projectView } from "../src/core/view.ts";
import type { LhMarkerMessage, LhMessage } from "../src/core/native-messages.ts";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const chat = JSON.parse(fs.readFileSync(path.join(HERE, "fixtures", "golden-data", "chats", "chat_mv27rrra_feff23b6.json"), "utf8")) as { messages: LhMessage[] };
const marcadores = chat.messages.filter((m) => m.role === "custom") as LhMarkerMessage[];
const steerDe = (kind: string) => marcadores.find((m) => m.customType === "subagent-steer" && (m.details as { kind: string }).kind === kind)!;
const raiz = (s: { createSurface: { components: unknown[] } }) => s.createSurface.components[0] as Record<string, unknown>;

describe("plantillas de Trabajo", () => {
	it("la pendiente sale de la llamada, con el surfaceId de la llamada y sin estado vivo", () => {
		const s = trabajoPendiente("demo", "call_1");
		assert.equal(s.createSurface.surfaceId, "call_1");
		assert.deepEqual(raiz(s), { id: "root", component: "Trabajo", estado: "pendiente", tipo: "demo", llamada: "call_1" });
	});

	it("la resuelta lleva solo la referencia al trabajo y si falló", () => {
		const s = trabajoResuelta({ id: "job_1", kind: "visual", toolCallId: "call_2" }, true);
		assert.equal(s.createSurface.surfaceId, "call_2");
		assert.deepEqual(raiz(s), { id: "root", component: "Trabajo", estado: "resuelta", tipo: "visual", jobId: "job_1", fallo: true });
	});

	it("solo research, pdf, demo y visual lanzan trabajos", () => {
		for (const t of ["research", "pdf", "demo", "visual"]) assert.ok(esHerramientaDeTrabajo(t));
		for (const t of ["show_image", "quiz", "constructor"]) assert.ok(!esHerramientaDeTrabajo(t));
	});
});

describe("el steer que construye el servidor lleva la superficie resuelta", () => {
	for (const kind of ["research", "demo", "visual", "pdf"]) {
		it(`${kind}: surfaceId = toolCallId, solo referencia (ni HTML, ni SVG, ni informe)`, () => {
			const real = steerDe(kind).details as { jobId: string; toolCallId: string; result: unknown };
			const steer = buildSubagentSteer({ id: real.jobId, kind: kind as never, toolCallId: real.toolCallId }, real.result as never);
			const surface = surfaceOfDetails(steer.details)!;
			assert.equal(surface.createSurface.surfaceId, real.toolCallId);
			assert.equal(raiz(surface).jobId, real.jobId);
			assert.equal(raiz(surface).estado, "resuelta");
			const json = JSON.stringify(surface);
			assert.ok(json.length < 400, "la superficie es una referencia");
			assert.ok(!/<svg|<html|<!doctype|brief/i.test(json));
			// El resultado sigue en el details, para que la vista lo lea del mismo mensaje.
			assert.deepEqual((steer.details as { result: unknown }).result, real.result);
		});
	}

	it("un resultado fallido se marca como fallo", () => {
		const steer = buildSubagentSteer({ id: "job_f", kind: "demo", toolCallId: "call_f" }, { title: "x", html: "", notes: "no" } as never);
		assert.equal(raiz(surfaceOfDetails(steer.details)!).fallo, true);
	});

	it("la proyección a la vista conserva la superficie en la parte del artefacto", () => {
		const real = steerDe("demo").details as { jobId: string; toolCallId: string; result: never };
		const steer = buildSubagentSteer({ id: real.jobId, kind: "demo", toolCallId: real.toolCallId }, real.result);
		const [view] = projectView([steer as unknown as LhMessage]);
		const data = view!.parts.find((p) => p.type === "data-subagent-artifact")!.data as { a2ui: unknown };
		assert.deepEqual(data.a2ui, (steer.details as { a2ui: unknown }).a2ui);
	});
});

describe("adaptador de los steers antiguos (golden-data)", () => {
	for (const kind of ["research", "demo", "visual", "pdf"]) {
		it(`${kind}: sin superficie guardada se deriva de los details, sin reescribir nada`, () => {
			const m = steerDe(kind);
			const antes = JSON.stringify(m.details);
			assert.equal(surfaceOfDetails(m.details), undefined, "guardado antes de A2UI");
			const s = superficieDeSteer(m.details)!;
			const d = m.details as { jobId: string; toolCallId: string; result: unknown };
			assert.equal(s.createSurface.surfaceId, d.toolCallId);
			assert.equal(raiz(s).jobId, d.jobId);
			assert.equal(raiz(s).tipo, kind);
			assert.equal(raiz(s).fallo, isSubagentFailure(kind as never, d.result as never), "el fallo se lee del resultado");
			assert.equal(JSON.stringify(m.details), antes);
		});
	}

	it("un aborto no es un resultado: sigue como traza", () => {
		const abort = marcadores.find((m) => m.customType === "subagent-abort")!;
		assert.equal(superficieDeSteer(abort.details), undefined);
		const nuevo = buildAbortSteer({ id: "job_a", kind: "research", toolCallId: "call_a" });
		assert.equal(superficieDeSteer(nuevo.details), undefined);
	});

	it("un tipo retirado o un details ilegible no tienen superficie", () => {
		assert.equal(superficieDeSteer({ jobId: "j", kind: "coding", toolCallId: "c", result: {} }), undefined);
		assert.equal(superficieDeSteer(null), undefined);
	});

	it("una superficie guardada manda sobre la derivada", () => {
		const real = steerDe("research").details as { jobId: string; toolCallId: string; result: never };
		const steer = buildSubagentSteer({ id: real.jobId, kind: "research", toolCallId: real.toolCallId }, real.result);
		assert.deepEqual(superficieDeSteer(steer.details), surfaceOfDetails(steer.details));
	});
});

const unoDe = (kind: string) => steerDe(kind).details as { result: unknown; toolCallId: string; jobId: string };
const html = (props: Parameters<typeof TrabajoVista>[0]) => renderToStaticMarkup(<TrabajoVista {...props} />);

describe("vista de Trabajo", () => {
	const job = (over: Partial<JobRecord>): JobRecord => ({ id: "job_1", kind: "demo", chatId: "c", toolCallId: "call_1", status: "running", activity: "", createdAt: new Date().toISOString(), updatedAt: "", ...over }) as JobRecord;
	const pendiente = (jobs: JobRecord[]) => renderToStaticMarkup(<JobsContext.Provider value={jobs}><TrabajoVista estado="pendiente" tipo="demo" llamada="call_1" /></JobsContext.Provider>);

	it("pendiente sin trabajo conocido: el acuse de envío", () => {
		const h = pendiente([]);
		assert.ok(h.includes("dispatch-pending") && h.includes("Lanzado"));
	});

	it("pendiente en curso: la actividad del feed por toolCallId", () => {
		const h = pendiente([job({ activity: "probando la demo" })]);
		assert.ok(h.includes("dispatch-card") && h.includes("probando la demo"));
		assert.ok(!pendiente([job({ toolCallId: "otra", activity: "ajena" })]).includes("ajena"));
	});

	it("pendiente terminada y fallida: línea quieta", () => {
		assert.ok(pendiente([job({ status: "done" })]).includes("ha terminado"));
		assert.ok(pendiente([job({ status: "error", error: "boom" })]).includes("ha fallado"));
	});

	it("research y pdf llegan plegados, con su resumen", () => {
		const r = unoDe("research");
		const h = html({ estado: "resuelta", tipo: "research", datos: { resultado: r.result, messageId: "m", invertida: false, abierto: true } });
		assert.ok(h.includes("trabajo-resuelto") && h.includes("Investigación ·"));
		assert.ok(!h.includes("research-brief-card"), "plegado aunque sea del último turno");
		const p = unoDe("pdf");
		const hp = html({ estado: "resuelta", tipo: "pdf", datos: { resultado: p.result, messageId: "m", invertida: false, abierto: true } });
		assert.ok(hp.includes("PDF ·") && !hp.includes("pdf-brief-card"));
	});

	it("demo abierta en el último turno: iframe aislado con el HTML leído del mismo mensaje", () => {
		const d = unoDe("demo");
		const abierta = html({ estado: "resuelta", tipo: "demo", datos: { resultado: d.result, messageId: "m", invertida: false, abierto: true } });
		assert.ok(abierta.includes("<iframe"), "iframe");
		assert.match(abierta, /sandbox="[^"]*"/);
		assert.ok(!/sandbox="[^"]*allow-same-origin/.test(abierta), "aislado del origen de la app");
		const plegada = html({ estado: "resuelta", tipo: "demo", datos: { resultado: d.result, messageId: "m", invertida: false, abierto: false } });
		assert.ok(!plegada.includes("<iframe"), "plegada en un turno anterior");
		assert.ok(plegada.includes("Demo ·"));
	});

	it("visual abierta: el SVG va como imagen saneada, nunca en el DOM", () => {
		const v = unoDe("visual");
		const h = html({ estado: "resuelta", tipo: "visual", datos: { resultado: v.result, messageId: "m", invertida: false, abierto: true } });
		assert.ok(h.includes("<img"), "imagen");
		assert.ok(!h.includes('<svg xmlns="http://www.w3.org/2000/svg" width="800"'), "el SVG no se inserta en el DOM");
	});

	it("un fallo es una línea «ha fallado», sin cuerpo", () => {
		const h = html({ estado: "resuelta", tipo: "demo", fallo: true, datos: { resultado: { title: "x", html: "" }, messageId: "m", invertida: false, abierto: true } });
		assert.ok(h.includes("trabajo-fallido") && h.includes("ha fallado"));
		assert.ok(!h.includes("<iframe"));
	});
});

describe("Imagen", () => {
	const detalles = { path: "/a/foto.png", caption: "Montaje", mimeType: "image/png" as const, snapshotId: "a".repeat(64), width: 40, height: 30 };

	it("la superficie lleva la referencia al snapshot, nunca los bytes, y ninguna acción", () => {
		const s = imagenResuelta("call_i", detalles);
		assert.equal(s.createSurface.surfaceId, "call_i");
		assert.deepEqual(raiz(s), { id: "root", component: "Imagen", snapshotId: detalles.snapshotId, ruta: "/a/foto.png", mimeType: "image/png", ancho: 40, alto: 30, leyenda: "Montaje" });
		assert.ok(!JSON.stringify(s).includes("action"));
	});

	it("sin leyenda no hay propiedad", () => {
		const { caption: _c, ...sin } = detalles;
		assert.ok(!("leyenda" in raiz(imagenResuelta("c", sin))));
	});

	it("el adaptador lee las antiguas (details planos) y rechaza las ilegibles", () => {
		assert.ok(imagenResueltaAntigua("c", detalles));
		assert.equal(imagenResueltaAntigua("c", { path: "x" }), undefined);
		assert.ok(!esDetallesDeImagen({ ...detalles, snapshotId: "corto" }));
	});
});

describe("las superficies validan contra el catálogo nucleo (sobre cerrado)", () => {
	it("Trabajo pendiente y resuelta (nuevas y antiguas) y Imagen", () => {
		const valida = (m: Parameters<typeof crearProcesador>[0]) => assert.ok(crearProcesador(m, m.createSurface.surfaceId, () => {})?.model.surfacesMap.get(m.createSurface.surfaceId), "valida");
		valida(trabajoPendiente("research", "call_p"));
		for (const kind of ["research", "demo", "visual", "pdf"]) valida(superficieDeSteer(steerDe(kind).details)!);
		valida(imagenResuelta("call_i", { path: "/a.png", mimeType: "image/png", snapshotId: "b".repeat(64), width: 1, height: 1 }));
	});
});
