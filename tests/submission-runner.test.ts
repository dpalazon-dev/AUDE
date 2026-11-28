/** El ejecutor de envíos del chat: reserva única antes de las esperas, caducidad si el destino o el modelo cambian,
 *  y liberación solo con el acuse HTTP o la negativa (no con el fin del flujo del modelo). */
import assert from "node:assert/strict";
import { test } from "node:test";
import { SubmissionModelEpoch, SubmissionRunner } from "../components/submission-runner.ts";
import { SessionModel } from "../components/session-core.ts";

const deferred = <T,>() => { let resolve!: (value: T) => void; const promise = new Promise<T>(yes => { resolve = yes; }); return { promise, resolve }; };
const tick = async () => { for (let i = 0; i < 12; i++) await Promise.resolve(); };

test("reserva antes de finalizar el dictado y no admite un segundo envío a la vez", async () => {
	const runner = new SubmissionRunner(); const final = deferred<void>(); let text = "antes";
	const attempt = runner.begin(() => true)!;
	assert.equal(runner.occupied, true); assert.equal(runner.preparing, true);
	const capture = attempt.finalize(async () => { await final.promise; return text; });
	assert.equal(runner.begin(() => true), null, "la reserva ya está tomada");
	text = "después"; final.resolve();
	assert.equal(await capture, "después", "se captura lo escrito al terminar la espera");
	attempt.deliver(); assert.equal(runner.preparing, false); assert.equal(runner.occupied, true);
	attempt.accepted(); assert.equal(runner.occupied, false);
	assert.ok(runner.begin(() => true), "tras el acuse, otro envío puede empezar");
});

test("si el destino cambia o el ejecutor se descarta durante la espera, no se captura nada y se libera la reserva", async () => {
	for (const descartar of [false, true]) {
		const runner = new SubmissionRunner(), hecho = deferred<void>(); let vigente = true;
		const attempt = runner.begin(() => vigente)!;
		const pendiente = attempt.finalize(async () => { await hecho.promise; return "texto"; });
		if (descartar) runner.dispose(); else vigente = false;
		hecho.resolve();
		await assert.rejects(pendiente, { name: "AbortError" });
		assert.equal(runner.occupied, false);
	}
});

test("un cambio conocido de modelo durante la finalización rechaza el envío; la primera lectura y los refrescos del catálogo no", async () => {
	const epoch = new SubmissionModelEpoch(), runner = new SubmissionRunner();
	const inicial = epoch.capture(); epoch.observe(undefined); epoch.observe("proveedor:primero");
	assert.equal(epoch.isCurrent(inicial), true);
	epoch.observe(undefined); epoch.observe("proveedor:primero");
	assert.equal(epoch.isCurrent(inicial), true);
	let terminar!: () => void;
	const final = new Promise<void>(resolve => { terminar = resolve; }); const revision = epoch.capture();
	const attempt = runner.begin(() => epoch.isCurrent(revision))!;
	const pendiente = attempt.finalize(async () => { await final; return "retenido"; });
	epoch.observe("proveedor:otro"); terminar();
	await assert.rejects(pendiente, { name: "AbortError" });
	assert.equal(runner.occupied, false);
});

test("el acuse HTTP libera la reserva antes de que termine el flujo", async () => {
	const stream = deferred<Response>();
	const runner = new SubmissionRunner(); const attempt = runner.begin(() => true)!;
	attempt.deliver();
	const model = new SessionModel({ chatId: "chat", initialMessages: [], fetch: async url => String(url) === "/api/chat" ? Response.json({ accepted: true }) : String(url).endsWith("/stream") ? stream.promise : Response.json({ messages: [] }) });
	const sending = model.send({ type: "text", text: "preparado" }, attempt.accepted, undefined, attempt.refused);
	await tick();
	assert.equal(runner.occupied, false, "el flujo sigue abierto y la reserva ya se soltó");
	const nuevo = runner.begin(() => true); assert.ok(nuevo); nuevo.cancel();
	model.stop(); stream.resolve(new Response("data: [DONE]\n\n")); await sending;
});

test("una negativa del servidor no confirma el envío pero sí suelta la reserva", async () => {
	for (const status of [400, 412, 500]) {
		const runner = new SubmissionRunner(); const attempt = runner.begin(() => true)!; attempt.deliver();
		let aceptado = false, posts = 0;
		const model = new SessionModel({ chatId: "chat", initialMessages: [], fetch: async () => { posts++; return new Response("rechazado", { status }); } });
		assert.equal(await model.steer("conserva", undefined, () => { aceptado = true; attempt.accepted(); }, attempt.refused), false);
		assert.equal(aceptado, false); assert.equal(posts, 1); assert.equal(runner.occupied, false);
	}
});
