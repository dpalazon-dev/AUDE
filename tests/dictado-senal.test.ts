import assert from "node:assert/strict";
import { test } from "node:test";
import { AVISOS_SIN_TEXTO, IDIOMAS_DICTADO, TEXTO_IDIOMAS_DICTADO, motivoSinTexto, picoDelAudio } from "../src/core/dictado-senal.ts";

/** Audio lineal de 16 bits con ese valor repetido, como bytes little-endian (el cuerpo que viaja al motor). */
const pcm = (...muestras: number[]) => new Uint8Array(Int16Array.from(muestras).buffer);

test("el pico del audio va de 0 a 1 y no depende del signo", () => {
	assert.equal(picoDelAudio(new Uint8Array(0)), 0);
	assert.equal(picoDelAudio(pcm(0, 0, 0)), 0);
	assert.equal(picoDelAudio(pcm(100, -16384, 200)), 0.5);
	assert.ok(picoDelAudio(pcm(-32768)) === 1);
});

test("un micrófono mudo o con solo ruido de cuantización es «sin señal»; una voz baja ya es señal", () => {
	assert.equal(motivoSinTexto(null), "sin-senal", "ni un fotograma de audio");
	assert.equal(motivoSinTexto(new Uint8Array(0)), "sin-senal");
	assert.equal(motivoSinTexto(pcm(0, 0, 0, 0)), "sin-senal");
	assert.equal(motivoSinTexto(pcm(1, -1, 2, -2)), "sin-senal", "el ruido de un bit no es voz");
	assert.equal(motivoSinTexto(pcm(0, 1200, -900, 0)), "sin-texto", "voz baja pero audible (pico ≈ -29 dBFS)");
});

test("cada aviso se explica en llano: el de señal no habla de idioma; el otro dice que el idioma se detecta solo", () => {
	assert.match(AVISOS_SIN_TEXTO["sin-senal"].corto, /micrófono/);
	assert.doesNotMatch(AVISOS_SIN_TEXTO["sin-senal"].detalle, /idioma/);
	assert.match(AVISOS_SIN_TEXTO["sin-texto"].detalle, /idioma/);
	assert.match(AVISOS_SIN_TEXTO["sin-texto"].detalle, /Ajustes/);
});

test("el motor de dictado no tiene selector de idioma: la lista de idiomas es la del modelo (25) e incluye español e inglés", () => {
	assert.equal(IDIOMAS_DICTADO.length, 25);
	assert.ok(IDIOMAS_DICTADO.includes("español") && IDIOMAS_DICTADO.includes("inglés"));
	assert.match(TEXTO_IDIOMAS_DICTADO, /detecta el idioma solo/);
	assert.match(TEXTO_IDIOMAS_DICTADO, /español/);
});
