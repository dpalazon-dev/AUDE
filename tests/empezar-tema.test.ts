/**
 * «Empezar» un tema del plan (spec `.scratch/progresion-plan`): una sola acción para la fila del plan y para la
 * tarjeta de Inicio. Crea la Unidad del tema y abre su conversación con el primer mensaje ya enviado y la intención
 * «aprender». Se simula el cliente de Estudio (`fetch`); la apertura de la conversación es la de siempre.
 */
import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { empezarTema, mensajeDeEmpezar } from "../components/estudio/empezar-tema.ts";

const fetchOriginal = globalThis.fetch;
afterEach(() => { globalThis.fetch = fetchOriginal; });

describe("empezarTema", () => {
	it("trabaja el tema y abre la conversación de su unidad con la intención y el primer mensaje", async () => {
		const llamadas: { operation: string; input: unknown }[] = [];
		globalThis.fetch = (async (_url: unknown, init?: { body?: string }) => {
			llamadas.push(JSON.parse(init!.body!));
			return Response.json({ result: { id: "u1", title: "Error aleatorio: promediar" } });
		}) as typeof fetch;
		const abiertas: unknown[][] = [];
		await empezarTema({ puedeAbrir: () => true, abrir: async (...args) => { abiertas.push(args); } }, "p1", "e1");
		assert.deepEqual(llamadas, [{ operation: "trabajar-tema", input: { planId: "p1", elementoId: "e1" } }]);
		assert.deepEqual(abiertas, [["Error aleatorio: promediar", { tipo: "unidad", unitId: "u1", intencion: "aprender" }, mensajeDeEmpezar("Error aleatorio: promediar")]]);
		assert.equal(mensajeDeEmpezar("Error aleatorio: promediar"), "Quiero aprender «Error aleatorio: promediar».");
	});

	it("si no se puede trabajar el tema, no abre ninguna conversación y deja el error a quien llama", async () => {
		globalThis.fetch = (async () => Response.json({ error: "El plan no existe" }, { status: 400 })) as typeof fetch;
		let abierta = false;
		await assert.rejects(empezarTema({ puedeAbrir: () => true, abrir: async () => { abierta = true; } }, "p1", "e1"), /El plan no existe/);
		assert.equal(abierta, false);
	});

	it("sin modelo con el que responder no crea la unidad: se ofrece configurarlo y el tema sigue en «Empezar»", async () => {
		let llamadas = 0;
		globalThis.fetch = (async () => { llamadas++; return Response.json({ result: {} }); }) as typeof fetch;
		await empezarTema({ puedeAbrir: () => false, abrir: async () => { llamadas++; } }, "p1", "e1");
		assert.equal(llamadas, 0);
	});
});
