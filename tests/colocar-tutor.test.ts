/**
 * Dónde va el bloque del tutor respecto a la evidencia (rectángulos simulados, coordenadas de la ventana): al lado si hay
 * sitio, si no justo debajo de la fila recomendada, encima si abajo no cabe, y con scroll si no cabe en ningún sitio.
 * Nunca solapa la fila recomendada.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { colocarTutor, MARGEN_SUPERIOR, SEPARACION, type Caja } from "../components/a2ui/colocar-tutor.ts";

const bloque = { ancho: 500, alto: 240 };
const solapa = (a: Caja, b: Caja) => a.izquierda < b.derecha && b.izquierda < a.derecha && a.arriba < b.abajo && b.arriba < a.abajo;
const caja = (c: { izquierda: number; arriba: number }, b = bloque): Caja => ({ izquierda: c.izquierda, arriba: c.arriba, derecha: c.izquierda + b.ancho, abajo: c.arriba + b.alto });

describe("colocarTutor", () => {
	it("con espacio lateral va en la penumbra al lado de la evidencia, en la parte con más sitio, a la altura de la fila", () => {
		const hueco = { izquierda: 300, arriba: 100, derecha: 700, abajo: 560 };
		const fila = { izquierda: 300, arriba: 200, derecha: 700, abajo: 260 };
		const c = colocarTutor({ ancho: 1600, alto: 900, hueco, fila, bloque });
		assert.deepEqual([c.izquierda, c.arriba, c.desplazar], [700 + 12 + SEPARACION, 200, 0]);
		const izq = colocarTutor({ ancho: 1600, alto: 900, hueco: { izquierda: 1000, arriba: 100, derecha: 1400, abajo: 560 }, fila: { ...fila, izquierda: 1000, derecha: 1400 }, bloque });
		assert.equal(izq.izquierda, 1000 - 12 - SEPARACION - bloque.ancho);
		assert.equal(solapa(caja(c), fila), false);
		assert.equal(solapa(caja(izq), { ...fila, izquierda: 1000, derecha: 1400 }), false);
	});

	it("sin espacio lateral va justo debajo de la fila, sin taparla", () => {
		const hueco = { izquierda: 260, arriba: 100, derecha: 1000, abajo: 600 };
		const fila = { izquierda: 260, arriba: 200, derecha: 1000, abajo: 260 };
		const c = colocarTutor({ ancho: 1280, alto: 900, hueco, fila, bloque });
		assert.deepEqual([c.arriba, c.desplazar], [260 + SEPARACION, 0]);
		assert.equal(solapa(caja(c), fila), false);
	});

	it("con la fila al final de la ventana va encima de ella", () => {
		const hueco = { izquierda: 260, arriba: 100, derecha: 1000, abajo: 780 };
		const fila = { izquierda: 260, arriba: 700, derecha: 1000, abajo: 760 };
		const c = colocarTutor({ ancho: 1280, alto: 800, hueco, fila, bloque });
		assert.deepEqual([c.arriba, c.desplazar], [700 - SEPARACION - bloque.alto, 0]);
		assert.equal(solapa(caja(c), fila), false);
	});

	it("si no cabe ni debajo ni encima, o la fila no está a la vista, desplaza la página: fila arriba y bloque debajo", () => {
		const hueco = { izquierda: 260, arriba: 40, derecha: 1000, abajo: 600 };
		const fila = { izquierda: 260, arriba: 300, derecha: 1000, abajo: 360 };
		const c = colocarTutor({ ancho: 1280, alto: 480, hueco, fila, bloque });
		assert.equal(c.desplazar, 300 - MARGEN_SUPERIOR);
		const despues = { ...fila, arriba: MARGEN_SUPERIOR, abajo: MARGEN_SUPERIOR + 60 };
		assert.equal(solapa(caja(c), despues), false);
		const fuera = colocarTutor({ ancho: 1280, alto: 900, hueco: { ...hueco, abajo: 2000 }, fila: { ...fila, arriba: 1200, abajo: 1260 }, bloque });
		assert.equal(fuera.desplazar, 1200 - MARGEN_SUPERIOR);
	});
});
