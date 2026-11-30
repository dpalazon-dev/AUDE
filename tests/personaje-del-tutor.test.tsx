/**
 * El personaje del spotlight (ticket 27 de agente-proactivo), montado de verdad (linkedom): el clip de entrada se reproduce una
 * sola vez por recomendación y cede el sitio a la imagen fija; con movimiento reducido, si el vídeo falla o si no arranca, solo
 * la imagen fija. Las rutas salen de `ASSETS_DEL_TUTOR`, que es lo que sustituirá el asset final.
 */

import React, { act } from "react";
(globalThis as Record<string, unknown>).React = React;
(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

import { document, window } from "./helpers/linkedom-global.ts";
import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import type { Root } from "react-dom/client";
import { ASSETS_DEL_TUTOR } from "../components/a2ui/assets-del-tutor.ts";
import { ESPERA_AL_CLIP_MS, PersonajeDelTutor } from "../components/a2ui/personaje-del-tutor.tsx";

const ventana = window as unknown as { matchMedia?: unknown };
const roots: { root: Root; host: HTMLElement }[] = [];
let cambiosDeMovimiento: Array<() => void> = [];
let reducido = false;
let contador = 0;
/** Una clave por test: lo ya reproducido se recuerda a nivel de módulo, como en la página. */
const nueva = () => `ancla|e1|visto ${++contador}`;

beforeEach(() => {
	reducido = false;
	cambiosDeMovimiento = [];
	ventana.matchMedia = () => ({
		get matches() { return reducido; },
		addEventListener: (_: string, f: () => void) => { cambiosDeMovimiento.push(f); },
		removeEventListener: (_: string, f: () => void) => { cambiosDeMovimiento = cambiosDeMovimiento.filter((x) => x !== f); },
	});
});

afterEach(async () => {
	for (const { root, host } of roots.splice(0)) { await act(async () => { root.unmount(); }); host.remove(); }
});

const Personaje = ({ clave, animado = true }: { clave: string; animado?: boolean }) => <PersonajeDelTutor clave={clave} animado={animado} entrada="entra" />;

async function montar(clave: string, animado = true) {
	const host = document.createElement("div") as unknown as HTMLElement;
	document.body.append(host);
	const { createRoot } = await import("react-dom/client");
	const root = createRoot(host);
	roots.push({ root, host });
	await act(async () => { root.render(<Personaje clave={clave} animado={animado} />); });
	return {
		desmontar: () => act(async () => { root.render(<div />); }),
		remontar: () => act(async () => { root.render(<Personaje clave={clave} animado={animado} />); }),
	};
}

const video = () => document.querySelector<HTMLElement>("video");
const imagen = () => document.querySelector<HTMLElement>("img");
const disparar = (destino: Element, tipo: string) => act(async () => { destino.dispatchEvent(new window.Event(tipo)); });

describe("el personaje del tutor", () => {
	it("la primera vez entra con el clip, sin imagen fija, oculto para el lector, mudo y fuera del recorrido de teclado", async () => {
		await montar(nueva());
		assert.ok(video() !== null, "el clip");
		assert.equal(video()!.getAttribute("src"), ASSETS_DEL_TUTOR.entrada);
		assert.ok(imagen() === null, "sin imagen fija mientras entra");
		assert.equal(video()!.getAttribute("aria-hidden"), "true");
		assert.equal(video()!.getAttribute("tabindex"), "-1");
		assert.ok(video()!.hasAttribute("muted") || (video() as unknown as { muted?: boolean }).muted === true, "mudo");
		assert.ok(!video()!.hasAttribute("loop"), "una sola pasada");
	});

	it("al terminar el clip queda la imagen fija en su sitio, y no vuelve a entrar", async () => {
		await montar(nueva());
		await disparar(video()!, "playing");
		await disparar(video()!, "ended");
		assert.ok(video() === null, "el clip se retira");
		assert.equal(imagen()!.getAttribute("src"), ASSETS_DEL_TUTOR.cuerpo);
		assert.ok(!/\bentra\b/.test(imagen()!.className), "sin fundido propio: es la pose en que acaba el clip");
		assert.equal(imagen()!.getAttribute("aria-hidden"), "true");
	});

	it("una sola vez por recomendación: si se remonta tras empezar el clip, solo la imagen", async () => {
		const clave = nueva();
		const { desmontar, remontar } = await montar(clave);
		await disparar(video()!, "playing");
		await desmontar();
		await remontar();
		assert.ok(video() === null, "no debería repetirse");
		assert.equal(imagen()!.getAttribute("src"), ASSETS_DEL_TUTOR.cuerpo);
	});

	it("otra recomendación vuelve a entrar con el clip", async () => {
		const primera = await montar(nueva());
		await disparar(video()!, "playing");
		await primera.desmontar();
		await montar(nueva());
		assert.ok(video() !== null, "el clip de la nueva");
	});

	it("reabierta (sin animar) no reproduce el clip", async () => {
		await montar(nueva(), false);
		assert.ok(video() === null, "no debería haber clip");
		assert.equal(imagen()!.getAttribute("src"), ASSETS_DEL_TUTOR.cuerpo);
	});

	it("si se activa el movimiento reducido con el clip en marcha, cae a la imagen fija", async () => {
		await montar(nueva());
		await disparar(video()!, "playing");
		reducido = true;
		await act(async () => { for (const f of cambiosDeMovimiento) f(); });
		assert.ok(video() === null, "el clip se retira");
		assert.ok(imagen() !== null, "imagen fija");
	});

	it("con movimiento reducido ya al montar, aunque se pida animar, solo la imagen fija", async () => {
		reducido = true;
		await montar(nueva());
		assert.ok(video() === null, "no debería haber clip");
		assert.equal(imagen()!.getAttribute("src"), ASSETS_DEL_TUTOR.cuerpo);
	});

	it("al retirarse el clip lo pausa, sin quitarle la fuente ni recargarlo", async () => {
		const { desmontar } = await montar(nueva());
		const clip = video()! as unknown as { pause: () => void; load: () => void; removeAttribute: (n: string) => void };
		const llamadas: string[] = [];
		clip.pause = () => { llamadas.push("pause"); };
		clip.load = () => { llamadas.push("load"); };
		clip.removeAttribute = (n) => { llamadas.push(`quita ${n}`); };
		await desmontar();
		assert.deepEqual(llamadas, ["pause"]);
	});

	it("dentro de StrictMode (montar, limpiar y volver a montar la ref) el vídeo conserva su fuente", async () => {
		const host = document.createElement("div") as unknown as HTMLElement;
		document.body.append(host);
		const { createRoot } = await import("react-dom/client");
		const root = createRoot(host);
		roots.push({ root, host });
		await act(async () => { root.render(<React.StrictMode><Personaje clave={nueva()} /></React.StrictMode>); });
		assert.ok(video() !== null, "el clip");
		assert.equal(String(video()!.getAttribute("src")), String(ASSETS_DEL_TUTOR.entrada));
	});

	it("si el vídeo falla, cae a la imagen fija", async () => {
		await montar(nueva());
		await disparar(video()!, "error");
		assert.ok(video() === null, "el clip se retira");
		assert.equal(imagen()!.getAttribute("src"), ASSETS_DEL_TUTOR.cuerpo);
	});

	it("si el clip no arranca a tiempo (autoplay bloqueado, carga atascada), cae a la imagen fija", async () => {
		await montar(nueva());
		assert.ok(video() !== null, "el clip espera");
		await act(async () => { await new Promise((r) => setTimeout(r, ESPERA_AL_CLIP_MS + 100)); });
		assert.ok(video() === null, "el clip se retira");
		assert.ok(imagen() !== null, "imagen fija");
	});

	it("si el clip arranca a tiempo, el límite de espera no lo retira", async () => {
		await montar(nueva());
		await disparar(video()!, "playing");
		await act(async () => { await new Promise((r) => setTimeout(r, ESPERA_AL_CLIP_MS + 100)); });
		assert.ok(video() !== null, "sigue entrando");
	});
});
