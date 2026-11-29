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

	describe("varias filas destacadas cuya unión es más alta que la ventana", () => {
		const ventana = { ancho: 1024, alto: 700 };
		const hueco = { izquierda: 100, arriba: 0, derecha: 900, abajo: 1400 };
		const fila = (arriba: number): Caja => ({ izquierda: 100, derecha: 900, arriba, abajo: arriba + 56 });

		it("nunca solapa ninguna fila: con un hueco vertical entre ellas va en él", () => {
			const filas = [fila(80), fila(400), fila(1200)];
			const c = colocarTutor({ ...ventana, hueco, fila: { ...filas[0]!, abajo: 1256 }, filas: [filas[0]!, filas[1]!, fila(560)], bloque: { ancho: 500, alto: 240 } });
			assert.equal(c.desplazar, 0);
			for (const f of [filas[0]!, filas[1]!, fila(560)]) assert.equal(solapa(caja(c), f), false);
			assert.ok(c.arriba >= MARGEN_SUPERIOR && c.arriba + 240 <= ventana.alto);
		});

		it("sin hueco vertical, va en la penumbra lateral si cabe", () => {
			const filas = [fila(70), fila(130), fila(190), fila(250), fila(310), fila(370), fila(430), fila(490), fila(550), fila(610)];
			const estrecho = { izquierda: 100, arriba: 0, derecha: 500, abajo: 1400 };
			const filasEstrechas = filas.map(f => ({ ...f, derecha: 500 }));
			const c = colocarTutor({ ...ventana, ancho: 1280, hueco: estrecho, fila: { ...filasEstrechas[0]!, abajo: 1100 }, filas: filasEstrechas, bloque: { ancho: 500, alto: 240 } });
			assert.equal(c.desplazar, 0);
			for (const f of filasEstrechas) assert.equal(solapa(caja(c, { ancho: 500, alto: 240 }), f), false);
			assert.ok(c.izquierda >= 500 + 12);
		});

		it("sin hueco ni penumbra, desplaza la página para dejar el hito y las filas que quepan con el bloque debajo", () => {
			const filas = [fila(70), fila(130), fila(190), fila(250), fila(310), fila(370), fila(430), fila(490), fila(550), fila(610)];
			const hito = filas[9]!;
			const c = colocarTutor({ ...ventana, hueco, fila: { ...filas[0]!, abajo: 1100 }, filas, bloque: { ancho: 500, alto: 240 } });
			assert.ok(c.desplazar > 0, "se desplaza");
			const despues = filas.map(f => ({ ...f, arriba: f.arriba - c.desplazar, abajo: f.abajo - c.desplazar }));
			const aLaVista = despues.filter(f => f.arriba >= MARGEN_SUPERIOR - 1 && f.abajo <= ventana.alto);
			assert.ok(aLaVista.some(f => f.arriba === hito.arriba - c.desplazar), "el hito queda a la vista");
			assert.ok(aLaVista.length > 1, "y las filas que quepan con él");
			for (const f of aLaVista) assert.equal(solapa(caja(c, { ancho: 500, alto: 240 }), f), false, "el bloque no tapa ninguna a la vista");
			assert.ok(c.arriba + 240 <= ventana.alto);
		});
	});

	describe("con un bloque más alto que el hueco que dejan las filas", () => {
		const ventana = { ancho: 1024, alto: 700 };
		const hueco = { izquierda: 100, arriba: 0, derecha: 900, abajo: 1400 };
		const fila = (arriba: number): Caja => ({ izquierda: 100, derecha: 900, arriba, abajo: arriba + 56 });
		const alto = { ancho: 500, alto: 640 };

		it("la fila del hito nunca queda tapada: se desplaza la página para dejarla arriba y el bloque debajo, aunque tape filas débiles", () => {
			// Filas débiles seguidas y el hito al final, todo a la vista; el bloque no cabe en ningún hueco, lateral, debajo ni encima.
			const filas = [fila(80), fila(140), fila(200), fila(260), fila(320), fila(380), fila(440), fila(500), fila(560), fila(620)];
			const hito = filas[9]!;
			const c = colocarTutor({ ...ventana, hueco, fila: { ...filas[0]!, abajo: hito.abajo }, filas, bloque: alto });
			assert.ok(c.desplazar > 0, "se desplaza");
			const hitoDespues = { ...hito, arriba: hito.arriba - c.desplazar, abajo: hito.abajo - c.desplazar };
			assert.ok(hitoDespues.arriba >= MARGEN_SUPERIOR, "el hito queda a la vista");
			assert.equal(solapa(caja(c, alto), hitoDespues), false, "el bloque no tapa el hito");
			assert.ok(c.arriba >= hitoDespues.abajo + SEPARACION, "queda debajo del hito");
		});

		it("lo mismo con el hito aún por debajo de la ventana", () => {
			const filas = [fila(80), fila(900), fila(960)];
			const hito = filas[2]!;
			const c = colocarTutor({ ...ventana, hueco, fila: { ...filas[0]!, abajo: hito.abajo }, filas, bloque: alto });
			const hitoDespues = { ...hito, arriba: hito.arriba - c.desplazar, abajo: hito.abajo - c.desplazar };
			assert.equal(solapa(caja(c, alto), hitoDespues), false);
			assert.ok(c.arriba >= hitoDespues.abajo + SEPARACION);
		});
	});

	describe("con la página ya en su último desplazamiento (medido en la app real, ventana de 1024×768)", () => {
		const fila = (arriba: number, abajo: number): Caja => ({ izquierda: 100, derecha: 900, arriba, abajo });
		// Vectores, Sistemas, Determinantes, Matrices y, el último, el hito «Control 1»; «Resolver 10 sistemas» queda entre ellos sin destacar.
		const filas = [fila(-184, -117), fila(-117, -31), fila(-31, 35), fila(35, 102), fila(187, 254)];
		const hito = filas[4]!;
		const medido = { ancho: 1024, alto: 768, hueco: { izquierda: 100, arriba: -184, derecha: 900, abajo: 671 }, fila: { ...fila(-184, 254) }, filas, bloque: { ancho: 500, alto: 515 } };

		it("sin recorrido que desplazar, el bloque va debajo del hito real y no lo tapa (con el fallo: empezaba en 147, sobre el hito)", () => {
			const c = colocarTutor({ ...medido, restante: 0 });
			assert.equal(c.desplazar, 0, "no hay nada que desplazar");
			assert.equal(solapa(caja(c, medido.bloque), hito), false, `el bloque empieza en ${c.arriba} y el hito acaba en ${hito.abajo}`);
			assert.ok(c.arriba >= hito.abajo + SEPARACION);
		});

		it("cuando el bloque no cabe en lo que queda de ventana, el alto máximo es el que sobra y es menor que el del bloque", () => {
			const c = colocarTutor({ ...medido, restante: 0 });
			assert.equal(c.altoMaximo, 768 - c.arriba - SEPARACION);
			assert.ok(c.altoMaximo < medido.bloque.alto, `${c.altoMaximo} < ${medido.bloque.alto}`);
			assert.ok(c.arriba + c.altoMaximo <= 768 - SEPARACION, "con ese alto las píldoras quedan dentro de la ventana");
		});

		it("cuando el bloque cabe, el alto máximo no lo recorta", () => {
			const c = colocarTutor({ ...medido, alto: 1400, restante: 0 });
			assert.ok(c.altoMaximo >= medido.bloque.alto);
		});

		it("con recorrido de sobra, desplaza lo que haga falta y el bloque queda debajo del hito desplazado", () => {
			const c = colocarTutor({ ...medido, restante: 1000 });
			const despues = { ...hito, arriba: hito.arriba - c.desplazar, abajo: hito.abajo - c.desplazar };
			assert.ok(c.desplazar > 0);
			assert.ok(despues.arriba >= MARGEN_SUPERIOR);
			assert.equal(solapa(caja(c, medido.bloque), despues), false);
			assert.ok(c.arriba >= despues.abajo + SEPARACION);
		});

		it("con recorrido para la mitad, desplaza solo eso y cuenta con la posición que de verdad queda", () => {
			const c = colocarTutor({ ...medido, restante: 60 });
			assert.equal(c.desplazar, 60);
			assert.ok(c.arriba >= hito.abajo - 60 + SEPARACION);
		});
	});

	describe("sin fila recomendada la evidencia entera hace de fila", () => {
		const ventana = { ancho: 1024, alto: 768 };

		it("con la evidencia por debajo de la ventana desplaza la página hasta dejar su principio arriba", () => {
			const evidencia = { izquierda: 300, arriba: 900, derecha: 700, abajo: 1100 };
			const c = colocarTutor({ ...ventana, hueco: evidencia, fila: evidencia, bloque });
			assert.equal(c.desplazar, 900 - MARGEN_SUPERIOR);
			// Tras el desplazamiento está entera a la vista y el bloque no la tapa.
			const despues = { ...evidencia, arriba: MARGEN_SUPERIOR, abajo: MARGEN_SUPERIOR + 200 };
			assert.equal(solapa(caja(c), despues), false);
			assert.ok(c.arriba >= MARGEN_SUPERIOR && c.arriba + bloque.alto <= ventana.alto);
		});

		it("con la evidencia a medias bajo el borde también la trae; más alta que la ventana, deja su principio arriba", () => {
			const aMedias = { izquierda: 300, arriba: 600, derecha: 700, abajo: 900 };
			assert.equal(colocarTutor({ ...ventana, hueco: aMedias, fila: aMedias, bloque }).desplazar, 600 - MARGEN_SUPERIOR);
			const alta = { izquierda: 300, arriba: 500, derecha: 700, abajo: 1800 };
			assert.equal(colocarTutor({ ...ventana, hueco: alta, fila: alta, bloque }).desplazar, 500 - MARGEN_SUPERIOR);
		});

		it("con la evidencia entera a la vista no desplaza nada", () => {
			const visible = { izquierda: 300, arriba: 200, derecha: 700, abajo: 400 };
			assert.equal(colocarTutor({ ...ventana, hueco: visible, fila: visible, bloque }).desplazar, 0);
		});
	});
});
